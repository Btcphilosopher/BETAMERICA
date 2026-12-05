import {randomUUID} from 'node:crypto';
import {americanToDecimal, decimalToFractional} from './odds-math';
import {
  AuditLogRecord,
  BetRecord,
  CasinoGameRecord,
  CasinoRoundRecord,
  CasinoSessionRecord,
  CompetitionRecord,
  EventRecord,
  HeroSlideRecord,
  JurisdictionRule,
  LedgerEntryRecord,
  PaymentMethodRecord,
  PaymentTransactionRecord,
  PromotionRecord,
  ProviderFeedHealth,
  SportRecord,
  StoredUser,
  SupportTicketRecord,
  WalletRecord,
} from './types';

function makeSel(
  eventId: string,
  marketId: string,
  id: string,
  name: string,
  shortName: string,
  americanOdds: number,
  handicap?: string,
) {
  const dec = americanToDecimal(americanOdds);
  return {
    id,
    marketId,
    eventId,
    name,
    shortName,
    handicap,
    americanOdds,
    decimalOdds: dec,
    fractionalOdds: decimalToFractional(dec),
    status: 'OPEN' as const,
    exposureCents: 0,
    updatedAt: new Date().toISOString(),
  };
}

export interface AdminCredentialState {
  claimed: boolean;
  email: string | null;
  passwordHash: string | null;
  passwordSalt: string | null;
}

export class BetAmericaStore {
  users = new Map<string, StoredUser>();
  usersByEmail = new Map<string, string>();
  wallets = new Map<string, WalletRecord>();
  paymentMethods = new Map<string, PaymentMethodRecord[]>();
  paymentTransactions: PaymentTransactionRecord[] = [];
  ledgerEntries: LedgerEntryRecord[] = [];
  bets = new Map<string, BetRecord>();
  processedIdempotencyKeys = new Set<string>();
  revokedTokens = new Set<string>();

  sports: SportRecord[] = [];
  competitions: CompetitionRecord[] = [];
  events = new Map<string, EventRecord>();
  casinoGames: CasinoGameRecord[] = [];
  casinoSessions = new Map<string, CasinoSessionRecord>();
  casinoRounds: CasinoRoundRecord[] = [];
  promotions: PromotionRecord[] = [];
  heroSlides: HeroSlideRecord[] = [];
  supportTickets: SupportTicketRecord[] = [];
  auditLogs: AuditLogRecord[] = [];
  jurisdictions: JurisdictionRule[] = [];

  adminCredential: AdminCredentialState = {
    claimed: false,
    email: null,
    passwordHash: null,
    passwordSalt: null,
  };

  providerFeedHealth: ProviderFeedHealth = {
    providerId: 'SANDBOX_US_FEED_01',
    providerName: 'BETAMERICA Sandbox Sports Data Adapter',
    status: 'CONNECTED',
    lastHeartbeatAt: new Date().toISOString(),
    staleThresholdSeconds: 45,
    simulatedFeedNote: 'Demonstration feed active. Connect licensed US sports data credentials before production wagering.',
  };

  private locks = new Map<string, Promise<void>>();

  constructor() {
    this.seed();
  }

  /**
   * Serializes concurrent mutations per key (e.g. userId) to guarantee
   * atomic wallet/betting operations without race conditions.
   */
  async withLock<T>(key: string, fn: () => Promise<T> | T): Promise<T> {
    const prev = this.locks.get(key) ?? Promise.resolve();
    let release!: () => void;
    const next = new Promise<void>((resolve) => {
      release = resolve;
    });
    this.locks.set(key, prev.then(() => next));
    await prev;
    try {
      return await fn();
    } finally {
      release();
      if (this.locks.get(key) === next) {
        this.locks.delete(key);
      }
    }
  }

  recordAudit(actorId: string, actorRole: string, action: string, entityType: string, entityId: string, details: string) {
    this.auditLogs.unshift({
      id: `aud_${randomUUID().slice(0, 8)}`,
      actorId,
      actorRole,
      action,
      entityType,
      entityId,
      details,
      createdAt: new Date().toISOString(),
    });
    if (this.auditLogs.length > 500) {
      this.auditLogs.length = 500;
    }
  }

  postDoubleEntry(params: {
    userId: string;
    debitAccount: string;
    creditAccount: string;
    amountCents: number;
    type: LedgerEntryRecord['type'];
    referenceId: string;
    description: string;
  }): string {
    const transactionId = `ltx_${randomUUID().slice(0, 12)}`;
    const now = new Date().toISOString();
    this.ledgerEntries.unshift(
      {
        id: `le_${randomUUID().slice(0, 10)}`,
        transactionId,
        userId: params.userId,
        account: params.creditAccount,
        direction: 'CREDIT',
        amountCents: params.amountCents,
        currency: 'USD',
        type: params.type,
        referenceId: params.referenceId,
        description: params.description,
        status: 'POSTED',
        createdAt: now,
      },
      {
        id: `le_${randomUUID().slice(0, 10)}`,
        transactionId,
        userId: params.userId,
        account: params.debitAccount,
        direction: 'DEBIT',
        amountCents: params.amountCents,
        currency: 'USD',
        type: params.type,
        referenceId: params.referenceId,
        description: params.description,
        status: 'POSTED',
        createdAt: now,
      },
    );
    return transactionId;
  }

  private seed() {
    this.jurisdictions = [
      {stateCode: 'NJ', stateName: 'New Jersey', sportsbookEnabled: true, casinoEnabled: true, pokerEnabled: true, minAge: 21, notes: 'DGE Sandbox Ruleset Active'},
      {stateCode: 'PA', stateName: 'Pennsylvania', sportsbookEnabled: true, casinoEnabled: true, pokerEnabled: true, minAge: 21, notes: 'PGCB Sandbox Ruleset Active'},
      {stateCode: 'MI', stateName: 'Michigan', sportsbookEnabled: true, casinoEnabled: true, pokerEnabled: true, minAge: 21, notes: 'MGCB Sandbox Ruleset Active'},
      {stateCode: 'NY', stateName: 'New York', sportsbookEnabled: true, casinoEnabled: false, pokerEnabled: false, minAge: 21, notes: 'Sportsbook authorized; Online Casino restricted in NY'},
      {stateCode: 'IL', stateName: 'Illinois', sportsbookEnabled: true, casinoEnabled: false, pokerEnabled: false, minAge: 21, notes: 'Sportsbook authorized; Online Casino restricted in IL'},
      {stateCode: 'CO', stateName: 'Colorado', sportsbookEnabled: true, casinoEnabled: false, pokerEnabled: false, minAge: 21, notes: 'Sportsbook authorized; Online Casino restricted in CO'},
      {stateCode: 'NV', stateName: 'Nevada', sportsbookEnabled: true, casinoEnabled: false, pokerEnabled: true, minAge: 21, notes: 'Sportsbook & Poker Sandbox Ruleset'},
      {stateCode: 'CA', stateName: 'California', sportsbookEnabled: false, casinoEnabled: false, pokerEnabled: false, minAge: 21, notes: 'Real-money online wagering not authorized in CA'},
    ];

    this.sports = [
      {id: 'sp_football', slug: 'football', name: 'Football', icon: 'sports_football', sortOrder: 1},
      {id: 'sp_basketball', slug: 'basketball', name: 'Basketball', icon: 'sports_basketball', sortOrder: 2},
      {id: 'sp_baseball', slug: 'baseball', name: 'Baseball', icon: 'sports_baseball', sortOrder: 3},
      {id: 'sp_tennis', slug: 'tennis', name: 'Tennis', icon: 'sports_tennis', sortOrder: 4},
      {id: 'sp_hockey', slug: 'ice-hockey', name: 'Ice Hockey', icon: 'sports_hockey', sortOrder: 5},
      {id: 'sp_soccer', slug: 'soccer', name: 'Soccer', icon: 'sports_soccer', sortOrder: 6},
      {id: 'sp_mma', slug: 'mma', name: 'MMA & Boxing', icon: 'sports_mma', sortOrder: 7},
      {id: 'sp_golf', slug: 'golf', name: 'Golf', icon: 'sports_golf', sortOrder: 8},
      {id: 'sp_motorsport', slug: 'motorsport', name: 'Motorsport', icon: 'directions_car', sortOrder: 9},
      {id: 'sp_college', slug: 'college-sports', name: 'College Sports', icon: 'school', sortOrder: 10},
    ];

    const allSportsStates = ['NJ', 'PA', 'MI', 'NY', 'IL', 'CO', 'NV'];
    this.competitions = [
      {id: 'comp_nfl', sportSlug: 'football', name: 'National Football League', shortName: 'NFL', region: 'USA', allowedStates: allSportsStates},
      {id: 'comp_nba', sportSlug: 'basketball', name: 'National Basketball Association', shortName: 'NBA', region: 'USA', allowedStates: allSportsStates},
      {id: 'comp_mlb', sportSlug: 'baseball', name: 'Major League Baseball', shortName: 'MLB', region: 'USA', allowedStates: allSportsStates},
      {id: 'comp_nhl', sportSlug: 'ice-hockey', name: 'National Hockey League', shortName: 'NHL', region: 'USA', allowedStates: allSportsStates},
      {id: 'comp_laliga', sportSlug: 'soccer', name: 'LaLiga EA Sports', shortName: 'LaLiga', region: 'Spain', allowedStates: allSportsStates},
      {id: 'comp_mls', sportSlug: 'soccer', name: 'Major League Soccer', shortName: 'MLS', region: 'USA', allowedStates: allSportsStates},
      {id: 'comp_atp', sportSlug: 'tennis', name: 'ATP Masters 1000', shortName: 'ATP', region: 'International', allowedStates: allSportsStates},
      {id: 'comp_ufc', sportSlug: 'mma', name: 'UFC Championship', shortName: 'UFC', region: 'USA', allowedStates: allSportsStates},
      {id: 'comp_pga', sportSlug: 'golf', name: 'PGA Tour', shortName: 'PGA', region: 'USA', allowedStates: allSportsStates},
      {id: 'comp_f1', sportSlug: 'motorsport', name: 'Formula 1 World Championship', shortName: 'F1', region: 'International', allowedStates: allSportsStates},
      {id: 'comp_ncaa', sportSlug: 'college-sports', name: 'NCAA Division I Basketball', shortName: 'NCAAB', region: 'USA', allowedStates: ['NJ', 'PA', 'MI', 'IL', 'CO', 'NV']},
    ];

    const now = new Date().toISOString();

    const seedEvents: EventRecord[] = [
      {
        id: 'evt_chiefs_bills',
        sportSlug: 'football',
        sportName: 'Football',
        competitionId: 'comp_nfl',
        competitionName: 'NFL',
        homeTeam: 'Kansas City Chiefs',
        awayTeam: 'Buffalo Bills',
        homeAbbr: 'KC',
        awayAbbr: 'BUF',
        status: 'LIVE',
        scoreHome: 24,
        scoreAway: 21,
        clock: 'Q3 08:42',
        startTime: now,
        venue: 'GEHA Field at Arrowhead Stadium',
        providerId: 'SANDBOX_US_FEED_01',
        providerEventId: 'PROV_NFL_901',
        feedTimestamp: now,
        featured: true,
        stats: [
          {label: 'Total Yards', home: '312', away: '289'},
          {label: 'Passing Yards', home: '238', away: '214'},
          {label: '3rd Down Conv.', home: '6/10', away: '5/11'},
          {label: 'Time of Possession', home: '21:14', away: '17:04'},
        ],
        markets: [
          {
            id: 'mkt_kc_buf_ml',
            eventId: 'evt_chiefs_bills',
            name: 'Money Line',
            category: 'MAIN',
            status: 'OPEN',
            providerMarketId: 'PM_KC_BUF_ML',
            selections: [
              makeSel('evt_chiefs_bills', 'mkt_kc_buf_ml', 'sel_kc_ml', 'Kansas City Chiefs', 'KC', -110),
              makeSel('evt_chiefs_bills', 'mkt_kc_buf_ml', 'sel_buf_ml', 'Buffalo Bills', 'BUF', +105),
            ],
          },
          {
            id: 'mkt_kc_buf_spr',
            eventId: 'evt_chiefs_bills',
            name: 'Point Spread',
            category: 'MAIN',
            status: 'OPEN',
            providerMarketId: 'PM_KC_BUF_SPR',
            selections: [
              makeSel('evt_chiefs_bills', 'mkt_kc_buf_spr', 'sel_kc_spr', 'Chiefs -1.5', '-1.5', -110, '-1.5'),
              makeSel('evt_chiefs_bills', 'mkt_kc_buf_spr', 'sel_buf_spr', 'Bills +1.5', '+1.5', -110, '+1.5'),
            ],
          },
          {
            id: 'mkt_kc_buf_tot',
            eventId: 'evt_chiefs_bills',
            name: 'Game Total',
            category: 'TOTALS',
            status: 'OPEN',
            providerMarketId: 'PM_KC_BUF_TOT',
            selections: [
              makeSel('evt_chiefs_bills', 'mkt_kc_buf_tot', 'sel_kc_buf_ov', 'Over 49.5', 'O 49.5', -108, 'O 49.5'),
              makeSel('evt_chiefs_bills', 'mkt_kc_buf_tot', 'sel_kc_buf_un', 'Under 49.5', 'U 49.5', -112, 'U 49.5'),
            ],
          },
          {
            id: 'mkt_kc_buf_td',
            eventId: 'evt_chiefs_bills',
            name: 'Anytime Touchdown Scorer',
            category: 'PLAYER_PROPS',
            status: 'OPEN',
            providerMarketId: 'PM_KC_BUF_TD',
            selections: [
              makeSel('evt_chiefs_bills', 'mkt_kc_buf_td', 'sel_kelce_td', 'Travis Kelce', 'Kelce', +115),
              makeSel('evt_chiefs_bills', 'mkt_kc_buf_td', 'sel_allen_td', 'Josh Allen', 'Allen', +105),
              makeSel('evt_chiefs_bills', 'mkt_kc_buf_td', 'sel_cook_td', 'James Cook', 'Cook', +135),
            ],
          },
        ],
      },
      {
        id: 'evt_real_barca',
        sportSlug: 'soccer',
        sportName: 'Soccer',
        competitionId: 'comp_laliga',
        competitionName: 'LaLiga',
        homeTeam: 'Real Madrid',
        awayTeam: 'Barcelona',
        homeAbbr: 'RMA',
        awayAbbr: 'FCB',
        status: 'LIVE',
        scoreHome: 1,
        scoreAway: 0,
        clock: "62'",
        startTime: now,
        venue: 'Estadio Santiago Bernabeu',
        providerId: 'SANDBOX_US_FEED_01',
        providerEventId: 'PROV_SOC_102',
        feedTimestamp: now,
        featured: true,
        stats: [
          {label: 'Possession', home: '48%', away: '52%'},
          {label: 'Shots on Target', home: '5', away: '3'},
          {label: 'Corners', home: '6', away: '4'},
          {label: 'Expected Goals (xG)', home: '1.42', away: '0.88'},
        ],
        markets: [
          {
            id: 'mkt_rma_fcb_1x2',
            eventId: 'evt_real_barca',
            name: '1X2',
            category: 'MAIN',
            status: 'OPEN',
            providerMarketId: 'PM_RMA_FCB_1X2',
            selections: [
              makeSel('evt_real_barca', 'mkt_rma_fcb_1x2', 'sel_rma_1', 'Real Madrid', '1', -208),
              makeSel('evt_real_barca', 'mkt_rma_fcb_1x2', 'sel_rma_x', 'Draw', 'X', +320),
              makeSel('evt_real_barca', 'mkt_rma_fcb_1x2', 'sel_fcb_2', 'Barcelona', '2', +650),
            ],
          },
          {
            id: 'mkt_rma_fcb_btts',
            eventId: 'evt_real_barca',
            name: 'Both Teams to Score',
            category: 'MAIN',
            status: 'OPEN',
            providerMarketId: 'PM_RMA_FCB_BTTS',
            selections: [
              makeSel('evt_real_barca', 'mkt_rma_fcb_btts', 'sel_btts_yes', 'Yes', 'Yes', -125),
              makeSel('evt_real_barca', 'mkt_rma_fcb_btts', 'sel_btts_no', 'No', 'No', +100),
            ],
          },
          {
            id: 'mkt_rma_fcb_tot',
            eventId: 'evt_real_barca',
            name: 'Total Goals (2.5)',
            category: 'TOTALS',
            status: 'OPEN',
            providerMarketId: 'PM_RMA_FCB_TOT',
            selections: [
              makeSel('evt_real_barca', 'mkt_rma_fcb_tot', 'sel_soc_ov25', 'Over 2.5', 'O 2.5', +115, 'O 2.5'),
              makeSel('evt_real_barca', 'mkt_rma_fcb_tot', 'sel_soc_un25', 'Under 2.5', 'U 2.5', -145, 'U 2.5'),
            ],
          },
        ],
      },
      {
        id: 'evt_lakers_warriors',
        sportSlug: 'basketball',
        sportName: 'Basketball',
        competitionId: 'comp_nba',
        competitionName: 'NBA',
        homeTeam: 'Lakers',
        awayTeam: 'Warriors',
        homeAbbr: 'LAL',
        awayAbbr: 'GSW',
        status: 'LIVE',
        scoreHome: 72,
        scoreAway: 68,
        clock: 'Q4 02:15',
        startTime: now,
        venue: 'Crypto.com Arena',
        providerId: 'SANDBOX_US_FEED_01',
        providerEventId: 'PROV_NBA_204',
        feedTimestamp: now,
        featured: true,
        stats: [
          {label: 'Field Goal %', home: '49.1%', away: '46.3%'},
          {label: '3-Point Made', home: '9/24', away: '12/31'},
          {label: 'Rebounds', home: '34', away: '31'},
          {label: 'Turnovers', home: '8', away: '11'},
        ],
        markets: [
          {
            id: 'mkt_lal_gsw_ml',
            eventId: 'evt_lakers_warriors',
            name: 'Money Line',
            category: 'MAIN',
            status: 'OPEN',
            providerMarketId: 'PM_LAL_GSW_ML',
            selections: [
              makeSel('evt_lakers_warriors', 'mkt_lal_gsw_ml', 'sel_lal_ml', 'Los Angeles Lakers', 'LAL', -118),
              makeSel('evt_lakers_warriors', 'mkt_lal_gsw_ml', 'sel_gsw_ml', 'Golden State Warriors', 'GSW', +100),
            ],
          },
          {
            id: 'mkt_lal_gsw_spr',
            eventId: 'evt_lakers_warriors',
            name: 'Point Spread',
            category: 'MAIN',
            status: 'OPEN',
            providerMarketId: 'PM_LAL_GSW_SPR',
            selections: [
              makeSel('evt_lakers_warriors', 'mkt_lal_gsw_spr', 'sel_lal_spr', 'Lakers -2.5', '-2.5', -110, '-2.5'),
              makeSel('evt_lakers_warriors', 'mkt_lal_gsw_spr', 'sel_gsw_spr', 'Warriors +2.5', '+2.5', -110, '+2.5'),
            ],
          },
          {
            id: 'mkt_lal_gsw_pts',
            eventId: 'evt_lakers_warriors',
            name: 'Stephen Curry Total Points',
            category: 'PLAYER_PROPS',
            status: 'OPEN',
            providerMarketId: 'PM_LAL_GSW_PTS',
            selections: [
              makeSel('evt_lakers_warriors', 'mkt_lal_gsw_pts', 'sel_curry_ov', 'Over 28.5 Pts', 'O 28.5', -115, 'O 28.5'),
              makeSel('evt_lakers_warriors', 'mkt_lal_gsw_pts', 'sel_curry_un', 'Under 28.5 Pts', 'U 28.5', -105, 'U 28.5'),
            ],
          },
        ],
      },
      {
        id: 'evt_alcaraz_sinner',
        sportSlug: 'tennis',
        sportName: 'Tennis',
        competitionId: 'comp_atp',
        competitionName: 'ATP Masters',
        homeTeam: 'Alcaraz',
        awayTeam: 'Sinner',
        homeAbbr: 'ALC',
        awayAbbr: 'SIN',
        status: 'LIVE',
        scoreHome: 2,
        scoreAway: 1,
        scoreDetail: '6-4, 3-6, 2-1',
        clock: 'Set 3',
        startTime: now,
        venue: 'Indian Wells Tennis Garden',
        providerId: 'SANDBOX_US_FEED_01',
        providerEventId: 'PROV_ATP_309',
        feedTimestamp: now,
        featured: true,
        stats: [
          {label: 'Aces', home: '7', away: '9'},
          {label: '1st Serve %', home: '68%', away: '71%'},
          {label: 'Break Points Won', home: '3/7', away: '3/6'},
        ],
        markets: [
          {
            id: 'mkt_alc_sin_mw',
            eventId: 'evt_alcaraz_sinner',
            name: 'Match Winner',
            category: 'MAIN',
            status: 'OPEN',
            providerMarketId: 'PM_ALC_SIN_MW',
            selections: [
              makeSel('evt_alcaraz_sinner', 'mkt_alc_sin_mw', 'sel_alc_mw', 'Carlos Alcaraz', 'Alcaraz', -139),
              makeSel('evt_alcaraz_sinner', 'mkt_alc_sin_mw', 'sel_sin_mw', 'Jannik Sinner', 'Sinner', +110),
            ],
          },
          {
            id: 'mkt_alc_sin_set3',
            eventId: 'evt_alcaraz_sinner',
            name: 'Set 3 Total Games',
            category: 'TOTALS',
            status: 'OPEN',
            providerMarketId: 'PM_ALC_SIN_S3',
            selections: [
              makeSel('evt_alcaraz_sinner', 'mkt_alc_sin_set3', 'sel_s3_ov', 'Over 9.5 Games', 'O 9.5', -135, 'O 9.5'),
              makeSel('evt_alcaraz_sinner', 'mkt_alc_sin_set3', 'sel_s3_un', 'Under 9.5 Games', 'U 9.5', +105, 'U 9.5'),
            ],
          },
        ],
      },
      {
        id: 'evt_yankees_redsox',
        sportSlug: 'baseball',
        sportName: 'Baseball',
        competitionId: 'comp_mlb',
        competitionName: 'MLB',
        homeTeam: 'New York Yankees',
        awayTeam: 'Boston Red Sox',
        homeAbbr: 'NYY',
        awayAbbr: 'BOS',
        status: 'UPCOMING',
        scoreHome: 0,
        scoreAway: 0,
        clock: 'Tonight 7:10 PM ET',
        startTime: new Date(Date.now() + 2 * 3600_000).toISOString(),
        venue: 'Yankee Stadium',
        providerId: 'SANDBOX_US_FEED_01',
        providerEventId: 'PROV_MLB_401',
        feedTimestamp: now,
        featured: true,
        stats: [
          {label: 'Projected Pitcher ERA', home: '3.12', away: '3.78'},
          {label: 'Season Series', home: '4-3', away: '3-4'},
        ],
        markets: [
          {
            id: 'mkt_nyy_bos_ml',
            eventId: 'evt_yankees_redsox',
            name: 'Money Line',
            category: 'MAIN',
            status: 'OPEN',
            providerMarketId: 'PM_NYY_BOS_ML',
            selections: [
              makeSel('evt_yankees_redsox', 'mkt_nyy_bos_ml', 'sel_nyy_ml', 'New York Yankees', 'NYY', -145),
              makeSel('evt_yankees_redsox', 'mkt_nyy_bos_ml', 'sel_bos_ml', 'Boston Red Sox', 'BOS', +125),
            ],
          },
          {
            id: 'mkt_nyy_bos_rl',
            eventId: 'evt_yankees_redsox',
            name: 'Run Line',
            category: 'MAIN',
            status: 'OPEN',
            providerMarketId: 'PM_NYY_BOS_RL',
            selections: [
              makeSel('evt_yankees_redsox', 'mkt_nyy_bos_rl', 'sel_nyy_rl', 'Yankees -1.5', '-1.5', +130, '-1.5'),
              makeSel('evt_yankees_redsox', 'mkt_nyy_bos_rl', 'sel_bos_rl', 'Red Sox +1.5', '+1.5', -155, '+1.5'),
            ],
          },
          {
            id: 'mkt_nyy_bos_tot',
            eventId: 'evt_yankees_redsox',
            name: 'Total Runs',
            category: 'TOTALS',
            status: 'OPEN',
            providerMarketId: 'PM_NYY_BOS_TOT',
            selections: [
              makeSel('evt_yankees_redsox', 'mkt_nyy_bos_tot', 'sel_nyy_ov', 'Over 8.5', 'O 8.5', -110, 'O 8.5'),
              makeSel('evt_yankees_redsox', 'mkt_nyy_bos_tot', 'sel_nyy_un', 'Under 8.5', 'U 8.5', -110, 'U 8.5'),
            ],
          },
        ],
      },
      {
        id: 'evt_rangers_leafs',
        sportSlug: 'ice-hockey',
        sportName: 'Ice Hockey',
        competitionId: 'comp_nhl',
        competitionName: 'NHL',
        homeTeam: 'New York Rangers',
        awayTeam: 'Toronto Maple Leafs',
        homeAbbr: 'NYR',
        awayAbbr: 'TOR',
        status: 'UPCOMING',
        scoreHome: 0,
        scoreAway: 0,
        clock: 'Tonight 7:00 PM ET',
        startTime: new Date(Date.now() + 3 * 3600_000).toISOString(),
        venue: 'Madison Square Garden',
        providerId: 'SANDBOX_US_FEED_01',
        providerEventId: 'PROV_NHL_501',
        feedTimestamp: now,
        featured: false,
        stats: [
          {label: 'Power Play %', home: '24.8%', away: '26.1%'},
          {label: 'Goals Against Avg', home: '2.64', away: '2.89'},
        ],
        markets: [
          {
            id: 'mkt_nyr_tor_ml',
            eventId: 'evt_rangers_leafs',
            name: 'Money Line',
            category: 'MAIN',
            status: 'OPEN',
            providerMarketId: 'PM_NYR_TOR_ML',
            selections: [
              makeSel('evt_rangers_leafs', 'mkt_nyr_tor_ml', 'sel_nyr_ml', 'New York Rangers', 'NYR', -120),
              makeSel('evt_rangers_leafs', 'mkt_nyr_tor_ml', 'sel_tor_ml', 'Toronto Maple Leafs', 'TOR', +100),
            ],
          },
          {
            id: 'mkt_nyr_tor_pl',
            eventId: 'evt_rangers_leafs',
            name: 'Puck Line',
            category: 'MAIN',
            status: 'OPEN',
            providerMarketId: 'PM_NYR_TOR_PL',
            selections: [
              makeSel('evt_rangers_leafs', 'mkt_nyr_tor_pl', 'sel_nyr_pl', 'Rangers -1.5', '-1.5', +195, '-1.5'),
              makeSel('evt_rangers_leafs', 'mkt_nyr_tor_pl', 'sel_tor_pl', 'Maple Leafs +1.5', '+1.5', -235, '+1.5'),
            ],
          },
        ],
      },
      {
        id: 'evt_eagles_cowboys',
        sportSlug: 'football',
        sportName: 'Football',
        competitionId: 'comp_nfl',
        competitionName: 'NFL',
        homeTeam: 'Philadelphia Eagles',
        awayTeam: 'Dallas Cowboys',
        homeAbbr: 'PHI',
        awayAbbr: 'DAL',
        status: 'UPCOMING',
        scoreHome: 0,
        scoreAway: 0,
        clock: 'Sun 4:25 PM ET',
        startTime: new Date(Date.now() + 24 * 3600_000).toISOString(),
        venue: 'Lincoln Financial Field',
        providerId: 'SANDBOX_US_FEED_01',
        providerEventId: 'PROV_NFL_902',
        feedTimestamp: now,
        featured: false,
        stats: [
          {label: 'Points Per Game', home: '27.4', away: '23.1'},
          {label: 'Rush Yards/Game', home: '164.2', away: '108.9'},
        ],
        markets: [
          {
            id: 'mkt_phi_dal_ml',
            eventId: 'evt_eagles_cowboys',
            name: 'Money Line',
            category: 'MAIN',
            status: 'OPEN',
            providerMarketId: 'PM_PHI_DAL_ML',
            selections: [
              makeSel('evt_eagles_cowboys', 'mkt_phi_dal_ml', 'sel_phi_ml', 'Philadelphia Eagles', 'PHI', -240),
              makeSel('evt_eagles_cowboys', 'mkt_phi_dal_ml', 'sel_dal_ml', 'Dallas Cowboys', 'DAL', +195),
            ],
          },
          {
            id: 'mkt_phi_dal_spr',
            eventId: 'evt_eagles_cowboys',
            name: 'Point Spread',
            category: 'MAIN',
            status: 'OPEN',
            providerMarketId: 'PM_PHI_DAL_SPR',
            selections: [
              makeSel('evt_eagles_cowboys', 'mkt_phi_dal_spr', 'sel_phi_spr', 'Eagles -5.5', '-5.5', -110, '-5.5'),
              makeSel('evt_eagles_cowboys', 'mkt_phi_dal_spr', 'sel_dal_spr', 'Cowboys +5.5', '+5.5', -110, '+5.5'),
            ],
          },
        ],
      },
      {
        id: 'evt_celtics_knicks',
        sportSlug: 'basketball',
        sportName: 'Basketball',
        competitionId: 'comp_nba',
        competitionName: 'NBA',
        homeTeam: 'Boston Celtics',
        awayTeam: 'New York Knicks',
        homeAbbr: 'BOS',
        awayAbbr: 'NYK',
        status: 'UPCOMING',
        scoreHome: 0,
        scoreAway: 0,
        clock: 'Tonight 8:00 PM ET',
        startTime: new Date(Date.now() + 4 * 3600_000).toISOString(),
        venue: 'TD Garden',
        providerId: 'SANDBOX_US_FEED_01',
        providerEventId: 'PROV_NBA_208',
        feedTimestamp: now,
        featured: false,
        stats: [
          {label: 'Offensive Rating', home: '121.2', away: '117.8'},
        ],
        markets: [
          {
            id: 'mkt_bos_nyk_ml',
            eventId: 'evt_celtics_knicks',
            name: 'Money Line',
            category: 'MAIN',
            status: 'OPEN',
            providerMarketId: 'PM_BOS_NYK_ML',
            selections: [
              makeSel('evt_celtics_knicks', 'mkt_bos_nyk_ml', 'sel_bos_nba_ml', 'Boston Celtics', 'BOS', -165),
              makeSel('evt_celtics_knicks', 'mkt_bos_nyk_ml', 'sel_nyk_nba_ml', 'New York Knicks', 'NYK', +140),
            ],
          },
        ],
      },
      {
        id: 'evt_ufc_main',
        sportSlug: 'mma',
        sportName: 'MMA & Boxing',
        competitionId: 'comp_ufc',
        competitionName: 'UFC',
        homeTeam: 'Alex Pereira',
        awayTeam: 'Magomed Ankalaev',
        homeAbbr: 'PER',
        awayAbbr: 'ANK',
        status: 'UPCOMING',
        scoreHome: 0,
        scoreAway: 0,
        clock: 'Sat 10:00 PM ET',
        startTime: new Date(Date.now() + 48 * 3600_000).toISOString(),
        venue: 'T-Mobile Arena, Las Vegas',
        providerId: 'SANDBOX_US_FEED_01',
        providerEventId: 'PROV_UFC_701',
        feedTimestamp: now,
        featured: false,
        stats: [
          {label: 'Significant Strikes / Min', home: '5.46', away: '3.64'},
        ],
        markets: [
          {
            id: 'mkt_ufc_ml',
            eventId: 'evt_ufc_main',
            name: 'Fight Winner',
            category: 'MAIN',
            status: 'OPEN',
            providerMarketId: 'PM_UFC_701_ML',
            selections: [
              makeSel('evt_ufc_main', 'mkt_ufc_ml', 'sel_per_ml', 'Alex Pereira', 'Pereira', -130),
              makeSel('evt_ufc_main', 'mkt_ufc_ml', 'sel_ank_ml', 'Magomed Ankalaev', 'Ankalaev', +110),
            ],
          },
        ],
      },
      {
        id: 'evt_duke_unc',
        sportSlug: 'college-sports',
        sportName: 'College Sports',
        competitionId: 'comp_ncaa',
        competitionName: 'NCAAB',
        homeTeam: 'Duke Blue Devils',
        awayTeam: 'North Carolina Tar Heels',
        homeAbbr: 'DUKE',
        awayAbbr: 'UNC',
        status: 'UPCOMING',
        scoreHome: 0,
        scoreAway: 0,
        clock: 'Sat 6:30 PM ET',
        startTime: new Date(Date.now() + 36 * 3600_000).toISOString(),
        venue: 'Cameron Indoor Stadium',
        providerId: 'SANDBOX_US_FEED_01',
        providerEventId: 'PROV_NCAA_801',
        feedTimestamp: now,
        featured: false,
        stats: [
          {label: 'KenPom AdjEM', home: '+28.4', away: '+22.1'},
        ],
        markets: [
          {
            id: 'mkt_duke_unc_ml',
            eventId: 'evt_duke_unc',
            name: 'Money Line',
            category: 'MAIN',
            status: 'OPEN',
            providerMarketId: 'PM_DUKE_UNC_ML',
            selections: [
              makeSel('evt_duke_unc', 'mkt_duke_unc_ml', 'sel_duke_ml', 'Duke Blue Devils', 'DUKE', -190),
              makeSel('evt_duke_unc', 'mkt_duke_unc_ml', 'sel_unc_ml', 'UNC Tar Heels', 'UNC', +160),
            ],
          },
        ],
      },
    ];

    for (const ev of seedEvents) {
      this.events.set(ev.id, ev);
    }

    this.casinoGames = [
      {
        id: 'cas_blackjack',
        slug: 'blackjack',
        title: 'Blackjack',
        provider: 'BetAmerica Sandbox Studio',
        category: 'BLACKJACK',
        featured: true,
        popular: true,
        newRelease: false,
        rtpPercent: 99.5,
        minBetCents: 100,
        maxBetCents: 50000,
        enabled: true,
        restrictedStates: ['NY', 'IL', 'CO', 'CA'],
        description: 'Classic 6-deck American Blackjack with 3:2 natural payouts. Demonstration sandbox mode.',
        tableInfo: 'Sandbox Table · 6 Decks · S17',
      },
      {
        id: 'cas_roulette',
        slug: 'roulette',
        title: 'Roulette',
        provider: 'BetAmerica Sandbox Studio',
        category: 'ROULETTE',
        featured: true,
        popular: true,
        newRelease: false,
        rtpPercent: 97.3,
        minBetCents: 100,
        maxBetCents: 25000,
        enabled: true,
        restrictedStates: ['NY', 'IL', 'CO', 'CA'],
        description: 'European single-zero roulette wheel with red/black, dozens, and straight-up wagers.',
        tableInfo: 'Single Zero · Demo RNG',
      },
      {
        id: 'cas_slots',
        slug: 'slots',
        title: 'Slots',
        provider: 'BetAmerica Sandbox Studio',
        category: 'SLOTS',
        featured: true,
        popular: true,
        newRelease: true,
        rtpPercent: 96.2,
        minBetCents: 50,
        maxBetCents: 10000,
        enabled: true,
        restrictedStates: ['NY', 'IL', 'CO', 'CA'],
        description: 'Triple 777 Classic Vegas 3-reel slot machine demonstration with instant sandbox spins.',
        tableInfo: '3x3 Reels · 777 Jackpot',
      },
      {
        id: 'cas_baccarat',
        slug: 'baccarat',
        title: 'Baccarat',
        provider: 'BetAmerica Sandbox Studio',
        category: 'BACCARAT',
        featured: true,
        popular: true,
        newRelease: false,
        rtpPercent: 98.94,
        minBetCents: 500,
        maxBetCents: 100000,
        enabled: true,
        restrictedStates: ['NY', 'IL', 'CO', 'CA'],
        description: 'High-limit Punto Banco Baccarat with Player, Banker, and Tie sandbox outcomes.',
        tableInfo: 'Punto Banco · 8 Decks',
      },
      {
        id: 'cas_videopoker',
        slug: 'video-poker',
        title: 'Video Poker',
        provider: 'BetAmerica Sandbox Studio',
        category: 'VIDEO_POKER',
        featured: true,
        popular: true,
        newRelease: false,
        rtpPercent: 99.54,
        minBetCents: 100,
        maxBetCents: 10000,
        enabled: true,
        restrictedStates: ['NY', 'IL', 'CO', 'CA'],
        description: '9/6 Jacks or Better full-pay video poker sandbox simulator.',
        tableInfo: '9/6 Jacks or Better',
      },
      {
        id: 'cas_live_bj',
        slug: 'live-blackjack',
        title: 'Lightning Live Blackjack',
        provider: 'Live Dealer Adapter (Sandbox)',
        category: 'LIVE_CASINO',
        featured: false,
        popular: true,
        newRelease: true,
        rtpPercent: 99.2,
        minBetCents: 1000,
        maxBetCents: 250000,
        enabled: true,
        restrictedStates: ['NY', 'IL', 'CO', 'CA'],
        description: 'Live Casino adapter demonstration table. Requires licensed live dealer studio feed in production.',
        tableInfo: '7 Seats · $10 - $2,500',
      },
      {
        id: 'cas_live_roulette',
        slug: 'live-roulette',
        title: 'VIP Live Roulette',
        provider: 'Live Dealer Adapter (Sandbox)',
        category: 'LIVE_CASINO',
        featured: false,
        popular: true,
        newRelease: false,
        rtpPercent: 97.3,
        minBetCents: 200,
        maxBetCents: 100000,
        enabled: true,
        restrictedStates: ['NY', 'IL', 'CO', 'CA'],
        description: 'Live dealer roulette table stream adapter (demonstration mode).',
        tableInfo: 'Open Table · $2 - $1,000',
      },
      {
        id: 'cas_live_baccarat',
        slug: 'live-baccarat',
        title: 'Speed Baccarat Live',
        provider: 'Live Dealer Adapter (Sandbox)',
        category: 'LIVE_CASINO',
        featured: false,
        popular: false,
        newRelease: true,
        rtpPercent: 98.94,
        minBetCents: 500,
        maxBetCents: 200000,
        enabled: true,
        restrictedStates: ['NY', 'IL', 'CO', 'CA'],
        description: 'Fast-paced 27-second round baccarat live adapter preview.',
        tableInfo: '27s Rounds · $5 - $2,000',
      },
      {
        id: 'cas_poker_holdem',
        slug: 'texas-holdem-poker',
        title: "Texas Hold'em Poker",
        provider: 'BetAmerica Poker Network (Sandbox)',
        category: 'POKER',
        featured: false,
        popular: true,
        newRelease: false,
        rtpPercent: 97.8,
        minBetCents: 200,
        maxBetCents: 50000,
        enabled: true,
        restrictedStates: ['NY', 'IL', 'CO', 'CA'],
        description: 'No-Limit Holdem cash table & Sit-n-Go sandbox adapter.',
        tableInfo: '$1/$2 NLH · Sandbox',
      },
    ];

    this.promotions = [
      {
        id: 'promo_welcome_500',
        title: '100% WELCOME BONUS UP TO $500',
        subtitle: 'New customer first deposit match in eligible sandbox states',
        type: 'WELCOME',
        code: 'AMERICA500',
        maxBonusCents: 50000,
        minQualifyingCents: 1000,
        eligibleStates: ['NJ', 'PA', 'MI', 'NY', 'IL', 'CO', 'NV'],
        terms: '21+ only. Present in eligible state. Sandbox bonus funds carry 1x demonstration playthrough requirement. Not available if self-excluded.',
        active: true,
        startDate: '2026-01-01T00:00:00Z',
        endDate: '2026-12-31T23:59:59Z',
        redemptionCount: 14,
      },
      {
        id: 'promo_parlay_boost',
        title: '30% NFL & NBA PARLAY PROFIT BOOST',
        subtitle: 'Boost winning 3+ leg parlays with minimum -200 per leg odds',
        type: 'PARLAY',
        code: 'PARLAY30',
        maxBonusCents: 25000,
        minQualifyingCents: 1000,
        eligibleStates: ['NJ', 'PA', 'MI', 'NY', 'IL', 'CO', 'NV'],
        terms: 'Applies to 3+ leg parlays across NFL and NBA markets. Max extra payout $250 in sandbox credits.',
        active: true,
        startDate: '2026-01-01T00:00:00Z',
        endDate: '2026-12-31T23:59:59Z',
        redemptionCount: 9,
      },
      {
        id: 'promo_casino_cashback',
        title: '15% WEEKEND CASINO CASHBACK',
        subtitle: 'Receive 15% back on net sandbox table game losses up to $150',
        type: 'CASHBACK',
        code: 'CASINO15',
        maxBonusCents: 15000,
        minQualifyingCents: 2500,
        eligibleStates: ['NJ', 'PA', 'MI'],
        terms: 'Available in NJ, PA, and MI only where online casino is authorized. Paid as sandbox bonus credit.',
        active: true,
        startDate: '2026-01-01T00:00:00Z',
        endDate: '2026-12-31T23:59:59Z',
        redemptionCount: 4,
      },
    ];

    this.heroSlides = [
      {
        id: 'slide_football',
        sportSlug: 'football',
        headlineTop: 'THE ULTIMATE',
        headlineAccent: 'BETTING EXPERIENCE',
        subline: 'Sports. Casino. Live Action.',
        ctaLabel: 'JOIN NOW',
        ctaRoute: '/sports/football',
        theme: 'FOOTBALL',
      },
      {
        id: 'slide_basketball',
        sportSlug: 'basketball',
        headlineTop: 'NBA LIVE',
        headlineAccent: 'IN-PLAY ACTION',
        subline: 'Real-time spreads, totals, and player props.',
        ctaLabel: 'BET NBA LIVE',
        ctaRoute: '/sports/basketball',
        theme: 'BASKETBALL',
      },
      {
        id: 'slide_baseball',
        sportSlug: 'baseball',
        headlineTop: 'AMERICA’S PASTIME',
        headlineAccent: 'EVERY INNING',
        subline: 'Moneyline, run lines, and first-five markets.',
        ctaLabel: 'VIEW MLB ODDS',
        ctaRoute: '/sports/baseball',
        theme: 'BASEBALL',
      },
      {
        id: 'slide_soccer',
        sportSlug: 'soccer',
        headlineTop: 'EL CLÁSICO & MLS',
        headlineAccent: 'GLOBAL MARKETS',
        subline: '1X2, Asian handicaps, and instant cashout.',
        ctaLabel: 'EXPLORE SOCCER',
        ctaRoute: '/sports/soccer',
        theme: 'SOCCER',
      },
      {
        id: 'slide_casino',
        sportSlug: 'casino',
        headlineTop: 'VEGAS FLOOR',
        headlineAccent: 'SANDBOX CASINO',
        subline: 'Blackjack, Roulette, Baccarat & 777 Slots.',
        ctaLabel: 'OPEN CASINO',
        ctaRoute: '/casino',
        theme: 'CASINO',
      },
    ];
  }
}

export const db = new BetAmericaStore();
