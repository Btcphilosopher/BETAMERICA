export type OddsFormat = 'AMERICAN' | 'DECIMAL' | 'FRACTIONAL';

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
  role: 'CUSTOMER' | 'TRADER' | 'COMPLIANCE' | 'ADMIN';
  kycStatus: 'UNVERIFIED' | 'PENDING' | 'VERIFIED' | 'RESTRICTED';
  accountStatus: 'ACTIVE' | 'TIMEOUT' | 'SELF_EXCLUDED' | 'CLOSED';
  mfaEnabled: boolean;
  vipTier: 'BRONZE' | 'SILVER' | 'GOLD' | 'PLATINUM';
  loyaltyPoints: number;
  limits: ResponsibleGamblingLimits;
  notifications: NotificationPreferences;
  createdAt: string;
  lastLoginAt: string;
}

export interface WalletRecord {
  userId: string;
  currency: 'USD';
  availableCents: number;
  reservedCents: number;
  bonusCents: number;
  updatedAt: string;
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

export interface ProviderFeedHealth {
  providerId: string;
  providerName: string;
  status: 'CONNECTED' | 'DEGRADED' | 'DISCONNECTED';
  lastHeartbeatAt: string;
  staleThresholdSeconds: number;
  simulatedFeedNote: string;
}

export interface SlipSelection {
  eventId: string;
  eventTitle: string;
  marketId: string;
  marketName: string;
  selectionId: string;
  selectionName: string;
  shortName: string;
  acceptedAmericanOdds: number;
  acceptedDecimalOdds: number;
  acceptedFractionalOdds: string;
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
  selections: {
    eventId: string;
    eventTitle: string;
    marketId: string;
    marketName: string;
    selectionId: string;
    selectionName: string;
    acceptedAmericanOdds: number;
    acceptedDecimalOdds: number;
    outcome: 'PENDING' | 'WON' | 'LOST' | 'VOID' | 'PUSH';
  }[];
  createdAt: string;
  settledAt: string | null;
}

export interface CasinoGameRecord {
  id: string;
  slug: string;
  title: string;
  provider: string;
  category: string;
  featured: boolean;
  popular: boolean;
  newRelease: boolean;
  rtpPercent: number;
  minBetCents: number;
  maxBetCents: number;
  enabled: boolean;
  jurisdictionAllowed?: boolean;
  description: string;
  tableInfo?: string;
}

export interface PromotionRecord {
  id: string;
  title: string;
  subtitle: string;
  type: string;
  code: string;
  maxBonusCents: number;
  minQualifyingCents: number;
  eligibleStates: string[];
  terms: string;
  active: boolean;
  redemptionCount: number;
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

export function formatMoney(cents: number): string {
  const neg = cents < 0;
  const abs = Math.abs(cents) / 100;
  return `${neg ? '-' : ''}$${abs.toLocaleString('en-US', {minimumFractionDigits: 2, maximumFractionDigits: 2})}`;
}

export function formatOdds(
  sel: {americanOdds: number; decimalOdds: number; fractionalOdds: string},
  format: OddsFormat,
): string {
  if (format === 'DECIMAL') {
    return sel.decimalOdds.toFixed(2);
  }
  if (format === 'FRACTIONAL') {
    return sel.fractionalOdds;
  }
  return sel.americanOdds > 0 ? `+${sel.americanOdds}` : `${sel.americanOdds}`;
}

export function formatAmerican(american: number): string {
  return american > 0 ? `+${american}` : `${american}`;
}
