import {Injectable, PLATFORM_ID, computed, inject, signal} from '@angular/core';
import {isPlatformBrowser} from '@angular/common';
import {HttpClient} from '@angular/common/http';
import {firstValueFrom} from 'rxjs';
import {
  BetRecord,
  CompetitionRecord,
  EventRecord,
  HeroSlideRecord,
  JurisdictionRule,
  MarketRecord,
  ProviderFeedHealth,
  SelectionRecord,
  SlipSelection,
  SportRecord,
  WalletRecord,
} from '../models/betamerica.models';
import {AuthStore} from './auth-store';

@Injectable({providedIn: 'root'})
export class SportsbookStore {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthStore);
  private readonly platformId = inject(PLATFORM_ID);

  readonly loading = signal<boolean>(true);
  readonly sports = signal<SportRecord[]>([]);
  readonly competitions = signal<CompetitionRecord[]>([]);
  readonly events = signal<EventRecord[]>([]);
  readonly heroSlides = signal<HeroSlideRecord[]>([]);
  readonly jurisdiction = signal<JurisdictionRule | null>(null);
  readonly feedHealth = signal<ProviderFeedHealth>({
    providerId: 'SANDBOX_US_FEED_01',
    providerName: 'BETAMERICA Sandbox Sports Data Adapter',
    status: 'CONNECTED',
    lastHeartbeatAt: new Date().toISOString(),
    staleThresholdSeconds: 45,
    simulatedFeedNote: 'Demonstration feed active.',
  });

  // Bet Slip state
  readonly slipSelections = signal<SlipSelection[]>([]);
  readonly betType = signal<'SINGLE' | 'PARLAY' | 'SYSTEM'>('SINGLE');
  readonly systemSize = signal<number>(2);
  readonly stakeDollars = signal<number>(50);
  readonly oddsPolicy = signal<'NONE' | 'HIGHER' | 'ANY'>('HIGHER');
  readonly placingBet = signal<boolean>(false);
  readonly slipError = signal<string | null>(null);
  readonly lastBetReceipt = signal<BetRecord | null>(null);

  private eventSource: EventSource | null = null;
  private seededDefaultSlip = false;

  readonly liveEvents = computed(() =>
    this.events().filter((e) => e.status === 'LIVE' || e.status === 'SUSPENDED'),
  );

  readonly upcomingEvents = computed(() =>
    this.events().filter((e) => e.status === 'UPCOMING'),
  );

  readonly selectedSelectionIds = computed(
    () => new Set(this.slipSelections().map((s) => s.selectionId)),
  );

  readonly hasCorrelatedError = computed(() => {
    if (this.betType() === 'SINGLE') {
      return false;
    }
    const seen = new Set<string>();
    for (const s of this.slipSelections()) {
      if (seen.has(s.eventId)) {
        return true;
      }
      seen.add(s.eventId);
    }
    return false;
  });

  readonly hasSuspendedSelection = computed(() => {
    if (this.feedHealth().status === 'DISCONNECTED') {
      return true;
    }
    const allEvents = this.events();
    for (const item of this.slipSelections()) {
      const ev = allEvents.find((e) => e.id === item.eventId);
      if (!ev || ev.status === 'SUSPENDED' || ev.status === 'SETTLED') {
        return true;
      }
      const mkt = ev.markets.find((m) => m.id === item.marketId);
      const sel = mkt?.selections.find((s) => s.id === item.selectionId);
      if (!mkt || mkt.status !== 'OPEN' || !sel || sel.status !== 'OPEN') {
        return true;
      }
    }
    return false;
  });

  readonly oddsChangedSelections = computed(() => {
    const changed: string[] = [];
    const allEvents = this.events();
    for (const item of this.slipSelections()) {
      const ev = allEvents.find((e) => e.id === item.eventId);
      const mkt = ev?.markets.find((m) => m.id === item.marketId);
      const sel = mkt?.selections.find((s) => s.id === item.selectionId);
      if (sel && sel.americanOdds !== item.acceptedAmericanOdds) {
        changed.push(sel.id);
      }
    }
    return changed;
  });

  readonly stakeCents = computed(() => {
    const val = Number(this.stakeDollars());
    return Number.isFinite(val) && val > 0 ? Math.round(val * 100) : 0;
  });

  readonly payoutSummary = computed(() => {
    const items = this.slipSelections();
    const stake = this.stakeCents();
    if (items.length === 0 || stake <= 0) {
      return {profitCents: 0, totalReturnCents: 0, combinedDecimal: 1, combinedAmerican: 100};
    }
    const liveOdds = items.map((item) => {
      const ev = this.events().find((e) => e.id === item.eventId);
      const mkt = ev?.markets.find((m) => m.id === item.marketId);
      const sel = mkt?.selections.find((s) => s.id === item.selectionId);
      return sel ? sel.americanOdds : item.acceptedAmericanOdds;
    });

    const mode = this.betType();
    if (mode === 'SINGLE') {
      const am = liveOdds[0];
      const profit =
        am > 0 ? Math.round((stake * am) / 100) : Math.round((stake * 100) / Math.abs(am));
      const dec = am > 0 ? 1 + am / 100 : 1 + 100 / Math.abs(am);
      return {
        profitCents: profit,
        totalReturnCents: stake + profit,
        combinedDecimal: Number(dec.toFixed(4)),
        combinedAmerican: am,
      };
    }

    if (mode === 'PARLAY') {
      let combined = 1;
      for (const am of liveOdds) {
        combined *= am > 0 ? 1 + am / 100 : 1 + 100 / Math.abs(am);
      }
      const totalReturn = Math.round(stake * combined);
      const profit = Math.max(0, totalReturn - stake);
      const combinedAmerican =
        combined >= 2
          ? Math.round((combined - 1) * 100)
          : Math.round(-100 / Math.max(0.01, combined - 1));
      return {
        profitCents: profit,
        totalReturnCents: totalReturn,
        combinedDecimal: Number(combined.toFixed(4)),
        combinedAmerican,
      };
    }

    // System bet (n choose k)
    const k = Math.min(Math.max(2, this.systemSize()), Math.max(2, liveOdds.length - 1));
    const combos = this.combinations(liveOdds, k);
    if (combos.length === 0) {
      return {profitCents: 0, totalReturnCents: 0, combinedDecimal: 1, combinedAmerican: 100};
    }
    const perCombo = Math.floor(stake / combos.length);
    let totalReturn = 0;
    for (const c of combos) {
      let dec = 1;
      for (const am of c) {
        dec *= am > 0 ? 1 + am / 100 : 1 + 100 / Math.abs(am);
      }
      totalReturn += Math.round(perCombo * dec);
    }
    const effectiveStake = perCombo * combos.length;
    const profit = Math.max(0, totalReturn - effectiveStake);
    const ratio = effectiveStake > 0 ? totalReturn / effectiveStake : 1;
    return {
      profitCents: profit,
      totalReturnCents: totalReturn,
      combinedDecimal: Number(ratio.toFixed(4)),
      combinedAmerican: ratio >= 2 ? Math.round((ratio - 1) * 100) : Math.round(-100 / Math.max(0.01, ratio - 1)),
    };
  });

  private combinations<T>(arr: T[], size: number): T[][] {
    if (size <= 0 || size > arr.length) return [];
    if (size === arr.length) return [arr];
    if (size === 1) return arr.map((x) => [x]);
    const res: T[][] = [];
    for (let i = 0; i <= arr.length - size; i++) {
      for (const tail of this.combinations(arr.slice(i + 1), size - 1)) {
        res.push([arr[i], ...tail]);
      }
    }
    return res;
  }

  async loadCatalog(stateCode?: string) {
    const state = stateCode || this.auth.selectedState();
    this.loading.set(true);
    try {
      const res = await firstValueFrom(
        this.http.get<{
          jurisdiction: JurisdictionRule;
          feedHealth: ProviderFeedHealth;
          sports: SportRecord[];
          competitions: CompetitionRecord[];
          events: EventRecord[];
          heroSlides: HeroSlideRecord[];
        }>(`/api/sportsbook/catalog?state=${encodeURIComponent(state)}`),
      );
      this.jurisdiction.set(res.jurisdiction);
      this.feedHealth.set(res.feedHealth);
      this.sports.set(res.sports);
      this.competitions.set(res.competitions);
      this.events.set(res.events);
      this.heroSlides.set(res.heroSlides);

      // Seed the iconic Chiefs -110 selection on initial load to mirror the reference Bet Slip
      if (!this.seededDefaultSlip && this.slipSelections().length === 0) {
        this.seededDefaultSlip = true;
        const chiefs = res.events.find((e) => e.id === 'evt_chiefs_bills');
        const mkt = chiefs?.markets[0];
        const sel = mkt?.selections[0];
        if (chiefs && mkt && sel) {
          this.addSelection(chiefs, mkt, sel);
        }
      }
    } finally {
      this.loading.set(false);
    }
  }

  connectLiveStream() {
    if (!isPlatformBrowser(this.platformId) || this.eventSource) {
      return;
    }
    const es = new EventSource('/api/live/stream');
    es.onmessage = (msg) => {
      try {
        const data = JSON.parse(msg.data) as {
          feedHealth: ProviderFeedHealth;
          events: EventRecord[];
        };
        if (data.feedHealth) {
          this.feedHealth.set(data.feedHealth);
        }
        if (Array.isArray(data.events) && data.events.length > 0) {
          const allowedIds = new Set(this.competitions().map((c) => c.id));
          if (allowedIds.size > 0) {
            this.events.set(data.events.filter((e) => allowedIds.has(e.competitionId)));
          } else {
            this.events.set(data.events);
          }
        }
      } catch {
        // ignore malformed keepalive
      }
    };
    this.eventSource = es;
  }

  disconnectLiveStream() {
    if (this.eventSource) {
      this.eventSource.close();
      this.eventSource = null;
    }
  }

  toggleSelection(event: EventRecord, market: MarketRecord, selection: SelectionRecord) {
    const exists = this.slipSelections().some((s) => s.selectionId === selection.id);
    if (exists) {
      this.removeSelection(selection.id);
    } else {
      this.addSelection(event, market, selection);
    }
  }

  addSelection(event: EventRecord, market: MarketRecord, selection: SelectionRecord) {
    if (market.status !== 'OPEN' || selection.status !== 'OPEN') {
      this.auth.showToast('This market is currently suspended.', 'error');
      return;
    }
    this.slipError.set(null);
    this.lastBetReceipt.set(null);

    const nextItem: SlipSelection = {
      eventId: event.id,
      eventTitle: `${event.homeTeam} vs ${event.awayTeam}`,
      marketId: market.id,
      marketName: market.name,
      selectionId: selection.id,
      selectionName: selection.name,
      shortName: selection.shortName,
      acceptedAmericanOdds: selection.americanOdds,
      acceptedDecimalOdds: selection.decimalOdds,
      acceptedFractionalOdds: selection.fractionalOdds,
    };

    const current = this.slipSelections();
    if (current.some((s) => s.selectionId === selection.id)) {
      return;
    }
    const updated = [...current, nextItem];
    this.slipSelections.set(updated);
    if (updated.length === 1) {
      this.betType.set('SINGLE');
    } else if (updated.length >= 2 && this.betType() === 'SINGLE') {
      this.betType.set('PARLAY');
    }
  }

  removeSelection(selectionId: string) {
    const updated = this.slipSelections().filter((s) => s.selectionId !== selectionId);
    this.slipSelections.set(updated);
    if (updated.length <= 1) {
      this.betType.set('SINGLE');
    } else if (updated.length < 3 && this.betType() === 'SYSTEM') {
      this.betType.set('PARLAY');
    }
    this.slipError.set(null);
  }

  clearSlip() {
    this.slipSelections.set([]);
    this.betType.set('SINGLE');
    this.slipError.set(null);
    this.lastBetReceipt.set(null);
  }

  acceptOddsChanges() {
    const allEvents = this.events();
    this.slipSelections.update((items) =>
      items.map((item) => {
        const ev = allEvents.find((e) => e.id === item.eventId);
        const mkt = ev?.markets.find((m) => m.id === item.marketId);
        const sel = mkt?.selections.find((s) => s.id === item.selectionId);
        if (!sel) {
          return item;
        }
        return {
          ...item,
          acceptedAmericanOdds: sel.americanOdds,
          acceptedDecimalOdds: sel.decimalOdds,
          acceptedFractionalOdds: sel.fractionalOdds,
        };
      }),
    );
    this.slipError.set(null);
  }

  async placeBet() {
    this.slipError.set(null);
    if (!this.auth.isAuthenticated()) {
      this.auth.authModalMode.set('LOGIN');
      this.auth.showToast('Sign in or create a sandbox account to place bets.', 'info');
      return;
    }
    const items = this.slipSelections();
    if (items.length === 0) {
      this.slipError.set('Select at least one market outcome.');
      return;
    }
    if (this.betType() === 'SINGLE' && items.length > 1) {
      this.slipError.set('Single mode supports 1 selection. Switch to Combo/Parlay or remove extra picks.');
      return;
    }
    if (this.hasCorrelatedError()) {
      this.slipError.set('Cannot combine multiple selections from the same event in a standard Combo/System.');
      return;
    }
    const stake = this.stakeCents();
    if (stake < 100) {
      this.slipError.set('Minimum wager is $1.00.');
      return;
    }

    this.placingBet.set(true);
    try {
      const idempotencyKey = `web_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      const res = await firstValueFrom(
        this.http.post<{bet: BetRecord; wallet: WalletRecord}>(
          '/api/bets',
          {
            betType: this.betType(),
            systemSize: this.betType() === 'SYSTEM' ? this.systemSize() : undefined,
            stakeCents: stake,
            oddsPolicy: this.oddsPolicy(),
            idempotencyKey,
            items: items.map((s) => ({
              selectionId: s.selectionId,
              expectedAmericanOdds: s.acceptedAmericanOdds,
            })),
          },
          {headers: this.auth.authHeaders()},
        ),
      );
      this.auth.updateWallet(res.wallet);
      this.lastBetReceipt.set(res.bet);
      this.slipSelections.set([]);
      this.betType.set('SINGLE');
      this.auth.showToast(`Bet ${res.bet.id} accepted!`, 'success');
    } catch (err: unknown) {
      const msg =
        (err as {error?: {error?: string}})?.error?.error ||
        'Unable to place bet. Check balance, KYC status, or market availability.';
      this.slipError.set(msg);
    } finally {
      this.placingBet.set(false);
    }
  }
}
