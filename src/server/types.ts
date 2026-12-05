export type OddsFormat = 'AMERICAN' | 'DECIMAL' | 'FRACTIONAL';

export type UserRole = 'CUSTOMER' | 'TRADER' | 'COMPLIANCE' | 'ADMIN';

export type KycStatus = 'UNVERIFIED' | 'PENDING' | 'VERIFIED' | 'RESTRICTED';

export type AccountStatus = 'ACTIVE' | 'TIMEOUT' | 'SELF_EXCLUDED' | 'CLOSED';

export interface ResponsibleGamblingLimits {
  dailyDepositLimitCents: number | null;
  weeklyLossLimitCents: number | null;
  dailyWagerLimitCents: number | null;
  sessionTimeLimitMinutes: number | null;
  realityCheckMinutes: number | null;
  timeoutUntil: string | null;
  selfExcludedUntil: string | null;
  marketingOptOut: boolean;
}

export interface NotificationPreferences {
  betSettlements: boolean;
  oddsMovement: boolean;
  promotions: boolean;
  securityAlerts: boolean;
}

export interface UserProfile {
  id: string;
  email: string;
  fullName: string;
  dateOfBirth: string;
  stateCode: string;
  address: string;
  role: UserRole;
  kycStatus: KycStatus;
  accountStatus: AccountStatus;
  mfaEnabled: boolean;
  vipTier: 'BRONZE' | 'SILVER' | 'GOLD' | 'PLATINUM';
  loyaltyPoints: number;
  limits: ResponsibleGamblingLimits;
  notifications: NotificationPreferences;
  createdAt: string;
  lastLoginAt: string;
}

export interface StoredUser extends UserProfile {
  passwordHash: string;
  passwordSalt: string;
}

export interface PaymentMethodRecord {
  id: string;
  userId: string;
  type: 'ACH' | 'DEBIT_CARD' | 'PAYPAL_SANDBOX';
  label: string;
  last4: string;
  token: string;
  createdAt: string;
}

export interface WalletRecord {
  userId: string;
  currency: 'USD';
  availableCents: number;
  reservedCents: number;
  bonusCents: number;
  updatedAt: string;
}

export interface LedgerEntryRecord {
  id: string;
  transactionId: string;
  userId: string;
  account: string;
  direction: 'DEBIT' | 'CREDIT';
  amountCents: number;
  currency: 'USD';
  type:
    | 'DEPOSIT'
    | 'WITHDRAWAL'
    | 'BET_RESERVE'
    | 'BET_SETTLE_WIN'
    | 'BET_SETTLE_LOSS'
    | 'BET_REFUND'
    | 'CASINO_WAGER'
    | 'CASINO_WIN'
    | 'PROMO_CREDIT';
  referenceId: string;
  description: string;
  status: 'POSTED' | 'REVERSED';
  createdAt: string;
}

export interface PaymentTransactionRecord {
  id: string;
  userId: string;
  kind: 'DEPOSIT' | 'WITHDRAWAL';
  amountCents: number;
  methodLabel: string;
  providerRef: string;
  status: 'COMPLETED' | 'PENDING' | 'FAILED';
  createdAt: string;
}

export interface SportRecord {
  id: string;
  slug: string;
  name: string;
  icon: string;
  sortOrder: number;
}

export interface CompetitionRecord {
  id: string;
  sportSlug: string;
  name: string;
  shortName: string;
  region: string;
  allowedStates: string[];
}

export interface SelectionRecord {
  id: string;
  marketId: string;
  eventId: string;
  name: string;
  shortName: string;
  handicap?: string;
  americanOdds: number;
  decimalOdds: number;
  fractionalOdds: string;
  status: 'OPEN' | 'SUSPENDED' | 'SETTLED_WIN' | 'SETTLED_LOSS' | 'SETTLED_VOID';
  exposureCents: number;
  updatedAt: string;
}

export interface MarketRecord {
  id: string;
  eventId: string;
  name: string;
  category: 'MAIN' | 'HALVES_QUARTERS' | 'PLAYER_PROPS' | 'TOTALS';
  status: 'OPEN' | 'SUSPENDED' | 'SETTLED';
  providerMarketId: string;
  selections: SelectionRecord[];
}

export interface EventRecord {
  id: string;
  sportSlug: string;
  sportName: string;
  competitionId: string;
  competitionName: string;
  homeTeam: string;
  awayTeam: string;
  homeAbbr: string;
  awayAbbr: string;
  status: 'LIVE' | 'UPCOMING' | 'SUSPENDED' | 'SETTLED';
  scoreHome: number;
  scoreAway: number;
  scoreDetail?: string;
  clock: string;
  startTime: string;
  venue: string;
  providerId: string;
  providerEventId: string;
  feedTimestamp: string;
  featured: boolean;
  stats: {label: string; home: string; away: string}[];
  markets: MarketRecord[];
}

export interface BetSelectionItem {
  eventId: string;
  eventTitle: string;
  marketId: string;
  marketName: string;
  selectionId: string;
  selectionName: string;
  acceptedAmericanOdds: number;
  acceptedDecimalOdds: number;
  outcome: 'PENDING' | 'WON' | 'LOST' | 'VOID' | 'PUSH';
}

export interface BetRecord {
  id: string;
  userId: string;
  betType: 'SINGLE' | 'PARLAY' | 'SYSTEM';
  systemSize?: number;
  stakeCents: number;
  potentialProfitCents: number;
  potentialPayoutCents: number;
  settledPayoutCents: number;
  combinedDecimalOdds: number;
  combinedAmericanOdds: number;
  status: 'OPEN' | 'WON' | 'LOST' | 'VOID' | 'PUSH' | 'CASHED_OUT';
  stateCode: string;
  oddsPolicy: 'NONE' | 'HIGHER' | 'ANY';
  idempotencyKey: string;
  selections: BetSelectionItem[];
  createdAt: string;
  settledAt: string | null;
}

export interface CasinoGameRecord {
  id: string;
  slug: string;
  title: string;
  provider: string;
  category:
    | 'BLACKJACK'
    | 'ROULETTE'
    | 'SLOTS'
    | 'BACCARAT'
    | 'VIDEO_POKER'
    | 'LIVE_CASINO'
    | 'POKER';
  featured: boolean;
  popular: boolean;
  newRelease: boolean;
  rtpPercent: number;
  minBetCents: number;
  maxBetCents: number;
  enabled: boolean;
  restrictedStates: string[];
  description: string;
  tableInfo?: string;
}

export interface CasinoRoundRecord {
  id: string;
  sessionId: string;
  userId: string;
  gameId: string;
  gameTitle: string;
  wagerCents: number;
  winCents: number;
  summary: string;
  createdAt: string;
}

export interface CasinoSessionRecord {
  id: string;
  userId: string;
  gameId: string;
  gameTitle: string;
  mode: 'SANDBOX_DEMO';
  status: 'ACTIVE' | 'CLOSED';
  createdAt: string;
  closedAt: string | null;
}

export interface PromotionRecord {
  id: string;
  title: string;
  subtitle: string;
  type: 'WELCOME' | 'DEPOSIT' | 'FREE_BET' | 'ODDS_BOOST' | 'PARLAY' | 'CASHBACK' | 'VIP';
  code: string;
  maxBonusCents: number;
  minQualifyingCents: number;
  eligibleStates: string[];
  terms: string;
  active: boolean;
  startDate: string;
  endDate: string;
  redemptionCount: number;
}

export interface HeroSlideRecord {
  id: string;
  sportSlug: string;
  headlineTop: string;
  headlineAccent: string;
  subline: string;
  ctaLabel: string;
  ctaRoute: string;
  theme: 'FOOTBALL' | 'BASKETBALL' | 'BASEBALL' | 'SOCCER' | 'CASINO';
}

export interface SupportTicketRecord {
  id: string;
  userId: string;
  userEmail: string;
  category: 'ACCOUNT' | 'PAYMENTS' | 'BET_SETTLEMENT' | 'KYC' | 'RESPONSIBLE_GAMBLING' | 'OTHER';
  subject: string;
  status: 'OPEN' | 'IN_PROGRESS' | 'RESOLVED';
  messages: {
    id: string;
    sender: 'CUSTOMER' | 'SUPPORT';
    body: string;
    createdAt: string;
  }[];
  createdAt: string;
  updatedAt: string;
}

export interface AuditLogRecord {
  id: string;
  actorId: string;
  actorRole: string;
  action: string;
  entityType: string;
  entityId: string;
  details: string;
  createdAt: string;
}

export interface JurisdictionRule {
  stateCode: string;
  stateName: string;
  sportsbookEnabled: boolean;
  casinoEnabled: boolean;
  pokerEnabled: boolean;
  minAge: number;
  notes: string;
}

export interface ProviderFeedHealth {
  providerId: string;
  providerName: string;
  status: 'CONNECTED' | 'DEGRADED' | 'DISCONNECTED';
  lastHeartbeatAt: string;
  staleThresholdSeconds: number;
  simulatedFeedNote: string;
}
