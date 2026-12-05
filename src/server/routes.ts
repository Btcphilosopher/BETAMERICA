import {randomInt, randomUUID} from 'node:crypto';
import express, {NextFunction, Request, Response} from 'express';
import {hashPassword, signToken, timingSafeStringMatch, verifyPassword, verifyToken} from './auth';
import {db} from './db';
import {
  americanToDecimal,
  calculateParlayPayout,
  calculateSingleProfitCents,
  calculateSystemPayout,
  decimalToFractional,
  generateCombinations,
} from './odds-math';
import {
  liveFeed,
  LiveUpdatePayload,
  sandboxCasinoProvider,
  sandboxPaymentProvider,
} from './providers';
import {BetRecord, StoredUser, UserProfile, UserRole} from './types';

interface AuthedRequest extends Request {
  auth?: {
    sub: string;
    role: UserRole;
    email: string;
    token: string;
  };
}

function sanitizeUser(u: StoredUser): UserProfile {
  return {
    id: u.id,
    email: u.email,
    fullName: u.fullName,
    dateOfBirth: u.dateOfBirth,
    stateCode: u.stateCode,
    address: u.address,
    role: u.role,
    kycStatus: u.kycStatus,
    accountStatus: u.accountStatus,
    mfaEnabled: u.mfaEnabled,
    vipTier: u.vipTier,
    loyaltyPoints: u.loyaltyPoints,
    limits: u.limits,
    notifications: u.notifications,
    createdAt: u.createdAt,
    lastLoginAt: u.lastLoginAt,
  };
}

function paramStr(val: string | string[] | undefined): string {
  return Array.isArray(val) ? (val[0] ?? '') : (val ?? '');
}

function calculateAge(dobIso: string): number {
  const dob = new Date(dobIso);
  if (Number.isNaN(dob.getTime())) {
    return 0;
  }
  const now = new Date();
  let age = now.getUTCFullYear() - dob.getUTCFullYear();
  const m = now.getUTCMonth() - dob.getUTCMonth();
  if (m < 0 || (m === 0 && now.getUTCDate() < dob.getUTCDate())) {
    age--;
  }
  return age;
}

function createRateLimiter(maxPerMinute: number) {
  const hits = new Map<string, {count: number; resetAt: number}>();
  return (req: Request, res: Response, next: NextFunction) => {
    const key = `${req.ip || 'local'}:${req.path}`;
    const now = Date.now();
    const record = hits.get(key);
    if (!record || record.resetAt < now) {
      hits.set(key, {count: 1, resetAt: now + 60_000});
      next();
      return;
    }
    if (record.count >= maxPerMinute) {
      res.status(429).json({error: 'Too many requests. Please wait a moment and try again.'});
      return;
    }
    record.count++;
    next();
  };
}

function authenticate(req: AuthedRequest, res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    res.status(401).json({error: 'Authentication required.'});
    return;
  }
  const token = header.slice('Bearer '.length).trim();
  if (db.revokedTokens.has(token)) {
    res.status(401).json({error: 'Session has been revoked. Please log in again.'});
    return;
  }
  const payload = verifyToken(token);
  if (!payload) {
    res.status(401).json({error: 'Invalid or expired session token.'});
    return;
  }
  req.auth = {...payload, token};
  next();
}

function requireAdmin(req: AuthedRequest, res: Response, next: NextFunction) {
  authenticate(req, res, () => {
    if (!req.auth || !['ADMIN', 'TRADER', 'COMPLIANCE'].includes(req.auth.role)) {
      res.status(403).json({error: 'Staff or Administrator permission required.'});
      return;
    }
    next();
  });
}

function checkEventFeedFresh(eventId: string): boolean {
  if (db.providerFeedHealth.status === 'DISCONNECTED') {
    return false;
  }
  const ev = db.events.get(eventId);
  if (!ev) {
    return false;
  }
  const ageSec = (Date.now() - new Date(ev.feedTimestamp).getTime()) / 1000;
  return ageSec <= db.providerFeedHealth.staleThresholdSeconds + 30;
}

function resolveSelectionById(selectionId: string) {
  for (const ev of db.events.values()) {
    for (const mkt of ev.markets) {
      for (const sel of mkt.selections) {
        if (sel.id === selectionId) {
          return {event: ev, market: mkt, selection: sel};
        }
      }
    }
  }
  return null;
}

export function createApiRouter(): express.Router {
  const router = express.Router();
  router.use(express.json({limit: '1mb'}));

  const authLimiter = createRateLimiter(30);
  const betLimiter = createRateLimiter(45);

  liveFeed.start();

  // --- Health & Jurisdictions ---
  router.get('/health', (_req, res) => {
    res.json({
      status: 'ok',
      mode: 'SANDBOX_DEMONSTRATION',
      feedHealth: db.providerFeedHealth,
      serverTime: new Date().toISOString(),
    });
  });

  router.get('/jurisdictions', (_req, res) => {
    res.json({jurisdictions: db.jurisdictions});
  });

  // --- Auth: Customer Registration & Login ---
  router.post('/auth/register', authLimiter, async (req, res) => {
    const body = req.body as Record<string, unknown>;
    const email = typeof body['email'] === 'string' ? body['email'].trim().toLowerCase() : '';
    const password = typeof body['password'] === 'string' ? body['password'] : '';
    const fullName = typeof body['fullName'] === 'string' ? body['fullName'].trim() : '';
    const dateOfBirth = typeof body['dateOfBirth'] === 'string' ? body['dateOfBirth'].trim() : '';
    const stateCode = typeof body['stateCode'] === 'string' ? body['stateCode'].trim().toUpperCase() : 'NJ';
    const address = typeof body['address'] === 'string' ? body['address'].trim() : '';

    if (!email || !email.includes('@') || password.length < 8 || fullName.length < 2) {
      res.status(400).json({error: 'Valid email, full name, and password (8+ chars) are required.'});
      return;
    }

    const jurisdiction = db.jurisdictions.find((j) => j.stateCode === stateCode);
    if (!jurisdiction) {
      res.status(400).json({error: 'Unsupported US state jurisdiction.'});
      return;
    }
    if (calculateAge(dateOfBirth) < jurisdiction.minAge) {
      res.status(400).json({error: `You must be at least ${jurisdiction.minAge} years old in ${jurisdiction.stateName}.`});
      return;
    }
    if (db.usersByEmail.has(email)) {
      res.status(409).json({error: 'An account with this email already exists.'});
      return;
    }

    const {hash, salt} = hashPassword(password);
    const userId = `usr_${randomUUID().slice(0, 10)}`;
    const now = new Date().toISOString();
    const user: StoredUser = {
      id: userId,
      email,
      fullName,
      dateOfBirth,
      stateCode,
      address: address || `${stateCode} Sandbox Resident`,
      role: 'CUSTOMER',
      kycStatus: 'UNVERIFIED',
      accountStatus: 'ACTIVE',
      mfaEnabled: false,
      vipTier: 'BRONZE',
      loyaltyPoints: 100,
      limits: {
        dailyDepositLimitCents: 250000,
        weeklyLossLimitCents: 200000,
        dailyWagerLimitCents: 500000,
        sessionTimeLimitMinutes: 180,
        realityCheckMinutes: 60,
        timeoutUntil: null,
        selfExcludedUntil: null,
        marketingOptOut: false,
      },
      notifications: {
        betSettlements: true,
        oddsMovement: true,
        promotions: true,
        securityAlerts: true,
      },
      passwordHash: hash,
      passwordSalt: salt,
      createdAt: now,
      lastLoginAt: now,
    };

    db.users.set(userId, user);
    db.usersByEmail.set(email, userId);
    db.wallets.set(userId, {
      userId,
      currency: 'USD',
      availableCents: 0,
      reservedCents: 0,
      bonusCents: 0,
      updatedAt: now,
    });
    db.paymentMethods.set(userId, []);
    db.recordAudit(userId, 'CUSTOMER', 'USER_REGISTERED', 'USER', userId, `Registered in state ${stateCode}`);

    const token = signToken({sub: userId, role: user.role, email: user.email});
    res.status(201).json({
      token,
      user: sanitizeUser(user),
      wallet: db.wallets.get(userId),
    });
  });

  router.post('/auth/login', authLimiter, (req, res) => {
    const body = req.body as Record<string, unknown>;
    const email = typeof body['email'] === 'string' ? body['email'].trim().toLowerCase() : '';
    const password = typeof body['password'] === 'string' ? body['password'] : '';
    const mfaCode = typeof body['mfaCode'] === 'string' ? body['mfaCode'].trim() : '';

    const userId = db.usersByEmail.get(email);
    const user = userId ? db.users.get(userId) : undefined;
    if (!user || !verifyPassword(password, user.passwordHash, user.passwordSalt)) {
      res.status(401).json({error: 'Invalid email or password.'});
      return;
    }
    if (user.accountStatus === 'CLOSED') {
      res.status(403).json({error: 'This account has been permanently closed.'});
      return;
    }
    if (user.mfaEnabled && mfaCode !== '424242') {
      res.status(202).json({
        mfaRequired: true,
        message: 'Enter your 6-digit sandbox MFA code (424242) to complete sign-in.',
      });
      return;
    }

    user.lastLoginAt = new Date().toISOString();
    const token = signToken({sub: user.id, role: user.role, email: user.email});
    res.json({
      token,
      user: sanitizeUser(user),
      wallet: db.wallets.get(user.id),
    });
  });

  router.post('/auth/logout', authenticate, (req: AuthedRequest, res) => {
    if (req.auth?.token) {
      db.revokedTokens.add(req.auth.token);
    }
    res.json({ok: true});
  });

  router.get('/auth/me', authenticate, (req: AuthedRequest, res) => {
    const auth = req.auth!;
    if (auth.role !== 'CUSTOMER' && auth.sub === 'admin_staff') {
      res.json({
        user: {
          id: 'admin_staff',
          email: auth.email,
          fullName: 'BETAMERICA Trading & Risk Director',
          role: auth.role,
          stateCode: 'NJ',
          kycStatus: 'VERIFIED',
          accountStatus: 'ACTIVE',
        },
        wallet: null,
      });
      return;
    }
    const user = db.users.get(auth.sub);
    if (!user) {
      res.status(404).json({error: 'Account not found.'});
      return;
    }
    res.json({
      user: sanitizeUser(user),
      wallet: db.wallets.get(user.id),
    });
  });

  router.post('/auth/password-reset', authLimiter, (req, res) => {
    const body = req.body as Record<string, unknown>;
    const email = typeof body['email'] === 'string' ? body['email'].trim().toLowerCase() : '';
    if (!email || !email.includes('@')) {
      res.status(400).json({error: 'Enter a valid email address.'});
      return;
    }
    // Never reveal account existence
    res.json({
      ok: true,
      message: 'If an account matches that email, sandbox reset instructions have been queued.',
    });
  });

  router.post('/auth/mfa/toggle', authenticate, (req: AuthedRequest, res) => {
    const user = db.users.get(req.auth!.sub);
    if (!user) {
      res.status(404).json({error: 'User not found.'});
      return;
    }
    user.mfaEnabled = !user.mfaEnabled;
    db.recordAudit(user.id, user.role, 'MFA_TOGGLED', 'USER', user.id, `MFA enabled=${user.mfaEnabled}`);
    res.json({user: sanitizeUser(user), sandboxMfaCode: '424242'});
  });

  // --- Admin Bootstrap & Staff Login (per security best practices) ---
  router.get('/admin/bootstrap-status', (_req, res) => {
    const envPasscodeSet = Boolean(process.env['ADMIN_PASSCODE'] && process.env['ADMIN_PASSCODE'].trim().length > 0);
    res.json({
      envPasscodeConfigured: envPasscodeSet,
      claimed: envPasscodeSet || db.adminCredential.claimed,
    });
  });

  router.post('/admin/bootstrap', authLimiter, (req, res) => {
    const envPasscode = process.env['ADMIN_PASSCODE']?.trim();
    if (envPasscode) {
      res.status(403).json({error: 'Admin passcode is managed via environment configuration.'});
      return;
    }
    if (db.adminCredential.claimed) {
      res.status(409).json({error: 'Admin credential has already been claimed.'});
      return;
    }
    const body = req.body as Record<string, unknown>;
    const email = typeof body['email'] === 'string' ? body['email'].trim().toLowerCase() : 'admin@betamerica.local';
    const passcode = typeof body['passcode'] === 'string' ? body['passcode'] : '';
    if (passcode.length < 8) {
      res.status(400).json({error: 'Choose an admin passcode of at least 8 characters.'});
      return;
    }
    const {hash, salt} = hashPassword(passcode);
    db.adminCredential = {
      claimed: true,
      email,
      passwordHash: hash,
      passwordSalt: salt,
    };
    db.recordAudit('admin_staff', 'ADMIN', 'ADMIN_CLAIMED', 'SYSTEM', 'admin_staff', `Claimed by ${email}`);
    const token = signToken({sub: 'admin_staff', role: 'ADMIN', email});
    res.status(201).json({
      token,
      admin: {id: 'admin_staff', email, role: 'ADMIN', fullName: 'BETAMERICA Administrator'},
    });
  });

  router.post('/admin/login', authLimiter, (req, res) => {
    const body = req.body as Record<string, unknown>;
    const passcode = typeof body['passcode'] === 'string' ? body['passcode'] : '';
    const email = typeof body['email'] === 'string' ? body['email'].trim().toLowerCase() : 'admin@betamerica.local';
    const envPasscode = process.env['ADMIN_PASSCODE']?.trim();

    if (envPasscode) {
      if (!timingSafeStringMatch(passcode, envPasscode)) {
        res.status(401).json({error: 'Invalid admin passcode.'});
        return;
      }
      const token = signToken({sub: 'admin_staff', role: 'ADMIN', email});
      res.json({token, admin: {id: 'admin_staff', email, role: 'ADMIN', fullName: 'BETAMERICA Administrator'}});
      return;
    }

    if (!db.adminCredential.claimed || !db.adminCredential.passwordHash || !db.adminCredential.passwordSalt) {
      res.status(400).json({error: 'Admin credential has not been initialized yet.'});
      return;
    }
    if (!verifyPassword(passcode, db.adminCredential.passwordHash, db.adminCredential.passwordSalt)) {
      res.status(401).json({error: 'Invalid admin passcode.'});
      return;
    }
    const token = signToken({
      sub: 'admin_staff',
      role: 'ADMIN',
      email: db.adminCredential.email || email,
    });
    res.json({
      token,
      admin: {
        id: 'admin_staff',
        email: db.adminCredential.email || email,
        role: 'ADMIN',
        fullName: 'BETAMERICA Administrator',
      },
    });
  });

  // --- Sportsbook Catalog & Events ---
  router.get('/sportsbook/catalog', (req, res) => {
    const stateCode = typeof req.query['state'] === 'string' ? req.query['state'].toUpperCase() : 'NJ';
    const jurisdiction = db.jurisdictions.find((j) => j.stateCode === stateCode) || db.jurisdictions[0];
    const allowedCompIds = new Set(
      db.competitions.filter((c) => c.allowedStates.includes(jurisdiction.stateCode)).map((c) => c.id),
    );
    const events = Array.from(db.events.values()).filter((ev) => allowedCompIds.has(ev.competitionId));
    res.json({
      jurisdiction,
      feedHealth: db.providerFeedHealth,
      sports: db.sports,
      competitions: db.competitions.filter((c) => allowedCompIds.has(c.id)),
      events,
      heroSlides: db.heroSlides,
    });
  });

  router.get('/sportsbook/events/:id', (req, res) => {
    const ev = db.events.get(req.params['id']);
    if (!ev) {
      res.status(404).json({error: 'Sporting event not found.'});
      return;
    }
    const relatedEvents = Array.from(db.events.values())
      .filter((other) => other.id !== ev.id && other.sportSlug === ev.sportSlug)
      .slice(0, 4);
    res.json({
      event: ev,
      relatedEvents,
      feedHealth: db.providerFeedHealth,
    });
  });

  // --- Server-Sent Events Live Feed ---
  router.get('/live/stream', (req, res) => {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    const sendPayload = (payload: LiveUpdatePayload) => {
      res.write(`data: ${JSON.stringify(payload)}\n\n`);
    };

    sendPayload({
      type: 'FEED_TICK',
      timestamp: new Date().toISOString(),
      feedHealth: db.providerFeedHealth,
      events: Array.from(db.events.values()),
    });

    const listener = (payload: LiveUpdatePayload) => {
      sendPayload(payload);
    };
    liveFeed.on('update', listener);

    const keepAlive = setInterval(() => {
      res.write(': keepalive\n\n');
    }, 20_000);

    req.on('close', () => {
      clearInterval(keepAlive);
      liveFeed.off('update', listener);
    });
  });

  // --- Global Search ---
  router.get('/search', (req, res) => {
    const q = typeof req.query['q'] === 'string' ? req.query['q'].trim().toLowerCase() : '';
    const category = typeof req.query['category'] === 'string' ? req.query['category'].toUpperCase() : 'ALL';
    if (!q) {
      res.json({sports: [], events: [], games: [], promotions: []});
      return;
    }
    const sports =
      category === 'ALL' || category === 'SPORTS'
        ? db.sports.filter((s) => s.name.toLowerCase().includes(q))
        : [];
    const events =
      category === 'ALL' || category === 'EVENTS'
        ? Array.from(db.events.values()).filter(
            (e) =>
              e.homeTeam.toLowerCase().includes(q) ||
              e.awayTeam.toLowerCase().includes(q) ||
              e.competitionName.toLowerCase().includes(q) ||
              e.sportName.toLowerCase().includes(q) ||
              e.markets.some((m) => m.name.toLowerCase().includes(q)),
          )
        : [];
    const games =
      category === 'ALL' || category === 'CASINO'
        ? db.casinoGames.filter(
            (g) => g.title.toLowerCase().includes(q) || g.category.toLowerCase().includes(q),
          )
        : [];
    const promotions =
      category === 'ALL' || category === 'PROMOTIONS'
        ? db.promotions.filter(
            (p) => p.active && (p.title.toLowerCase().includes(q) || p.subtitle.toLowerCase().includes(q)),
          )
        : [];
    res.json({sports, events, games, promotions});
  });

  // --- Bet Validation & Placement (12-step authoritative backend workflow) ---
  function validateAndPriceBet(params: {
    user: StoredUser;
    betType: 'SINGLE' | 'PARLAY' | 'SYSTEM';
    systemSize?: number;
    stakeCents: number;
    oddsPolicy: 'NONE' | 'HIGHER' | 'ANY';
    items: {selectionId: string; expectedAmericanOdds?: number}[];
  }) {
    const {user, betType, systemSize, stakeCents, oddsPolicy, items} = params;

    // 2. Jurisdiction eligibility
    const jurisdiction = db.jurisdictions.find((j) => j.stateCode === user.stateCode);
    if (!jurisdiction || !jurisdiction.sportsbookEnabled) {
      return {error: `Sportsbook wagering is not authorized in ${user.stateCode}.`, status: 403};
    }

    // 3. Account & KYC status
    if (user.accountStatus === 'SELF_EXCLUDED' || (user.limits.selfExcludedUntil && new Date(user.limits.selfExcludedUntil) > new Date())) {
      return {error: 'Self-exclusion is active on your account. Wagering is blocked.', status: 403};
    }
    if (user.accountStatus === 'TIMEOUT' || (user.limits.timeoutUntil && new Date(user.limits.timeoutUntil) > new Date())) {
      return {error: 'Cool-off time-out period is active on your account.', status: 403};
    }
    if (user.kycStatus !== 'VERIFIED') {
      return {error: 'Identity & age verification (KYC) must be completed before placing bets.', status: 403};
    }

    // 9. Stake bounds
    if (!Number.isInteger(stakeCents) || stakeCents < 100 || stakeCents > 1000000) {
      return {error: 'Stake must be between $1.00 and $10,000.00.', status: 400};
    }

    // 4. Responsible gambling limits
    const todayStart = new Date();
    todayStart.setUTCHours(0, 0, 0, 0);
    const todayWagered = Array.from(db.bets.values())
      .filter((b) => b.userId === user.id && new Date(b.createdAt) >= todayStart)
      .reduce((acc, b) => acc + b.stakeCents, 0);

    if (user.limits.dailyWagerLimitCents !== null && todayWagered + stakeCents > user.limits.dailyWagerLimitCents) {
      return {
        error: `Daily wagering limit ($${(user.limits.dailyWagerLimitCents / 100).toFixed(2)}) would be exceeded.`,
        status: 403,
      };
    }

    // 5. Wallet balance
    const wallet = db.wallets.get(user.id);
    if (!wallet || wallet.availableCents < stakeCents) {
      return {error: 'Insufficient available wallet balance.', status: 400};
    }

    if (!Array.isArray(items) || items.length === 0) {
      return {error: 'At least one selection is required.', status: 400};
    }
    if (betType === 'SINGLE' && items.length !== 1) {
      return {error: 'Single bets must contain exactly one selection.', status: 400};
    }
    if (betType === 'PARLAY' && items.length < 2) {
      return {error: 'Parlay bets require at least two selections.', status: 400};
    }
    if (betType === 'SYSTEM' && items.length < 3) {
      return {error: 'System bets require at least three selections.', status: 400};
    }

    // Duplicate & correlation check + authoritative lookup
    const seenSelections = new Set<string>();
    const seenEvents = new Set<string>();
    const resolved: {
      eventId: string;
      eventTitle: string;
      marketId: string;
      marketName: string;
      selectionId: string;
      selectionName: string;
      americanOdds: number;
      decimalOdds: number;
    }[] = [];

    for (const item of items) {
      if (seenSelections.has(item.selectionId)) {
        return {error: 'Duplicate selections are not permitted on the same bet.', status: 400};
      }
      seenSelections.add(item.selectionId);

      const found = resolveSelectionById(item.selectionId);
      if (!found) {
        return {error: `Selection ${item.selectionId} not found.`, status: 404};
      }
      const {event, market, selection} = found;

      // 6. Feed freshness & market suspension
      if (!checkEventFeedFresh(event.id)) {
        return {error: 'Sports data feed is unavailable or stale. Live markets are suspended.', status: 503};
      }
      if (event.status === 'SUSPENDED' || event.status === 'SETTLED') {
        return {error: `${event.homeTeam} vs ${event.awayTeam} is not open for betting.`, status: 409};
      }
      if (market.status !== 'OPEN' || selection.status !== 'OPEN') {
        return {error: `Market "${market.name}" (${selection.name}) is currently suspended.`, status: 409};
      }

      if (betType !== 'SINGLE') {
        if (seenEvents.has(event.id)) {
          return {
            error: `Correlated selections from the same event (${event.homeTeam} vs ${event.awayTeam}) cannot be combined.`,
            status: 400,
          };
        }
        seenEvents.add(event.id);
      }

      // 8. Odds change policy
      if (typeof item.expectedAmericanOdds === 'number' && item.expectedAmericanOdds !== selection.americanOdds) {
        const expectedDec = americanToDecimal(item.expectedAmericanOdds);
        if (oddsPolicy === 'NONE') {
          return {
            error: `Odds changed for ${selection.name} (${item.expectedAmericanOdds} -> ${selection.americanOdds}). Confirm new odds to proceed.`,
            status: 409,
            oddsChanged: true,
          };
        }
        if (oddsPolicy === 'HIGHER' && selection.decimalOdds < expectedDec) {
          return {
            error: `Odds shortened for ${selection.name} (${item.expectedAmericanOdds} -> ${selection.americanOdds}).`,
            status: 409,
            oddsChanged: true,
          };
        }
      }

      resolved.push({
        eventId: event.id,
        eventTitle: `${event.homeTeam} vs ${event.awayTeam}`,
        marketId: market.id,
        marketName: market.name,
        selectionId: selection.id,
        selectionName: selection.name,
        americanOdds: selection.americanOdds,
        decimalOdds: selection.decimalOdds,
      });
    }

    const oddsList = resolved.map((r) => r.americanOdds);
    let profitCents = 0;
    let totalReturnCents = 0;
    let combinedDecimal = 1;
    let combinedAmerican = 100;

    if (betType === 'SINGLE') {
      const r = resolved[0];
      profitCents = calculateSingleProfitCents(stakeCents, r.americanOdds);
      totalReturnCents = stakeCents + profitCents;
      combinedDecimal = r.decimalOdds;
      combinedAmerican = r.americanOdds;
    } else if (betType === 'PARLAY') {
      const res = calculateParlayPayout(stakeCents, oddsList);
      profitCents = res.profitCents;
      totalReturnCents = res.totalReturnCents;
      combinedDecimal = res.combinedDecimal;
      combinedAmerican = res.combinedAmerican;
    } else {
      const sSize = systemSize && systemSize >= 2 && systemSize < resolved.length ? systemSize : 2;
      const res = calculateSystemPayout(stakeCents, oddsList, sSize);
      profitCents = res.maxProfitCents;
      totalReturnCents = res.maxReturnCents;
      combinedDecimal = res.combinedDecimal;
      combinedAmerican = Math.round((res.combinedDecimal - 1) * 100);
    }

    return {
      ok: true as const,
      resolved,
      profitCents,
      totalReturnCents,
      combinedDecimal,
      combinedAmerican,
    };
  }

  router.post('/bets/validate', authenticate, (req: AuthedRequest, res) => {
    const user = db.users.get(req.auth!.sub);
    if (!user) {
      res.status(404).json({error: 'Customer account not found.'});
      return;
    }
    const body = req.body as Record<string, unknown>;
    const betType = (body['betType'] as 'SINGLE' | 'PARLAY' | 'SYSTEM') || 'SINGLE';
    const stakeCents = Number(body['stakeCents'] || 0);
    const oddsPolicy = (body['oddsPolicy'] as 'NONE' | 'HIGHER' | 'ANY') || 'NONE';
    const systemSize = typeof body['systemSize'] === 'number' ? body['systemSize'] : undefined;
    const items = Array.isArray(body['items']) ? (body['items'] as {selectionId: string; expectedAmericanOdds?: number}[]) : [];

    const result = validateAndPriceBet({user, betType, systemSize, stakeCents, oddsPolicy, items});
    if ('error' in result) {
      res.status(result.status || 400).json({error: result.error, oddsChanged: Boolean((result as {oddsChanged?: boolean}).oddsChanged)});
      return;
    }
    res.json(result);
  });

  router.post('/bets', authenticate, betLimiter, async (req: AuthedRequest, res) => {
    const user = db.users.get(req.auth!.sub);
    if (!user) {
      res.status(404).json({error: 'Customer account not found.'});
      return;
    }
    const body = req.body as Record<string, unknown>;
    const betType = (body['betType'] as 'SINGLE' | 'PARLAY' | 'SYSTEM') || 'SINGLE';
    const stakeCents = Number(body['stakeCents'] || 0);
    const oddsPolicy = (body['oddsPolicy'] as 'NONE' | 'HIGHER' | 'ANY') || 'HIGHER';
    const systemSize = typeof body['systemSize'] === 'number' ? body['systemSize'] : undefined;
    const idempotencyKey = typeof body['idempotencyKey'] === 'string' && body['idempotencyKey'].trim()
      ? body['idempotencyKey'].trim()
      : randomUUID();
    const items = Array.isArray(body['items']) ? (body['items'] as {selectionId: string; expectedAmericanOdds?: number}[]) : [];

    const result = await db.withLock(`wallet:${user.id}`, () => {
      if (db.processedIdempotencyKeys.has(`bet:${user.id}:${idempotencyKey}`)) {
        const existing = Array.from(db.bets.values()).find(
          (b) => b.userId === user.id && b.idempotencyKey === idempotencyKey,
        );
        if (existing) {
          return {duplicate: true, bet: existing, wallet: db.wallets.get(user.id)};
        }
      }

      const check = validateAndPriceBet({user, betType, systemSize, stakeCents, oddsPolicy, items});
      if ('error' in check) {
        return check;
      }

      const wallet = db.wallets.get(user.id)!;
      wallet.availableCents -= stakeCents;
      wallet.reservedCents += stakeCents;
      wallet.updatedAt = new Date().toISOString();

      const betId = `bet_${randomUUID().slice(0, 10)}`;
      const bet: BetRecord = {
        id: betId,
        userId: user.id,
        betType,
        systemSize: betType === 'SYSTEM' ? (systemSize || 2) : undefined,
        stakeCents,
        potentialProfitCents: check.profitCents,
        potentialPayoutCents: check.totalReturnCents,
        settledPayoutCents: 0,
        combinedDecimalOdds: check.combinedDecimal,
        combinedAmericanOdds: check.combinedAmerican,
        status: 'OPEN',
        stateCode: user.stateCode,
        oddsPolicy,
        idempotencyKey,
        selections: check.resolved.map((r) => ({
          eventId: r.eventId,
          eventTitle: r.eventTitle,
          marketId: r.marketId,
          marketName: r.marketName,
          selectionId: r.selectionId,
          selectionName: r.selectionName,
          acceptedAmericanOdds: r.americanOdds,
          acceptedDecimalOdds: r.decimalOdds,
          outcome: 'PENDING',
        })),
        createdAt: new Date().toISOString(),
        settledAt: null,
      };

      for (const s of check.resolved) {
        const found = resolveSelectionById(s.selectionId);
        if (found) {
          found.selection.exposureCents += check.profitCents;
        }
      }

      db.bets.set(betId, bet);
      db.processedIdempotencyKeys.add(`bet:${user.id}:${idempotencyKey}`);
      db.postDoubleEntry({
        userId: user.id,
        debitAccount: `CUST_AVAILABLE:${user.id}`,
        creditAccount: `CUST_RESERVED:${user.id}`,
        amountCents: stakeCents,
        type: 'BET_RESERVE',
        referenceId: betId,
        description: `${betType} Bet Placed (${bet.selections.map((s) => s.selectionName).join(' + ')})`,
      });
      user.loyaltyPoints += Math.max(5, Math.floor(stakeCents / 100));
      db.recordAudit(user.id, 'CUSTOMER', 'BET_PLACED', 'BET', betId, `Stake $${(stakeCents / 100).toFixed(2)}`);

      return {ok: true, bet, wallet};
    });

    if ('error' in result) {
      res.status(result.status || 400).json({
        error: result.error,
        oddsChanged: Boolean((result as {oddsChanged?: boolean}).oddsChanged),
      });
      return;
    }
    res.status(201).json(result);
  });

  router.get('/bets', authenticate, (req: AuthedRequest, res) => {
    const statusFilter = typeof req.query['status'] === 'string' ? req.query['status'].toUpperCase() : 'ALL';
    const userBets = Array.from(db.bets.values())
      .filter((b) => b.userId === req.auth!.sub)
      .filter((b) => statusFilter === 'ALL' || b.status === statusFilter)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    res.json({bets: userBets});
  });

  router.post('/bets/:id/cashout', authenticate, async (req: AuthedRequest, res) => {
    const betId = paramStr(req.params['id']);
    const result = await db.withLock(`wallet:${req.auth!.sub}`, () => {
      const bet = db.bets.get(betId);
      if (!bet || bet.userId !== req.auth!.sub) {
        return {error: 'Bet not found.', status: 404};
      }
      if (bet.status !== 'OPEN') {
        return {error: 'Only open bets can be cashed out.', status: 409};
      }
      const wallet = db.wallets.get(bet.userId)!;
      const cashoutValueCents = Math.round(bet.stakeCents * 0.9);
      wallet.reservedCents = Math.max(0, wallet.reservedCents - bet.stakeCents);
      wallet.availableCents += cashoutValueCents;
      wallet.updatedAt = new Date().toISOString();

      bet.status = 'CASHED_OUT';
      bet.settledPayoutCents = cashoutValueCents;
      bet.settledAt = new Date().toISOString();

      db.postDoubleEntry({
        userId: bet.userId,
        debitAccount: `CUST_RESERVED:${bet.userId}`,
        creditAccount: `CUST_AVAILABLE:${bet.userId}`,
        amountCents: cashoutValueCents,
        type: 'BET_REFUND',
        referenceId: bet.id,
        description: `Cash Out Settlement for ${bet.id}`,
      });
      const houseKeep = bet.stakeCents - cashoutValueCents;
      if (houseKeep > 0) {
        db.postDoubleEntry({
          userId: bet.userId,
          debitAccount: `CUST_RESERVED:${bet.userId}`,
          creditAccount: 'HOUSE_GGR_SPORTS',
          amountCents: houseKeep,
          type: 'BET_SETTLE_LOSS',
          referenceId: bet.id,
          description: `Cash Out Margin for ${bet.id}`,
        });
      }
      return {ok: true, bet, wallet};
    });

    if ('error' in result) {
      res.status(result.status || 400).json({error: result.error});
      return;
    }
    res.json(result);
  });

  // --- Customer Wallet & Payments ---
  router.get('/wallet', authenticate, (req: AuthedRequest, res) => {
    const userId = req.auth!.sub;
    const wallet = db.wallets.get(userId);
    const entries = db.ledgerEntries.filter((e) => e.userId === userId && e.account.startsWith('CUST_'));
    const payments = db.paymentTransactions.filter((p) => p.userId === userId);
    const methods = db.paymentMethods.get(userId) || [];
    res.json({wallet, ledgerEntries: entries, payments, paymentMethods: methods});
  });

  router.post('/wallet/payment-methods', authenticate, (req: AuthedRequest, res) => {
    const userId = req.auth!.sub;
    const body = req.body as Record<string, unknown>;
    const type = (body['type'] as 'ACH' | 'DEBIT_CARD' | 'PAYPAL_SANDBOX') || 'DEBIT_CARD';
    const label = typeof body['label'] === 'string' ? body['label'].trim() : 'Sandbox Bank Card';
    const last4 = typeof body['last4'] === 'string' ? body['last4'].replace(/\D/g, '').slice(-4) : '4242';
    if (last4.length < 4) {
      res.status(400).json({error: 'Provide last 4 digits only (raw card numbers are never stored).'});
      return;
    }
    const tokenized = sandboxPaymentProvider.tokenizeMethod(type, label, last4);
    const method = {
      id: `pm_${randomUUID().slice(0, 8)}`,
      userId,
      type: tokenized.type,
      label: tokenized.label,
      last4: tokenized.last4,
      token: tokenized.token,
      createdAt: new Date().toISOString(),
    };
    const list = db.paymentMethods.get(userId) || [];
    list.push(method);
    db.paymentMethods.set(userId, list);
    res.status(201).json({paymentMethod: method});
  });

  router.post('/wallet/deposit', authenticate, async (req: AuthedRequest, res) => {
    const user = db.users.get(req.auth!.sub);
    if (!user) {
      res.status(404).json({error: 'Customer not found.'});
      return;
    }
    const body = req.body as Record<string, unknown>;
    const amountCents = Number(body['amountCents'] || 0);
    const methodId = typeof body['methodId'] === 'string' ? body['methodId'] : '';
    const idempotencyKey = typeof body['idempotencyKey'] === 'string' ? body['idempotencyKey'] : randomUUID();

    if (!Number.isInteger(amountCents) || amountCents < 500 || amountCents > 1000000) {
      res.status(400).json({error: 'Deposit must be between $5.00 and $10,000.00.'});
      return;
    }

    const result = await db.withLock(`wallet:${user.id}`, () => {
      if (db.processedIdempotencyKeys.has(`dep:${user.id}:${idempotencyKey}`)) {
        return {duplicate: true, wallet: db.wallets.get(user.id)};
      }
      if (user.accountStatus === 'SELF_EXCLUDED') {
        return {error: 'Self-excluded accounts cannot make deposits.', status: 403};
      }
      const todayStart = new Date();
      todayStart.setUTCHours(0, 0, 0, 0);
      const depositedToday = db.paymentTransactions
        .filter((p) => p.userId === user.id && p.kind === 'DEPOSIT' && new Date(p.createdAt) >= todayStart)
        .reduce((sum, p) => sum + p.amountCents, 0);
      if (user.limits.dailyDepositLimitCents !== null && depositedToday + amountCents > user.limits.dailyDepositLimitCents) {
        return {
          error: `Daily deposit limit ($${(user.limits.dailyDepositLimitCents / 100).toFixed(2)}) reached.`,
          status: 403,
        };
      }

      const methods = db.paymentMethods.get(user.id) || [];
      let method = methods.find((m) => m.id === methodId);
      if (!method) {
        const tok = sandboxPaymentProvider.tokenizeMethod('ACH', 'Sandbox Instant Bank', '8812');
        method = {
          id: `pm_${randomUUID().slice(0, 8)}`,
          userId: user.id,
          type: tok.type,
          label: tok.label,
          last4: tok.last4,
          token: tok.token,
          createdAt: new Date().toISOString(),
        };
        methods.push(method);
        db.paymentMethods.set(user.id, methods);
      }

      const authRes = sandboxPaymentProvider.authorizeDeposit(amountCents, method.token);
      if (!authRes.approved) {
        return {error: 'Sandbox payment authorization declined.', status: 402};
      }

      const wallet = db.wallets.get(user.id)!;
      wallet.availableCents += amountCents;
      wallet.updatedAt = new Date().toISOString();

      const tx = {
        id: `pay_${randomUUID().slice(0, 10)}`,
        userId: user.id,
        kind: 'DEPOSIT' as const,
        amountCents,
        methodLabel: `${method.label} •••• ${method.last4}`,
        providerRef: authRes.providerRef,
        status: 'COMPLETED' as const,
        createdAt: new Date().toISOString(),
      };
      db.paymentTransactions.unshift(tx);
      db.processedIdempotencyKeys.add(`dep:${user.id}:${idempotencyKey}`);
      db.postDoubleEntry({
        userId: user.id,
        debitAccount: 'HOUSE_TREASURY',
        creditAccount: `CUST_AVAILABLE:${user.id}`,
        amountCents,
        type: 'DEPOSIT',
        referenceId: tx.id,
        description: `Sandbox Deposit via ${tx.methodLabel}`,
      });
      db.recordAudit(user.id, 'CUSTOMER', 'DEPOSIT_COMPLETED', 'WALLET', user.id, `$${(amountCents / 100).toFixed(2)}`);
      return {ok: true, transaction: tx, wallet};
    });

    if ('error' in result) {
      res.status(result.status || 400).json({error: result.error});
      return;
    }
    res.status(201).json(result);
  });

  router.post('/wallet/withdraw', authenticate, async (req: AuthedRequest, res) => {
    const user = db.users.get(req.auth!.sub);
    if (!user) {
      res.status(404).json({error: 'Customer not found.'});
      return;
    }
    const body = req.body as Record<string, unknown>;
    const amountCents = Number(body['amountCents'] || 0);
    if (!Number.isInteger(amountCents) || amountCents < 1000) {
      res.status(400).json({error: 'Minimum withdrawal is $10.00.'});
      return;
    }
    if (user.kycStatus !== 'VERIFIED') {
      res.status(403).json({error: 'Complete KYC verification before withdrawing.'});
      return;
    }

    const result = await db.withLock(`wallet:${user.id}`, () => {
      const wallet = db.wallets.get(user.id)!;
      if (wallet.availableCents < amountCents) {
        return {error: 'Insufficient available funds for withdrawal.', status: 400};
      }
      const methods = db.paymentMethods.get(user.id) || [];
      const method = methods[0];
      const token = method?.token || 'tok_sbx_defaultbank';
      const proc = sandboxPaymentProvider.processWithdrawal(amountCents, token);
      if (!proc.approved) {
        return {error: 'Withdrawal rejected by sandbox payment adapter.', status: 402};
      }

      wallet.availableCents -= amountCents;
      wallet.updatedAt = new Date().toISOString();

      const tx = {
        id: `pay_${randomUUID().slice(0, 10)}`,
        userId: user.id,
        kind: 'WITHDRAWAL' as const,
        amountCents,
        methodLabel: method ? `${method.label} •••• ${method.last4}` : 'Sandbox ACH Transfer',
        providerRef: proc.providerRef,
        status: 'COMPLETED' as const,
        createdAt: new Date().toISOString(),
      };
      db.paymentTransactions.unshift(tx);
      db.postDoubleEntry({
        userId: user.id,
        debitAccount: `CUST_AVAILABLE:${user.id}`,
        creditAccount: 'HOUSE_TREASURY',
        amountCents,
        type: 'WITHDRAWAL',
        referenceId: tx.id,
        description: `Sandbox Withdrawal to ${tx.methodLabel}`,
      });
      db.recordAudit(user.id, 'CUSTOMER', 'WITHDRAWAL_COMPLETED', 'WALLET', user.id, `$${(amountCents / 100).toFixed(2)}`);
      return {ok: true, transaction: tx, wallet};
    });

    if ('error' in result) {
      res.status(result.status || 400).json({error: result.error});
      return;
    }
    res.status(201).json(result);
  });

  // --- Account, KYC, & Responsible Gambling ---
  router.get('/account', authenticate, (req: AuthedRequest, res) => {
    const user = db.users.get(req.auth!.sub);
    if (!user) {
      res.status(404).json({error: 'User not found.'});
      return;
    }
    res.json({
      user: sanitizeUser(user),
      wallet: db.wallets.get(user.id),
      jurisdiction: db.jurisdictions.find((j) => j.stateCode === user.stateCode),
    });
  });

  router.put('/account/profile', authenticate, (req: AuthedRequest, res) => {
    const user = db.users.get(req.auth!.sub);
    if (!user) {
      res.status(404).json({error: 'User not found.'});
      return;
    }
    const body = req.body as Record<string, unknown>;
    if (typeof body['fullName'] === 'string' && body['fullName'].trim().length >= 2) {
      user.fullName = body['fullName'].trim();
    }
    if (typeof body['address'] === 'string' && body['address'].trim().length >= 4) {
      user.address = body['address'].trim();
    }
    if (typeof body['stateCode'] === 'string') {
      const code = body['stateCode'].trim().toUpperCase();
      if (db.jurisdictions.some((j) => j.stateCode === code)) {
        user.stateCode = code;
      }
    }
    res.json({user: sanitizeUser(user)});
  });

  router.post('/account/kyc', authenticate, (req: AuthedRequest, res) => {
    const user = db.users.get(req.auth!.sub);
    if (!user) {
      res.status(404).json({error: 'User not found.'});
      return;
    }
    const body = req.body as Record<string, unknown>;
    const last4Ssn = typeof body['last4Ssn'] === 'string' ? body['last4Ssn'].trim() : '';
    const documentType = typeof body['documentType'] === 'string' ? body['documentType'].trim() : 'DRIVERS_LICENSE';
    if (!/^\d{4}$/.test(last4Ssn)) {
      res.status(400).json({error: 'Provide 4 digits for sandbox identity verification simulation.'});
      return;
    }
    user.kycStatus = 'VERIFIED';
    db.recordAudit(user.id, 'CUSTOMER', 'KYC_SANDBOX_VERIFIED', 'USER', user.id, `Doc: ${documentType}`);
    res.json({user: sanitizeUser(user), message: 'Simulated KYC verification approved for sandbox mode.'});
  });

  router.put('/account/limits', authenticate, (req: AuthedRequest, res) => {
    const user = db.users.get(req.auth!.sub);
    if (!user) {
      res.status(404).json({error: 'User not found.'});
      return;
    }
    const body = req.body as Record<string, unknown>;
    const toNullableInt = (val: unknown) => {
      if (val === null || val === '' || val === undefined) {
        return null;
      }
      const n = Number(val);
      return Number.isFinite(n) && n > 0 ? Math.round(n) : null;
    };
    user.limits.dailyDepositLimitCents = toNullableInt(body['dailyDepositLimitCents']);
    user.limits.weeklyLossLimitCents = toNullableInt(body['weeklyLossLimitCents']);
    user.limits.dailyWagerLimitCents = toNullableInt(body['dailyWagerLimitCents']);
    user.limits.sessionTimeLimitMinutes = toNullableInt(body['sessionTimeLimitMinutes']);
    user.limits.realityCheckMinutes = toNullableInt(body['realityCheckMinutes']);
    if (typeof body['marketingOptOut'] === 'boolean') {
      user.limits.marketingOptOut = body['marketingOptOut'];
    }
    db.recordAudit(user.id, 'CUSTOMER', 'RG_LIMITS_UPDATED', 'USER', user.id, JSON.stringify(user.limits));
    res.json({user: sanitizeUser(user)});
  });

  router.post('/account/self-exclude', authenticate, (req: AuthedRequest, res) => {
    const user = db.users.get(req.auth!.sub);
    if (!user) {
      res.status(404).json({error: 'User not found.'});
      return;
    }
    const body = req.body as Record<string, unknown>;
    const mode = body['mode'] === 'TIMEOUT_7D' ? 'TIMEOUT_7D' : 'SELF_EXCLUDE_6M';
    if (mode === 'TIMEOUT_7D') {
      user.accountStatus = 'TIMEOUT';
      user.limits.timeoutUntil = new Date(Date.now() + 7 * 86400_000).toISOString();
    } else {
      user.accountStatus = 'SELF_EXCLUDED';
      user.limits.selfExcludedUntil = new Date(Date.now() + 180 * 86400_000).toISOString();
      user.limits.marketingOptOut = true;
    }
    db.recordAudit(user.id, 'CUSTOMER', mode, 'USER', user.id, 'Responsible gambling restriction activated');
    res.json({user: sanitizeUser(user)});
  });

  router.put('/account/notifications', authenticate, (req: AuthedRequest, res) => {
    const user = db.users.get(req.auth!.sub);
    if (!user) {
      res.status(404).json({error: 'User not found.'});
      return;
    }
    const body = req.body as Record<string, unknown>;
    if (typeof body['betSettlements'] === 'boolean') user.notifications.betSettlements = body['betSettlements'];
    if (typeof body['oddsMovement'] === 'boolean') user.notifications.oddsMovement = body['oddsMovement'];
    if (typeof body['promotions'] === 'boolean') user.notifications.promotions = body['promotions'];
    if (typeof body['securityAlerts'] === 'boolean') user.notifications.securityAlerts = body['securityAlerts'];
    res.json({user: sanitizeUser(user)});
  });

  // --- Promotions & VIP ---
  router.get('/promotions', (req: AuthedRequest, res) => {
    const authHeader = req.headers.authorization;
    let stateCode = typeof req.query['state'] === 'string' ? req.query['state'].toUpperCase() : 'NJ';
    let marketingOptOut = false;

    if (authHeader?.startsWith('Bearer ')) {
      const payload = verifyToken(authHeader.slice('Bearer '.length).trim());
      if (payload) {
        const user = db.users.get(payload.sub);
        if (user) {
          stateCode = user.stateCode;
          marketingOptOut = user.limits.marketingOptOut || user.accountStatus === 'SELF_EXCLUDED';
        }
      }
    }

    if (marketingOptOut) {
      res.json({promotions: [], suppressedReason: 'Marketing and promotions suppressed per responsible gambling preferences.'});
      return;
    }

    const active = db.promotions.filter((p) => p.active && p.eligibleStates.includes(stateCode));
    res.json({promotions: active, stateCode});
  });

  router.post('/promotions/:id/claim', authenticate, async (req: AuthedRequest, res) => {
    const user = db.users.get(req.auth!.sub);
    if (!user) {
      res.status(404).json({error: 'User not found.'});
      return;
    }
    if (user.accountStatus === 'SELF_EXCLUDED' || user.limits.marketingOptOut) {
      res.status(403).json({error: 'Promotions are disabled due to responsible gambling or exclusion settings.'});
      return;
    }
    const promo = db.promotions.find((p) => p.id === req.params['id'] && p.active);
    if (!promo) {
      res.status(404).json({error: 'Promotion not found or inactive.'});
      return;
    }
    if (!promo.eligibleStates.includes(user.stateCode)) {
      res.status(403).json({error: `Promotion not eligible in ${user.stateCode}.`});
      return;
    }

    const result = await db.withLock(`wallet:${user.id}`, () => {
      const key = `promo:${user.id}:${promo.id}`;
      if (db.processedIdempotencyKeys.has(key)) {
        return {error: 'You have already claimed this sandbox promotion.', status: 409};
      }
      const bonusCredit = Math.min(promo.maxBonusCents, 10000); // $100 sandbox promo credit
      const wallet = db.wallets.get(user.id)!;
      wallet.bonusCents += bonusCredit;
      wallet.availableCents += bonusCredit;
      wallet.updatedAt = new Date().toISOString();
      promo.redemptionCount++;
      db.processedIdempotencyKeys.add(key);

      db.postDoubleEntry({
        userId: user.id,
        debitAccount: 'PROMO_EXPENSE',
        creditAccount: `CUST_AVAILABLE:${user.id}`,
        amountCents: bonusCredit,
        type: 'PROMO_CREDIT',
        referenceId: promo.id,
        description: `Sandbox Promo Claimed: ${promo.code}`,
      });
      return {ok: true, bonusCreditCents: bonusCredit, wallet};
    });

    if ('error' in result) {
      res.status(result.status || 400).json({error: result.error});
      return;
    }
    res.json(result);
  });

  router.get('/vip', authenticate, (req: AuthedRequest, res) => {
    const user = db.users.get(req.auth!.sub);
    if (!user) {
      res.status(404).json({error: 'Customer not found.'});
      return;
    }
    const points = user.loyaltyPoints;
    const tier = points >= 5000 ? 'PLATINUM' : points >= 2000 ? 'GOLD' : points >= 500 ? 'SILVER' : 'BRONZE';
    user.vipTier = tier;
    res.json({
      tier,
      loyaltyPoints: points,
      nextTierPoints: tier === 'BRONZE' ? 500 : tier === 'SILVER' ? 2000 : tier === 'GOLD' ? 5000 : 10000,
      accountManager: tier === 'GOLD' || tier === 'PLATINUM' ? 'Marcus Vance (VIP Concierge)' : 'Assigned at Gold Tier (2,000 pts)',
      eligible: user.accountStatus === 'ACTIVE' && !user.limits.marketingOptOut,
      rewards: [
        {name: 'Weekly Sandbox Free Bet', requirement: 'Silver+', active: points >= 500},
        {name: 'Priority Withdrawal Queue', requirement: 'Gold+', active: points >= 2000},
        {name: 'Dedicated VIP Host & Event Invites', requirement: 'Platinum', active: points >= 5000},
      ],
    });
  });

  // --- Casino Platform (Sandbox Demonstration Provider Adapter) ---
  router.get('/casino/games', (req, res) => {
    const stateCode = typeof req.query['state'] === 'string' ? req.query['state'].toUpperCase() : 'NJ';
    const jurisdiction = db.jurisdictions.find((j) => j.stateCode === stateCode);
    const games = db.casinoGames.map((g) => ({
      ...g,
      jurisdictionAllowed:
        Boolean(jurisdiction?.casinoEnabled) && !g.restrictedStates.includes(stateCode),
    }));
    res.json({
      games,
      mode: 'SANDBOX_DEMONSTRATION',
      jurisdiction,
    });
  });

  router.get('/casino/history', authenticate, (req: AuthedRequest, res) => {
    const rounds = db.casinoRounds.filter((r) => r.userId === req.auth!.sub).slice(0, 50);
    res.json({rounds});
  });

  router.post('/casino/sessions/launch', authenticate, (req: AuthedRequest, res) => {
    const user = db.users.get(req.auth!.sub);
    if (!user) {
      res.status(404).json({error: 'User not found.'});
      return;
    }
    if (user.accountStatus === 'SELF_EXCLUDED' || user.accountStatus === 'TIMEOUT') {
      res.status(403).json({error: 'Casino access blocked by active responsible gambling restrictions.'});
      return;
    }
    const body = req.body as Record<string, unknown>;
    const gameId = typeof body['gameId'] === 'string' ? body['gameId'] : '';
    const game = db.casinoGames.find((g) => g.id === gameId && g.enabled);
    if (!game) {
      res.status(404).json({error: 'Casino game not found or disabled.'});
      return;
    }
    const jurisdiction = db.jurisdictions.find((j) => j.stateCode === user.stateCode);
    if (!jurisdiction?.casinoEnabled || game.restrictedStates.includes(user.stateCode)) {
      res.status(403).json({error: `Online casino games are restricted in ${user.stateCode}. Switch to NJ/PA/MI in Sandbox Profile.`});
      return;
    }

    const session = {
      id: `cs_${randomUUID().slice(0, 10)}`,
      userId: user.id,
      gameId: game.id,
      gameTitle: game.title,
      mode: 'SANDBOX_DEMO' as const,
      status: 'ACTIVE' as const,
      createdAt: new Date().toISOString(),
      closedAt: null,
    };
    db.casinoSessions.set(session.id, session);
    res.status(201).json({session, game, wallet: db.wallets.get(user.id)});
  });

  router.post('/casino/sessions/:id/play', authenticate, async (req: AuthedRequest, res) => {
    const session = db.casinoSessions.get(paramStr(req.params['id']));
    if (!session || session.userId !== req.auth!.sub || session.status !== 'ACTIVE') {
      res.status(404).json({error: 'Active casino session not found.'});
      return;
    }
    const user = db.users.get(req.auth!.sub)!;
    const game = db.casinoGames.find((g) => g.id === session.gameId)!;
    const body = req.body as Record<string, unknown>;
    const wagerCents = Number(body['wagerCents'] || 0);
    const choice = typeof body['choice'] === 'string' ? body['choice'] : undefined;

    if (!Number.isInteger(wagerCents) || wagerCents < game.minBetCents || wagerCents > game.maxBetCents) {
      res.status(400).json({
        error: `Wager must be between $${(game.minBetCents / 100).toFixed(2)} and $${(game.maxBetCents / 100).toFixed(2)}.`,
      });
      return;
    }

    const result = await db.withLock(`wallet:${user.id}`, () => {
      if (user.kycStatus !== 'VERIFIED') {
        return {error: 'Complete KYC verification in Account before playing with sandbox wallet funds.', status: 403};
      }
      const wallet = db.wallets.get(user.id)!;
      if (wallet.availableCents < wagerCents) {
        return {error: 'Insufficient available balance.', status: 400};
      }

      wallet.availableCents -= wagerCents;
      const outcome = sandboxCasinoProvider.playRound(game.id, wagerCents, choice);
      wallet.availableCents += outcome.winCents;
      wallet.updatedAt = new Date().toISOString();

      const roundId = `cr_${randomUUID().slice(0, 10)}`;
      db.postDoubleEntry({
        userId: user.id,
        debitAccount: `CUST_AVAILABLE:${user.id}`,
        creditAccount: 'HOUSE_GGR_CASINO',
        amountCents: wagerCents,
        type: 'CASINO_WAGER',
        referenceId: roundId,
        description: `Sandbox Casino Wager: ${game.title}`,
      });
      if (outcome.winCents > 0) {
        db.postDoubleEntry({
          userId: user.id,
          debitAccount: 'HOUSE_GGR_CASINO',
          creditAccount: `CUST_AVAILABLE:${user.id}`,
          amountCents: outcome.winCents,
          type: 'CASINO_WIN',
          referenceId: roundId,
          description: `Sandbox Casino Return: ${game.title}`,
        });
      }

      const round = {
        id: roundId,
        sessionId: session.id,
        userId: user.id,
        gameId: game.id,
        gameTitle: game.title,
        wagerCents,
        winCents: outcome.winCents,
        summary: outcome.summary,
        createdAt: new Date().toISOString(),
      };
      db.casinoRounds.unshift(round);
      user.loyaltyPoints += Math.max(2, Math.floor(wagerCents / 200));
      return {ok: true, round, wallet};
    });

    if ('error' in result) {
      res.status(result.status || 400).json({error: result.error});
      return;
    }
    res.json(result);
  });

  // --- Support & FAQs ---
  router.get('/support/faqs', (_req, res) => {
    res.json({
      faqs: [
        {
          category: 'Sandbox & Licensing',
          question: 'Is BETAMERICA operating with real money here?',
          answer: 'No. This environment operates strictly in Sandbox Demonstration mode with simulated payment, identity, sports data, and casino provider adapters until licensed state credentials are configured.',
        },
        {
          category: 'Sportsbook',
          question: 'How are American odds payouts calculated?',
          answer: 'Positive odds (+150) pay Stake x (Odds / 100) in profit. Negative odds (-110) pay Stake x (100 / |Odds|) in profit. For example, $50 at -110 returns $45.45 profit plus $50.00 stake.',
        },
        {
          category: 'Wallet & Payments',
          question: 'How does the double-entry ledger protect my balance?',
          answer: 'Every deposit, bet reservation, settlement, and withdrawal creates matched debit and credit entries under transactional locking so funds are never duplicated or lost.',
        },
        {
          category: 'Responsible Gambling',
          question: 'How do deposit, loss, and wagering limits work?',
          answer: 'Limits set in your Account Responsible Gaming panel are enforced on the server before any deposit, sports wager, or casino round is accepted.',
        },
      ],
    });
  });

  router.get('/support/tickets', authenticate, (req: AuthedRequest, res) => {
    const tickets = db.supportTickets.filter((t) => t.userId === req.auth!.sub);
    res.json({tickets});
  });

  router.post('/support/tickets', authenticate, (req: AuthedRequest, res) => {
    const user = db.users.get(req.auth!.sub);
    if (!user) {
      res.status(404).json({error: 'User not found.'});
      return;
    }
    const body = req.body as Record<string, unknown>;
    const subject = typeof body['subject'] === 'string' ? body['subject'].trim() : '';
    const message = typeof body['message'] === 'string' ? body['message'].trim() : '';
    const category = (body['category'] as 'ACCOUNT' | 'PAYMENTS' | 'BET_SETTLEMENT' | 'KYC' | 'RESPONSIBLE_GAMBLING' | 'OTHER') || 'OTHER';
    if (subject.length < 3 || message.length < 5) {
      res.status(400).json({error: 'Subject and message are required.'});
      return;
    }
    const now = new Date().toISOString();
    const ticket = {
      id: `tkt_${randomInt(10000, 99999)}`,
      userId: user.id,
      userEmail: user.email,
      category,
      subject,
      status: 'OPEN' as const,
      messages: [
        {id: `msg_${randomUUID().slice(0, 6)}`, sender: 'CUSTOMER' as const, body: message, createdAt: now},
      ],
      createdAt: now,
      updatedAt: now,
    };
    db.supportTickets.unshift(ticket);
    res.status(201).json({ticket});
  });

  // --- Administration, Trading, Risk, Compliance & Reconciliation ---
  router.get('/admin/overview', requireAdmin, (_req, res) => {
    const allBets = Array.from(db.bets.values());
    const openBets = allBets.filter((b) => b.status === 'OPEN');
    const settledBets = allBets.filter((b) => b.status !== 'OPEN');
    const depositsCents = db.paymentTransactions
      .filter((p) => p.kind === 'DEPOSIT' && p.status === 'COMPLETED')
      .reduce((a, b) => a + b.amountCents, 0);
    const withdrawalsCents = db.paymentTransactions
      .filter((p) => p.kind === 'WITHDRAWAL' && p.status === 'COMPLETED')
      .reduce((a, b) => a + b.amountCents, 0);
    const walletLiabilitiesCents = Array.from(db.wallets.values()).reduce(
      (a, w) => a + w.availableCents + w.reservedCents,
      0,
    );
    const sportsTurnover = settledBets.reduce((a, b) => a + b.stakeCents, 0);
    const sportsPayout = settledBets.reduce((a, b) => a + b.settledPayoutCents, 0);
    const casinoTurnover = db.casinoRounds.reduce((a, r) => a + r.wagerCents, 0);
    const casinoPayout = db.casinoRounds.reduce((a, r) => a + r.winCents, 0);
    const sportsGgrCents = sportsTurnover - sportsPayout;
    const casinoGgrCents = casinoTurnover - casinoPayout;

    res.json({
      kpis: {
        registeredCustomers: db.users.size,
        activeCustomers: Array.from(db.users.values()).filter((u) => u.accountStatus === 'ACTIVE').length,
        activeEvents: Array.from(db.events.values()).filter((e) => e.status === 'LIVE' || e.status === 'UPCOMING').length,
        openBetsCount: openBets.length,
        settledBetsCount: settledBets.length,
        depositsCents,
        withdrawalsCents,
        walletLiabilitiesCents,
        sportsbookRevenueCents: sportsGgrCents,
        casinoRevenueCents: casinoGgrCents,
        grossGamingRevenueCents: sportsGgrCents + casinoGgrCents,
        promoLiabilitiesCents: Array.from(db.wallets.values()).reduce((a, w) => a + w.bonusCents, 0),
        openComplianceTasks: Array.from(db.users.values()).filter((u) => u.kycStatus !== 'VERIFIED').length,
      },
      feedHealth: db.providerFeedHealth,
      events: Array.from(db.events.values()),
    });
  });

  router.post('/admin/trading/feed-toggle', requireAdmin, (req: AuthedRequest, res) => {
    const body = req.body as Record<string, unknown>;
    const connected = Boolean(body['connected']);
    liveFeed.setFeedConnected(connected);
    db.recordAudit(
      req.auth!.sub,
      req.auth!.role,
      connected ? 'FEED_RESTORED' : 'FEED_DISCONNECTED',
      'PROVIDER',
      db.providerFeedHealth.providerId,
      `Live feed status set to ${db.providerFeedHealth.status}`,
    );
    res.json({feedHealth: db.providerFeedHealth, events: Array.from(db.events.values())});
  });

  router.post('/admin/trading/events/:id/suspend', requireAdmin, (req: AuthedRequest, res) => {
    const ev = db.events.get(paramStr(req.params['id']));
    if (!ev) {
      res.status(404).json({error: 'Event not found.'});
      return;
    }
    const body = req.body as Record<string, unknown>;
    const suspend = Boolean(body['suspend']);
    ev.status = suspend ? 'SUSPENDED' : 'LIVE';
    for (const m of ev.markets) {
      if (m.status !== 'SETTLED') {
        m.status = suspend ? 'SUSPENDED' : 'OPEN';
        for (const s of m.selections) {
          if (s.status === 'OPEN' || s.status === 'SUSPENDED') {
            s.status = suspend ? 'SUSPENDED' : 'OPEN';
          }
        }
      }
    }
    liveFeed.broadcast('EVENT_UPDATE');
    db.recordAudit(req.auth!.sub, req.auth!.role, suspend ? 'EVENT_SUSPENDED' : 'EVENT_REOPENED', 'EVENT', ev.id, ev.homeTeam);
    res.json({event: ev});
  });

  router.post('/admin/trading/markets/:id/suspend', requireAdmin, (req: AuthedRequest, res) => {
    const marketId = paramStr(req.params['id']);
    const body = req.body as Record<string, unknown>;
    const suspend = Boolean(body['suspend']);
    for (const ev of db.events.values()) {
      const m = ev.markets.find((mk) => mk.id === marketId);
      if (m) {
        m.status = suspend ? 'SUSPENDED' : 'OPEN';
        for (const s of m.selections) {
          if (s.status === 'OPEN' || s.status === 'SUSPENDED') {
            s.status = suspend ? 'SUSPENDED' : 'OPEN';
          }
        }
        liveFeed.broadcast('EVENT_UPDATE');
        db.recordAudit(req.auth!.sub, req.auth!.role, suspend ? 'MARKET_SUSPENDED' : 'MARKET_REOPENED', 'MARKET', m.id, m.name);
        res.json({market: m});
        return;
      }
    }
    res.status(404).json({error: 'Market not found.'});
  });

  router.post('/admin/trading/selections/:id/odds', requireAdmin, (req: AuthedRequest, res) => {
    const found = resolveSelectionById(paramStr(req.params['id']));
    if (!found) {
      res.status(404).json({error: 'Selection not found.'});
      return;
    }
    const body = req.body as Record<string, unknown>;
    const americanOdds = Number(body['americanOdds']);
    if (!Number.isInteger(americanOdds) || americanOdds === 0 || (americanOdds > -100 && americanOdds < 100)) {
      res.status(400).json({error: 'Enter valid American odds (e.g. -110 or +150).'});
      return;
    }
    found.selection.americanOdds = americanOdds;
    found.selection.decimalOdds = americanToDecimal(americanOdds);
    found.selection.fractionalOdds = decimalToFractional(found.selection.decimalOdds);
    found.selection.updatedAt = new Date().toISOString();
    liveFeed.broadcast('EVENT_UPDATE');
    db.recordAudit(req.auth!.sub, req.auth!.role, 'ODDS_UPDATED', 'SELECTION', found.selection.id, `New odds ${americanOdds}`);
    res.json({selection: found.selection});
  });

  router.post('/admin/trading/events/:id/settle', requireAdmin, async (req: AuthedRequest, res) => {
    const ev = db.events.get(paramStr(req.params['id']));
    if (!ev) {
      res.status(404).json({error: 'Event not found.'});
      return;
    }
    const body = req.body as Record<string, unknown>;
    const winner = (body['winner'] as 'HOME' | 'AWAY' | 'VOID') || 'HOME';

    // Mark event and main moneyline/1X2 selections settled
    ev.status = 'SETTLED';
    for (const m of ev.markets) {
      m.status = 'SETTLED';
      m.selections.forEach((s, idx) => {
        if (winner === 'VOID') {
          s.status = 'SETTLED_VOID';
        } else if (m.name === 'Money Line' || m.name === 'Match Winner' || m.name === 'Fight Winner' || m.name === '1X2') {
          const isWin = (winner === 'HOME' && idx === 0) || (winner === 'AWAY' && idx === m.selections.length - 1);
          s.status = isWin ? 'SETTLED_WIN' : 'SETTLED_LOSS';
        } else {
          s.status = winner === 'HOME' && idx === 0 ? 'SETTLED_WIN' : 'SETTLED_LOSS';
        }
      });
    }

    let settledCount = 0;
    for (const bet of db.bets.values()) {
      if (bet.status !== 'OPEN') {
        continue;
      }
      let touched = false;
      for (const bs of bet.selections) {
        if (bs.eventId === ev.id && bs.outcome === 'PENDING') {
          const found = resolveSelectionById(bs.selectionId);
          if (found) {
            bs.outcome =
              found.selection.status === 'SETTLED_WIN'
                ? 'WON'
                : found.selection.status === 'SETTLED_VOID'
                  ? 'VOID'
                  : 'LOST';
            touched = true;
          }
        }
      }
      if (!touched) {
        continue;
      }

      const allResolved = bet.selections.every((s) => s.outcome !== 'PENDING');
      const hasLoss = bet.selections.some((s) => s.outcome === 'LOST');

      if (bet.betType === 'SINGLE' || (bet.betType === 'PARLAY' && (hasLoss || allResolved))) {
        await db.withLock(`wallet:${bet.userId}`, () => {
          const wallet = db.wallets.get(bet.userId)!;
          wallet.reservedCents = Math.max(0, wallet.reservedCents - bet.stakeCents);
          const allVoid = bet.selections.every((s) => s.outcome === 'VOID');
          if (allVoid) {
            bet.status = 'VOID';
            bet.settledPayoutCents = bet.stakeCents;
            wallet.availableCents += bet.stakeCents;
            db.postDoubleEntry({
              userId: bet.userId,
              debitAccount: `CUST_RESERVED:${bet.userId}`,
              creditAccount: `CUST_AVAILABLE:${bet.userId}`,
              amountCents: bet.stakeCents,
              type: 'BET_REFUND',
              referenceId: bet.id,
              description: `Void Refund for ${bet.id}`,
            });
          } else if (hasLoss) {
            bet.status = 'LOST';
            bet.settledPayoutCents = 0;
            db.postDoubleEntry({
              userId: bet.userId,
              debitAccount: `CUST_RESERVED:${bet.userId}`,
              creditAccount: 'HOUSE_GGR_SPORTS',
              amountCents: bet.stakeCents,
              type: 'BET_SETTLE_LOSS',
              referenceId: bet.id,
              description: `Settled Loss for ${bet.id}`,
            });
          } else {
            const activeOdds = bet.selections
              .filter((s) => s.outcome === 'WON')
              .map((s) => s.acceptedAmericanOdds);
            const payout = calculateParlayPayout(bet.stakeCents, activeOdds).totalReturnCents;
            bet.status = 'WON';
            bet.settledPayoutCents = payout;
            wallet.availableCents += payout;
            db.postDoubleEntry({
              userId: bet.userId,
              debitAccount: `CUST_RESERVED:${bet.userId}`,
              creditAccount: `CUST_AVAILABLE:${bet.userId}`,
              amountCents: bet.stakeCents,
              type: 'BET_SETTLE_WIN',
              referenceId: bet.id,
              description: `Stake Return for Winning Bet ${bet.id}`,
            });
            const profit = payout - bet.stakeCents;
            if (profit > 0) {
              db.postDoubleEntry({
                userId: bet.userId,
                debitAccount: 'HOUSE_GGR_SPORTS',
                creditAccount: `CUST_AVAILABLE:${bet.userId}`,
                amountCents: profit,
                type: 'BET_SETTLE_WIN',
                referenceId: bet.id,
                description: `Winnings Payout for Bet ${bet.id}`,
              });
            }
          }
          bet.settledAt = new Date().toISOString();
          wallet.updatedAt = new Date().toISOString();
          settledCount++;
        });
      } else if (bet.betType === 'SYSTEM' && allResolved) {
        await db.withLock(`wallet:${bet.userId}`, () => {
          const wallet = db.wallets.get(bet.userId)!;
          wallet.reservedCents = Math.max(0, wallet.reservedCents - bet.stakeCents);
          const combos = generateCombinations(bet.selections, bet.systemSize || 2);
          const stakePerCombo = Math.floor(bet.stakeCents / Math.max(1, combos.length));
          let totalPayout = 0;
          for (const combo of combos) {
            if (combo.every((s) => s.outcome === 'WON' || s.outcome === 'VOID')) {
              const wonOdds = combo.filter((s) => s.outcome === 'WON').map((s) => s.acceptedAmericanOdds);
              totalPayout += wonOdds.length > 0 ? calculateParlayPayout(stakePerCombo, wonOdds).totalReturnCents : stakePerCombo;
            }
          }
          bet.settledPayoutCents = totalPayout;
          bet.status = totalPayout > 0 ? 'WON' : 'LOST';
          if (totalPayout > 0) {
            wallet.availableCents += totalPayout;
            db.postDoubleEntry({
              userId: bet.userId,
              debitAccount: `CUST_RESERVED:${bet.userId}`,
              creditAccount: `CUST_AVAILABLE:${bet.userId}`,
              amountCents: Math.min(bet.stakeCents, totalPayout),
              type: 'BET_SETTLE_WIN',
              referenceId: bet.id,
              description: `System Bet Settlement ${bet.id}`,
            });
            if (totalPayout > bet.stakeCents) {
              db.postDoubleEntry({
                userId: bet.userId,
                debitAccount: 'HOUSE_GGR_SPORTS',
                creditAccount: `CUST_AVAILABLE:${bet.userId}`,
                amountCents: totalPayout - bet.stakeCents,
                type: 'BET_SETTLE_WIN',
                referenceId: bet.id,
                description: `System Bet Profit ${bet.id}`,
              });
            }
          } else {
            db.postDoubleEntry({
              userId: bet.userId,
              debitAccount: `CUST_RESERVED:${bet.userId}`,
              creditAccount: 'HOUSE_GGR_SPORTS',
              amountCents: bet.stakeCents,
              type: 'BET_SETTLE_LOSS',
              referenceId: bet.id,
              description: `System Bet Loss ${bet.id}`,
            });
          }
          bet.settledAt = new Date().toISOString();
          wallet.updatedAt = new Date().toISOString();
          settledCount++;
        });
      }
    }

    liveFeed.broadcast('EVENT_UPDATE');
    db.recordAudit(req.auth!.sub, req.auth!.role, 'EVENT_SETTLED', 'EVENT', ev.id, `Winner: ${winner}, Bets settled: ${settledCount}`);
    res.json({event: ev, settledBetsCount: settledCount});
  });

  router.get('/admin/risk', requireAdmin, (_req, res) => {
    const openBets = Array.from(db.bets.values()).filter((b) => b.status === 'OPEN');
    const totalExposureCents = openBets.reduce((sum, b) => sum + b.potentialProfitCents, 0);

    const eventExposureMap = new Map<string, {eventId: string; eventTitle: string; exposureCents: number; betCount: number}>();
    for (const bet of openBets) {
      for (const s of bet.selections) {
        const cur = eventExposureMap.get(s.eventId) || {
          eventId: s.eventId,
          eventTitle: s.eventTitle,
          exposureCents: 0,
          betCount: 0,
        };
        cur.exposureCents += bet.potentialProfitCents;
        cur.betCount++;
        eventExposureMap.set(s.eventId, cur);
      }
    }

    const highStakeAlerts = openBets
      .filter((b) => b.stakeCents >= 50000)
      .map((b) => ({
        betId: b.id,
        userId: b.userId,
        stakeCents: b.stakeCents,
        potentialPayoutCents: b.potentialPayoutCents,
        createdAt: b.createdAt,
      }));

    res.json({
      totalExposureCents,
      openBetsCount: openBets.length,
      eventExposures: Array.from(eventExposureMap.values()).sort((a, b) => b.exposureCents - a.exposureCents),
      highStakeAlerts,
    });
  });

  router.get('/admin/customers', requireAdmin, (_req, res) => {
    const customers = Array.from(db.users.values()).map((u) => ({
      ...sanitizeUser(u),
      wallet: db.wallets.get(u.id),
      betCount: Array.from(db.bets.values()).filter((b) => b.userId === u.id).length,
    }));
    res.json({customers});
  });

  router.post('/admin/customers/:id/kyc', requireAdmin, (req: AuthedRequest, res) => {
    const user = db.users.get(paramStr(req.params['id']));
    if (!user) {
      res.status(404).json({error: 'Customer not found.'});
      return;
    }
    const body = req.body as Record<string, unknown>;
    const status = body['kycStatus'] as StoredUser['kycStatus'];
    if (!['UNVERIFIED', 'PENDING', 'VERIFIED', 'RESTRICTED'].includes(status)) {
      res.status(400).json({error: 'Invalid KYC status.'});
      return;
    }
    user.kycStatus = status;
    db.recordAudit(req.auth!.sub, req.auth!.role, 'ADMIN_KYC_UPDATE', 'USER', user.id, `KYC -> ${status}`);
    res.json({customer: sanitizeUser(user)});
  });

  router.get('/admin/casino', requireAdmin, (_req, res) => {
    res.json({
      games: db.casinoGames,
      recentRounds: db.casinoRounds.slice(0, 30),
    });
  });

  router.post('/admin/casino/games/:id/toggle', requireAdmin, (req: AuthedRequest, res) => {
    const game = db.casinoGames.find((g) => g.id === req.params['id']);
    if (!game) {
      res.status(404).json({error: 'Game not found.'});
      return;
    }
    game.enabled = !game.enabled;
    db.recordAudit(req.auth!.sub, req.auth!.role, 'CASINO_GAME_TOGGLED', 'CASINO_GAME', game.id, `enabled=${game.enabled}`);
    res.json({game});
  });

  router.get('/admin/promotions', requireAdmin, (_req, res) => {
    res.json({promotions: db.promotions, heroSlides: db.heroSlides});
  });

  router.post('/admin/promotions/:id/toggle', requireAdmin, (req: AuthedRequest, res) => {
    const promo = db.promotions.find((p) => p.id === req.params['id']);
    if (!promo) {
      res.status(404).json({error: 'Promotion not found.'});
      return;
    }
    promo.active = !promo.active;
    db.recordAudit(req.auth!.sub, req.auth!.role, 'PROMO_TOGGLED', 'PROMOTION', promo.id, `active=${promo.active}`);
    res.json({promotion: promo});
  });

  router.post('/admin/promotions', requireAdmin, (req: AuthedRequest, res) => {
    const body = req.body as Record<string, unknown>;
    const title = typeof body['title'] === 'string' ? body['title'].trim() : '';
    const subtitle = typeof body['subtitle'] === 'string' ? body['subtitle'].trim() : '';
    const code = typeof body['code'] === 'string' ? body['code'].trim().toUpperCase() : '';
    if (!title || !code) {
      res.status(400).json({error: 'Title and promo code are required.'});
      return;
    }
    const promo = {
      id: `promo_${randomUUID().slice(0, 8)}`,
      title,
      subtitle: subtitle || 'Admin configured promotional offer',
      type: 'DEPOSIT' as const,
      code,
      maxBonusCents: Number(body['maxBonusCents']) || 10000,
      minQualifyingCents: 1000,
      eligibleStates: ['NJ', 'PA', 'MI'],
      terms: 'Configured by BETAMERICA Administration. 21+ Sandbox Terms apply.',
      active: true,
      startDate: new Date().toISOString(),
      endDate: new Date(Date.now() + 90 * 86400_000).toISOString(),
      redemptionCount: 0,
    };
    db.promotions.unshift(promo);
    db.recordAudit(req.auth!.sub, req.auth!.role, 'PROMO_CREATED', 'PROMOTION', promo.id, code);
    res.status(201).json({promotion: promo});
  });

  router.get('/admin/tickets', requireAdmin, (_req, res) => {
    res.json({tickets: db.supportTickets});
  });

  router.post('/admin/tickets/:id/reply', requireAdmin, (req: AuthedRequest, res) => {
    const ticket = db.supportTickets.find((t) => t.id === req.params['id']);
    if (!ticket) {
      res.status(404).json({error: 'Ticket not found.'});
      return;
    }
    const body = req.body as Record<string, unknown>;
    const reply = typeof body['message'] === 'string' ? body['message'].trim() : '';
    const status = (body['status'] as 'OPEN' | 'IN_PROGRESS' | 'RESOLVED') || 'RESOLVED';
    if (reply) {
      ticket.messages.push({
        id: `msg_${randomUUID().slice(0, 6)}`,
        sender: 'SUPPORT',
        body: reply,
        createdAt: new Date().toISOString(),
      });
    }
    ticket.status = status;
    ticket.updatedAt = new Date().toISOString();
    db.recordAudit(req.auth!.sub, req.auth!.role, 'TICKET_UPDATED', 'SUPPORT_TICKET', ticket.id, `Status: ${status}`);
    res.json({ticket});
  });

  router.get('/admin/audit-logs', requireAdmin, (_req, res) => {
    res.json({auditLogs: db.auditLogs.slice(0, 100)});
  });

  router.get('/admin/ledger-reconcile', requireAdmin, (_req, res) => {
    const totalDebitsCents = db.ledgerEntries
      .filter((e) => e.direction === 'DEBIT' && e.status === 'POSTED')
      .reduce((acc, e) => acc + e.amountCents, 0);
    const totalCreditsCents = db.ledgerEntries
      .filter((e) => e.direction === 'CREDIT' && e.status === 'POSTED')
      .reduce((acc, e) => acc + e.amountCents, 0);
    res.json({
      balanced: totalDebitsCents === totalCreditsCents,
      totalDebitsCents,
      totalCreditsCents,
      discrepancyCents: totalDebitsCents - totalCreditsCents,
      entryCount: db.ledgerEntries.length,
    });
  });

  return router;
}
