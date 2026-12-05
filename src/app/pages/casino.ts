import {ChangeDetectionStrategy, Component, OnInit, computed, inject, input, signal} from '@angular/core';
import {HttpClient} from '@angular/common/http';
import {ActivatedRoute, RouterLink} from '@angular/router';
import {MatIconModule} from '@angular/material/icon';
import {firstValueFrom} from 'rxjs';
import {CasinoCardArt} from '../components/casino-card-art';
import {AuthStore} from '../services/auth-store';
import {CasinoGameRecord, JurisdictionRule, WalletRecord, formatMoney} from '../models/betamerica.models';

@Component({
  selector: 'app-casino-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatIconModule, RouterLink, CasinoCardArt],
  template: `
    <div class="space-y-4">
      <section class="bg-[#0E1C33] border border-[#203653] rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div class="flex items-center gap-2">
            <h1 class="font-display font-bold text-2xl uppercase tracking-wide text-white">
              {{ mode() === 'LIVE_CASINO' ? 'LIVE CASINO LOBBY' : mode() === 'POKER' ? 'POKER ROOM' : 'BETAMERICA CASINO' }}
            </h1>
            <span class="px-2 py-0.5 rounded bg-[#203653] text-[10px] font-mono text-[#AAB5C6]">
              SANDBOX DEMO
            </span>
          </div>
          <p class="text-xs text-[#AAB5C6] mt-1">
            Demonstration provider adapter · State: {{ auth.selectedState() }}
            @if (!jurisdiction()?.casinoEnabled) {
              · <span class="text-[#E50926] font-semibold">Online Casino restricted in {{ auth.selectedState() }} (switch to NJ/PA/MI)</span>
            }
          </p>
        </div>

        <div class="flex items-center gap-2 flex-wrap">
          @for (cat of categories; track cat.key) {
            <button
              type="button"
              (click)="activeCategory.set(cat.key)"
              class="px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer"
              [class.bg-[#1769D2]]="activeCategory() === cat.key"
              [class.border-[#1769D2]]="activeCategory() === cat.key"
              [class.text-white]="activeCategory() === cat.key"
              [class.bg-[#0B1729]]="activeCategory() !== cat.key"
              [class.border-[#203653]]="activeCategory() !== cat.key"
              [class.text-[#AAB5C6]]="activeCategory() !== cat.key"
            >
              {{ cat.label }}
            </button>
          }
        </div>
      </section>

      <!-- Game Grid -->
      <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
        @for (game of filteredGames(); track game.id) {
          <div class="bg-[#0E1C33] border border-[#203653] rounded-xl overflow-hidden flex flex-col">
            <app-casino-card-art [category]="game.category" [title]="game.title" />
            <div class="p-4 flex-1 flex flex-col justify-between space-y-3">
              <div class="space-y-1">
                <div class="flex items-center justify-between gap-2">
                  <h2 class="text-sm font-bold text-white truncate">{{ game.title }}</h2>
                  <span class="text-[11px] font-mono text-[#22A45A]">RTP {{ game.rtpPercent }}%</span>
                </div>
                <p class="text-[11px] text-[#AAB5C6]">{{ game.provider }} · {{ game.tableInfo }}</p>
                <p class="text-xs text-slate-300 line-clamp-2">{{ game.description }}</p>
              </div>
              <div class="pt-2 border-t border-[#203653] flex items-center justify-between gap-2">
                <span class="text-[11px] font-mono text-[#AAB5C6]">
                  {{ money(game.minBetCents) }} - {{ money(game.maxBetCents) }}
                </span>
                <button
                  type="button"
                  [disabled]="!game.enabled || !game.jurisdictionAllowed"
                  (click)="launchGame(game)"
                  class="px-3.5 py-1.5 rounded-lg bg-[#E50926] hover:bg-[#c80720] disabled:opacity-40 disabled:cursor-not-allowed text-xs font-semibold text-white transition-colors cursor-pointer"
                >
                  {{ game.jurisdictionAllowed ? 'Play Demo' : 'Restricted' }}
                </button>
              </div>
            </div>
          </div>
        }
      </div>

      <!-- Interactive Sandbox Game Table Modal -->
      @if (activeSession(); as sess) {
        <div class="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4" role="dialog" aria-modal="true">
          <div class="w-full max-w-lg bg-[#0E1C33] border border-[#203653] rounded-2xl overflow-hidden shadow-xl">
            <div class="px-5 py-3.5 bg-[#0B1729] border-b border-[#203653] flex items-center justify-between">
              <div>
                <h2 class="font-display font-bold text-lg uppercase text-white">{{ sess.game.title }} (Sandbox Demo)</h2>
                <p class="text-[11px] text-[#AAB5C6]">Session {{ sess.sessionId }} · Double-Entry Ledger Connected</p>
              </div>
              <button type="button" (click)="closeSession()" class="text-[#AAB5C6] hover:text-white cursor-pointer">
                <mat-icon>close</mat-icon>
              </button>
            </div>

            <div class="p-5 space-y-4">
              <div class="flex items-center justify-between bg-[#0B1729] border border-[#203653] rounded-xl p-3 text-xs">
                <span class="text-[#AAB5C6]">Available Wallet Balance</span>
                <span class="font-mono font-bold text-base text-[#22A45A] tabular-nums">
                  {{ money(auth.availableBalanceCents()) }}
                </span>
              </div>

              @if (auth.user()?.kycStatus !== 'VERIFIED') {
                <div class="p-3 rounded-lg bg-amber-500/15 border border-amber-500/40 text-xs text-amber-200 flex items-center justify-between gap-2">
                  <span>Complete simulated KYC &amp; deposit in Account to play with sandbox funds.</span>
                  <a routerLink="/account" (click)="closeSession()" class="underline font-semibold shrink-0">Go to Account</a>
                </div>
              }

              <!-- Choice for Roulette / Baccarat -->
              @if (sess.game.category === 'ROULETTE') {
                <div class="grid grid-cols-3 gap-2">
                  @for (opt of ['RED', 'BLACK', 'GREEN']; track opt) {
                    <button
                      type="button"
                      (click)="gameChoice.set(opt)"
                      class="py-2 rounded-lg text-xs font-bold border transition-colors cursor-pointer"
                      [class.bg-[#1769D2]]="gameChoice() === opt"
                      [class.border-[#1769D2]]="gameChoice() === opt"
                      [class.bg-[#0B1729]]="gameChoice() !== opt"
                      [class.border-[#203653]]="gameChoice() !== opt"
                    >
                      {{ opt }}
                    </button>
                  }
                </div>
              } @else if (sess.game.category === 'BACCARAT') {
                <div class="grid grid-cols-3 gap-2">
                  @for (opt of ['PLAYER', 'BANKER', 'TIE']; track opt) {
                    <button
                      type="button"
                      (click)="gameChoice.set(opt)"
                      class="py-2 rounded-lg text-xs font-bold border transition-colors cursor-pointer"
                      [class.bg-[#1769D2]]="gameChoice() === opt"
                      [class.border-[#1769D2]]="gameChoice() === opt"
                      [class.bg-[#0B1729]]="gameChoice() !== opt"
                      [class.border-[#203653]]="gameChoice() !== opt"
                    >
                      {{ opt }}
                    </button>
                  }
                </div>
              }

              <!-- Wager Selection -->
              <div class="space-y-1.5">
                <div class="text-xs text-[#AAB5C6]">Sandbox Round Stake</div>
                <div class="grid grid-cols-4 gap-2">
                  @for (amt of [100, 500, 1000, 2500]; track amt) {
                    <button
                      type="button"
                      (click)="roundWagerCents.set(amt)"
                      class="py-2 rounded-lg font-mono text-xs font-bold border transition-colors cursor-pointer"
                      [class.bg-[#1769D2]]="roundWagerCents() === amt"
                      [class.border-[#1769D2]]="roundWagerCents() === amt"
                      [class.bg-[#0B1729]]="roundWagerCents() !== amt"
                      [class.border-[#203653]]="roundWagerCents() !== amt"
                    >
                      {{ money(amt) }}
                    </button>
                  }
                </div>
              </div>

              @if (lastRound(); as round) {
                <div
                  class="p-3.5 rounded-xl border text-center space-y-1"
                  [class.bg-[#22A45A]/15]="round.winCents > 0"
                  [class.border-[#22A45A]/50]="round.winCents > 0"
                  [class.bg-[#0B1729]]="round.winCents === 0"
                  [class.border-[#203653]]="round.winCents === 0"
                >
                  <div class="text-sm font-bold text-white">{{ round.summary }}</div>
                  <div class="text-xs font-mono" [class.text-[#22A45A]]="round.winCents > 0" [class.text-[#AAB5C6]]="round.winCents === 0">
                    {{ round.winCents > 0 ? 'Won ' + money(round.winCents) : 'No win this round' }}
                  </div>
                </div>
              }

              @if (roundError()) {
                <div class="p-2.5 rounded-lg bg-[#E50926]/15 border border-[#E50926]/40 text-xs text-red-200">
                  {{ roundError() }}
                </div>
              }

              <button
                type="button"
                [disabled]="playingRound()"
                (click)="playRound()"
                class="w-full py-3 rounded-lg bg-[#E50926] hover:bg-[#c80720] disabled:opacity-50 text-white font-bold text-sm transition-colors flex items-center justify-center gap-2 cursor-pointer"
              >
                <mat-icon class="!text-lg">casino</mat-icon>
                <span>{{ playingRound() ? 'Dealing Sandbox Round...' : 'Play Sandbox Round (' + money(roundWagerCents()) + ')' }}</span>
              </button>
            </div>
          </div>
        </div>
      }
    </div>
  `,
})
export class CasinoPage implements OnInit {
  readonly mode = input<'CASINO' | 'LIVE_CASINO' | 'POKER'>('CASINO');
  readonly auth = inject(AuthStore);
  private readonly http = inject(HttpClient);
  private readonly route = inject(ActivatedRoute);

  readonly games = signal<CasinoGameRecord[]>([]);
  readonly jurisdiction = signal<JurisdictionRule | null>(null);
  readonly activeCategory = signal<string>('ALL');

  readonly activeSession = signal<{sessionId: string; game: CasinoGameRecord} | null>(null);
  readonly roundWagerCents = signal<number>(500);
  readonly gameChoice = signal<string>('RED');
  readonly playingRound = signal(false);
  readonly roundError = signal<string | null>(null);
  readonly lastRound = signal<{summary: string; winCents: number} | null>(null);

  readonly categories = [
    {key: 'ALL', label: 'All Games'},
    {key: 'BLACKJACK', label: 'Blackjack'},
    {key: 'ROULETTE', label: 'Roulette'},
    {key: 'SLOTS', label: 'Slots'},
    {key: 'BACCARAT', label: 'Baccarat'},
    {key: 'VIDEO_POKER', label: 'Video Poker'},
    {key: 'LIVE_CASINO', label: 'Live Casino'},
    {key: 'POKER', label: 'Poker'},
  ];

  readonly filteredGames = computed(() => {
    const m = this.mode();
    const cat = this.activeCategory();
    return this.games().filter((g) => {
      if (m === 'LIVE_CASINO' && g.category !== 'LIVE_CASINO') return false;
      if (m === 'POKER' && g.category !== 'POKER' && g.category !== 'VIDEO_POKER') return false;
      if (cat !== 'ALL' && g.category !== cat) return false;
      return true;
    });
  });

  async ngOnInit() {
    const res = await firstValueFrom(
      this.http.get<{games: CasinoGameRecord[]; jurisdiction: JurisdictionRule}>(
        `/api/casino/games?state=${this.auth.selectedState()}`,
      ),
    );
    this.games.set(res.games);
    this.jurisdiction.set(res.jurisdiction);

    const launchId = this.route.snapshot.queryParamMap.get('launch');
    if (launchId) {
      const target = res.games.find((g) => g.id === launchId);
      if (target && this.auth.isAuthenticated()) {
        this.launchGame(target);
      }
    }
  }

  async launchGame(game: CasinoGameRecord) {
    if (!this.auth.isAuthenticated()) {
      this.auth.authModalMode.set('LOGIN');
      this.auth.showToast('Log in to launch a sandbox casino session.', 'info');
      return;
    }
    this.roundError.set(null);
    this.lastRound.set(null);
    this.gameChoice.set(game.category === 'BACCARAT' ? 'BANKER' : 'RED');
    this.roundWagerCents.set(Math.max(game.minBetCents, 500));
    try {
      const res = await firstValueFrom(
        this.http.post<{session: {id: string}; game: CasinoGameRecord; wallet: WalletRecord}>(
          '/api/casino/sessions/launch',
          {gameId: game.id},
          {headers: this.auth.authHeaders()},
        ),
      );
      this.activeSession.set({sessionId: res.session.id, game: res.game});
      this.auth.updateWallet(res.wallet);
    } catch (err: unknown) {
      const msg = (err as {error?: {error?: string}})?.error?.error || 'Unable to launch game.';
      this.auth.showToast(msg, 'error');
    }
  }

  async playRound() {
    const sess = this.activeSession();
    if (!sess) return;
    this.playingRound.set(true);
    this.roundError.set(null);
    try {
      const res = await firstValueFrom(
        this.http.post<{round: {summary: string; winCents: number}; wallet: WalletRecord}>(
          `/api/casino/sessions/${sess.sessionId}/play`,
          {wagerCents: this.roundWagerCents(), choice: this.gameChoice()},
          {headers: this.auth.authHeaders()},
        ),
      );
      this.lastRound.set(res.round);
      this.auth.updateWallet(res.wallet);
    } catch (err: unknown) {
      this.roundError.set((err as {error?: {error?: string}})?.error?.error || 'Round failed.');
    } finally {
      this.playingRound.set(false);
    }
  }

  closeSession() {
    this.activeSession.set(null);
  }

  money(cents: number) {
    return formatMoney(cents);
  }
}
