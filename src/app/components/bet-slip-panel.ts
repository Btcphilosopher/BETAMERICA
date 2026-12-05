import {ChangeDetectionStrategy, Component, computed, inject} from '@angular/core';
import {RouterLink} from '@angular/router';
import {MatIconModule} from '@angular/material/icon';
import {SportsbookStore} from '../services/sportsbook-store';
import {AuthStore} from '../services/auth-store';
import {formatAmerican, formatMoney, formatOdds} from '../models/betamerica.models';

@Component({
  selector: 'app-bet-slip-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatIconModule, RouterLink],
  template: `
    <div class="bg-[#0E1C33] border border-[#203653] rounded-xl overflow-hidden shadow-sm">
      <!-- Header -->
      <div class="flex items-center justify-between px-4 py-3 border-b border-[#203653] bg-[#0B1729]">
        <div class="flex items-center gap-2">
          <h2 class="font-display font-bold text-base tracking-wide uppercase text-white">BET SLIP</h2>
          @if (store.slipSelections().length > 0) {
            <span class="px-1.5 py-0.5 text-[11px] font-mono font-semibold bg-[#1769D2] text-white rounded">
              {{ store.slipSelections().length }}
            </span>
          }
        </div>
        @if (store.slipSelections().length > 0) {
          <button
            type="button"
            (click)="store.clearSlip()"
            class="text-xs text-[#AAB5C6] hover:text-white transition-colors flex items-center gap-1 cursor-pointer"
          >
            <mat-icon class="!text-sm !w-3.5 !h-3.5">delete_outline</mat-icon>
            <span>Clear</span>
          </button>
        }
      </div>

      <!-- Bet Type Tabs -->
      <div class="grid grid-cols-3 border-b border-[#203653] bg-[#0B1729]/60">
        <button
          type="button"
          (click)="setBetType('SINGLE')"
          [class]="tabClass('SINGLE')"
        >
          Single
        </button>
        <button
          type="button"
          (click)="setBetType('PARLAY')"
          [disabled]="store.slipSelections().length < 2"
          [class]="tabClass('PARLAY')"
        >
          Combo
        </button>
        <button
          type="button"
          (click)="setBetType('SYSTEM')"
          [disabled]="store.slipSelections().length < 3"
          [class]="tabClass('SYSTEM')"
        >
          System
        </button>
      </div>

      <!-- Body -->
      <div class="p-4 space-y-3">
        @if (store.lastBetReceipt(); as receipt) {
          <div class="rounded-lg bg-[#0B1729] border border-[#22A45A]/60 p-3.5 space-y-2">
            <div class="flex items-center justify-between">
              <span class="inline-flex items-center gap-1.5 text-xs font-semibold text-[#22A45A]">
                <mat-icon class="!text-base !w-4 !h-4">check_circle</mat-icon>
                SANDBOX BET ACCEPTED
              </span>
              <span class="text-[11px] font-mono text-[#AAB5C6]">{{ receipt.id }}</span>
            </div>
            <div class="text-xs text-slate-300 space-y-1">
              @for (sel of receipt.selections; track sel.selectionId) {
                <div class="flex justify-between gap-2">
                  <span class="truncate">{{ sel.selectionName }}</span>
                  <span class="font-mono tabular-nums text-white">{{ formatAm(sel.acceptedAmericanOdds) }}</span>
                </div>
              }
            </div>
            <div class="pt-2 border-t border-[#203653] flex justify-between text-xs">
              <span class="text-[#AAB5C6]">Stake: <strong class="text-white tabular-nums">{{ money(receipt.stakeCents) }}</strong></span>
              <span class="text-[#AAB5C6]">To Return: <strong class="text-[#22A45A] tabular-nums">{{ money(receipt.potentialPayoutCents) }}</strong></span>
            </div>
            <a
              routerLink="/account"
              class="block text-center text-xs font-medium text-[#1769D2] hover:underline pt-1"
            >
              View in My Bets History
            </a>
          </div>
        }

        @if (store.slipSelections().length === 0) {
          <div class="py-6 text-center space-y-2">
            <mat-icon class="!text-3xl text-[#2E486B]">receipt_long</mat-icon>
            <p class="text-xs text-[#AAB5C6]">Click any odds button to add a selection to your bet slip.</p>
          </div>
        } @else {
          <!-- Selections List -->
          <div class="space-y-2.5 max-h-64 overflow-y-auto pr-0.5">
            @for (item of store.slipSelections(); track item.selectionId) {
              @let liveSel = findLiveSelection(item.eventId, item.marketId, item.selectionId);
              @let isSuspended = !liveSel || liveSel.status !== 'OPEN';
              @let priceChanged = liveSel && liveSel.americanOdds !== item.acceptedAmericanOdds;
              <div class="rounded-lg bg-[#0B1729] border border-[#203653] p-3 space-y-1.5">
                <div class="flex items-start justify-between gap-2">
                  <div class="min-w-0">
                    <div class="text-sm font-semibold text-white truncate">{{ item.selectionName }}</div>
                    <div class="text-xs text-[#AAB5C6] truncate">{{ item.marketName }}</div>
                    <div class="text-[11px] text-slate-400 truncate">{{ item.eventTitle }}</div>
                  </div>
                  <div class="flex items-center gap-2 shrink-0">
                    <span class="font-mono text-sm font-bold tabular-nums text-white">
                      {{ liveSel ? fmtOdds(liveSel) : formatAm(item.acceptedAmericanOdds) }}
                    </span>
                    <button
                      type="button"
                      (click)="store.removeSelection(item.selectionId)"
                      aria-label="Remove selection"
                      class="text-slate-400 hover:text-white transition-colors cursor-pointer"
                    >
                      <mat-icon class="!text-base !w-4 !h-4">close</mat-icon>
                    </button>
                  </div>
                </div>
                @if (isSuspended) {
                  <div class="text-[11px] font-medium text-[#E50926] flex items-center gap-1">
                    <mat-icon class="!text-xs !w-3.5 !h-3.5">pause_circle</mat-icon>
                    <span>Market suspended</span>
                  </div>
                } @else if (priceChanged) {
                  <div class="text-[11px] font-medium text-amber-400 flex items-center justify-between gap-2">
                    <span>Odds updated from {{ formatAm(item.acceptedAmericanOdds) }}</span>
                    <button
                      type="button"
                      (click)="store.acceptOddsChanges()"
                      class="underline hover:text-amber-300 cursor-pointer"
                    >
                      Accept
                    </button>
                  </div>
                }
              </div>
            }
          </div>

          @if (store.betType() === 'SYSTEM' && store.slipSelections().length >= 3) {
            <div class="flex items-center justify-between text-xs bg-[#0B1729] border border-[#203653] rounded-lg px-3 py-2">
              <span class="text-[#AAB5C6]">System Combination</span>
              <select
                [value]="store.systemSize()"
                (change)="onSystemSizeChange($event)"
                class="bg-[#12213A] text-white text-xs rounded px-2 py-1 border border-[#203653] focus:outline-none focus:border-[#1769D2]"
              >
                @for (sz of systemSizes(); track sz) {
                  <option [value]="sz">{{ sz }} of {{ store.slipSelections().length }}</option>
                }
              </select>
            </div>
          }

          <!-- Stake Entry -->
          <div class="space-y-2 pt-1">
            <div class="relative">
              <span class="absolute left-3 top-1/2 -translate-y-1/2 text-sm text-[#AAB5C6] font-mono">$</span>
              <input
                type="number"
                min="1"
                max="10000"
                step="1"
                aria-label="Wager stake in USD"
                [value]="store.stakeDollars()"
                (input)="onStakeInput($event)"
                class="w-full bg-[#0B1729] border border-[#203653] focus:border-[#1769D2] rounded-lg pl-7 pr-3 py-2.5 text-sm font-mono font-semibold tabular-nums text-white focus:outline-none"
              />
            </div>
            <div class="grid grid-cols-4 gap-1.5">
              @for (preset of [10, 25, 50, 100]; track preset) {
                <button
                  type="button"
                  (click)="store.stakeDollars.set(preset)"
                  class="py-1 text-xs font-mono tabular-nums rounded bg-[#12213A] hover:bg-[#203653] text-slate-200 border border-[#203653] transition-colors cursor-pointer"
                >
                  \${{ preset }}
                </button>
              }
            </div>
          </div>

          <!-- Payout Summary -->
          <div class="space-y-1 pt-1 text-xs">
            @if (store.betType() !== 'SINGLE' && store.slipSelections().length > 1) {
              <div class="flex justify-between text-[#AAB5C6]">
                <span>Combined Odds</span>
                <span class="font-mono tabular-nums text-white">{{ formatAm(store.payoutSummary().combinedAmerican) }}</span>
              </div>
            }
            <div class="flex items-center justify-between">
              <span class="text-[#AAB5C6]">Total Return: <strong class="text-white tabular-nums">{{ money(store.payoutSummary().totalReturnCents) }}</strong></span>
              <span class="text-[#AAB5C6]">Win: <strong class="text-white tabular-nums font-mono">{{ money(store.payoutSummary().profitCents) }}</strong></span>
            </div>
          </div>

          <!-- Odds Acceptance Policy -->
          <div class="flex items-center justify-between text-[11px] text-[#AAB5C6]">
            <span>Odds changes</span>
            <select
              [value]="store.oddsPolicy()"
              (change)="onPolicyChange($event)"
              aria-label="Odds acceptance policy"
              class="bg-[#0B1729] border border-[#203653] rounded px-2 py-1 text-[11px] text-white focus:outline-none"
            >
              <option value="HIGHER">Accept higher</option>
              <option value="ANY">Accept any</option>
              <option value="NONE">Require confirm</option>
            </select>
          </div>

          <!-- Validation Errors -->
          @if (store.hasCorrelatedError()) {
            <div class="p-2.5 rounded-lg bg-[#E50926]/15 border border-[#E50926]/40 text-xs text-red-200">
              Correlated picks from the same event cannot be combined in Parlay/System mode.
            </div>
          }
          @if (store.hasSuspendedSelection()) {
            <div class="p-2.5 rounded-lg bg-amber-500/15 border border-amber-500/40 text-xs text-amber-200">
              One or more selections are suspended or the live feed is disconnected.
            </div>
          }
          @if (store.slipError()) {
            <div class="p-2.5 rounded-lg bg-[#E50926]/15 border border-[#E50926]/40 text-xs text-red-200">
              {{ store.slipError() }}
            </div>
          }

          <!-- Place Bet CTA -->
          <button
            type="button"
            [disabled]="store.placingBet() || store.hasCorrelatedError() || store.hasSuspendedSelection() || store.stakeCents() < 100"
            (click)="store.placeBet()"
            class="w-full py-2.5 px-4 rounded-lg bg-[#E50926] hover:bg-[#c80720] disabled:opacity-50 disabled:cursor-not-allowed text-white font-semibold text-sm transition-colors flex items-center justify-center gap-2 cursor-pointer"
          >
            <mat-icon class="!text-base !w-4 !h-4">verified_user</mat-icon>
            <span>{{ store.placingBet() ? 'Placing Sandbox Bet...' : 'Place Bet' }}</span>
          </button>

          <p class="text-[10px] text-center text-[#AAB5C6]">
            Sandbox Mode · {{ auth.selectedState() }} Ruleset · Server-validated odds
          </p>
        }
      </div>
    </div>
  `,
})
export class BetSlipPanel {
  readonly store = inject(SportsbookStore);
  readonly auth = inject(AuthStore);

  readonly systemSizes = computed(() => {
    const len = this.store.slipSelections().length;
    const out: number[] = [];
    for (let i = 2; i < len; i++) {
      out.push(i);
    }
    return out.length > 0 ? out : [2];
  });

  tabClass(mode: 'SINGLE' | 'PARLAY' | 'SYSTEM'): string {
    const active = this.store.betType() === mode;
    return `py-2.5 text-xs font-semibold transition-colors border-b-2 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
      active
        ? 'text-white border-[#1769D2] bg-[#12213A]/70'
        : 'text-[#AAB5C6] border-transparent hover:text-white'
    }`;
  }

  setBetType(mode: 'SINGLE' | 'PARLAY' | 'SYSTEM') {
    this.store.betType.set(mode);
    this.store.slipError.set(null);
  }

  onStakeInput(ev: Event) {
    const val = Number((ev.target as HTMLInputElement).value);
    this.store.stakeDollars.set(Number.isFinite(val) ? val : 0);
  }

  onSystemSizeChange(ev: Event) {
    const val = Number((ev.target as HTMLSelectElement).value);
    this.store.systemSize.set(val);
  }

  onPolicyChange(ev: Event) {
    const val = (ev.target as HTMLSelectElement).value as 'NONE' | 'HIGHER' | 'ANY';
    this.store.oddsPolicy.set(val);
  }

  findLiveSelection(eventId: string, marketId: string, selectionId: string) {
    const ev = this.store.events().find((e) => e.id === eventId);
    const mkt = ev?.markets.find((m) => m.id === marketId);
    return mkt?.selections.find((s) => s.id === selectionId);
  }

  fmtOdds(sel: {americanOdds: number; decimalOdds: number; fractionalOdds: string}) {
    return formatOdds(sel, this.auth.oddsFormat());
  }

  formatAm(am: number) {
    return formatAmerican(am);
  }

  money(cents: number) {
    return formatMoney(cents);
  }
}
