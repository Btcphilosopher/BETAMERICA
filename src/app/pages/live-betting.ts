import {ChangeDetectionStrategy, Component, computed, inject, signal} from '@angular/core';
import {RouterLink} from '@angular/router';
import {MatIconModule} from '@angular/material/icon';
import {SportsbookStore} from '../services/sportsbook-store';
import {AuthStore} from '../services/auth-store';
import {EventRecord, MarketRecord, SelectionRecord, formatOdds} from '../models/betamerica.models';

@Component({
  selector: 'app-live-betting-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, MatIconModule],
  template: `
    <div class="space-y-4">
      <div class="bg-[#0E1C33] border border-[#203653] rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div class="flex items-center gap-2">
            <span
              class="w-2.5 h-2.5 rounded-full"
              [class.bg-[#E50926]]="store.feedHealth().status === 'CONNECTED'"
              [class.bg-amber-400]="store.feedHealth().status !== 'CONNECTED'"
            ></span>
            <h1 class="font-display font-bold text-2xl uppercase tracking-wide text-white">
              LIVE IN-PLAY CONSOLE
            </h1>
          </div>
          <p class="text-xs text-[#AAB5C6] mt-0.5">
            Provider: {{ store.feedHealth().providerName }} · Status: {{ store.feedHealth().status }} (SSE Real-Time Feed)
          </p>
        </div>

        <div class="flex items-center gap-1.5 flex-wrap">
          <button
            type="button"
            (click)="sportFilter.set('ALL')"
            class="px-3 py-1 rounded-md text-xs font-medium cursor-pointer"
            [class.bg-[#1769D2]]="sportFilter() === 'ALL'"
            [class.text-white]="sportFilter() === 'ALL'"
            [class.bg-[#0B1729]]="sportFilter() !== 'ALL'"
            [class.text-[#AAB5C6]]="sportFilter() !== 'ALL'"
          >
            All Live
          </button>
          @for (sp of liveSports(); track sp) {
            <button
              type="button"
              (click)="sportFilter.set(sp)"
              class="px-3 py-1 rounded-md text-xs font-medium capitalize cursor-pointer"
              [class.bg-[#1769D2]]="sportFilter() === sp"
              [class.text-white]="sportFilter() === sp"
              [class.bg-[#0B1729]]="sportFilter() !== sp"
              [class.text-[#AAB5C6]]="sportFilter() !== sp"
            >
              {{ sp }}
            </button>
          }
        </div>
      </div>

      @for (ev of filteredLiveEvents(); track ev.id) {
        <div class="bg-[#0E1C33] border border-[#203653] rounded-xl overflow-hidden">
          <div class="px-4 py-2.5 bg-[#0B1729] border-b border-[#203653] flex items-center justify-between text-xs">
            <div class="flex items-center gap-2">
              <span class="px-1.5 py-0.5 rounded bg-[#E50926] text-[10px] font-bold text-white">
                {{ ev.status }}
              </span>
              <span class="font-semibold text-white">{{ ev.competitionName }}</span>
              <span class="font-mono text-[#22A45A] font-semibold">{{ ev.clock }}</span>
            </div>
            <a [routerLink]="['/event', ev.id]" class="text-[#1769D2] hover:underline font-medium flex items-center gap-1">
              <span>Match Tracker &amp; Markets</span>
              <mat-icon class="!text-sm !w-4 !h-4">arrow_forward</mat-icon>
            </a>
          </div>

          <div class="p-4 space-y-4">
            <div class="flex items-center justify-between">
              <div class="space-y-1">
                <div class="text-base font-bold text-white">{{ ev.homeTeam }} vs {{ ev.awayTeam }}</div>
                <div class="text-xs text-[#AAB5C6]">{{ ev.venue }} · Feed {{ ev.providerEventId }}</div>
              </div>
              <div class="text-right font-mono tabular-nums">
                @if (ev.scoreDetail) {
                  <div class="text-lg font-bold text-white">{{ ev.scoreDetail }}</div>
                } @else {
                  <div class="text-2xl font-bold text-white">{{ ev.scoreHome }} - {{ ev.scoreAway }}</div>
                }
              </div>
            </div>

            <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
              @for (mkt of ev.markets; track mkt.id) {
                <div class="bg-[#0B1729] border border-[#203653] rounded-lg p-3 space-y-2">
                  <div class="flex items-center justify-between text-xs">
                    <span class="font-semibold text-white">{{ mkt.name }}</span>
                    @if (mkt.status !== 'OPEN') {
                      <span class="text-[#E50926] font-semibold">SUSPENDED</span>
                    }
                  </div>
                  <div class="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    @for (sel of mkt.selections; track sel.id) {
                      <button
                        type="button"
                        [disabled]="mkt.status !== 'OPEN' || sel.status !== 'OPEN'"
                        (click)="toggle(ev, mkt, sel)"
                        class="px-2.5 py-2 rounded-md text-xs flex items-center justify-between gap-2 transition-colors cursor-pointer disabled:opacity-45"
                        [class.bg-[#1769D2]]="isSelected(sel.id)"
                        [class.text-white]="isSelected(sel.id)"
                        [class.bg-[#203653]]="!isSelected(sel.id)"
                        [class.hover:bg-[#2A476E]]="!isSelected(sel.id)"
                      >
                        <span class="truncate text-slate-200">{{ sel.shortName }}</span>
                        <span class="font-mono font-bold tabular-nums">
                          {{ mkt.status === 'OPEN' && sel.status === 'OPEN' ? fmtOdds(sel) : 'SUSP' }}
                        </span>
                      </button>
                    }
                  </div>
                </div>
              }
            </div>
          </div>
        </div>
      }
    </div>
  `,
})
export class LiveBettingPage {
  readonly store = inject(SportsbookStore);
  readonly auth = inject(AuthStore);
  readonly sportFilter = signal('ALL');

  readonly liveSports = computed(() =>
    Array.from(new Set(this.store.liveEvents().map((e) => e.sportSlug))),
  );

  readonly filteredLiveEvents = computed(() => {
    const f = this.sportFilter();
    return this.store.liveEvents().filter((e) => f === 'ALL' || e.sportSlug === f);
  });

  isSelected(id: string) {
    return this.store.selectedSelectionIds().has(id);
  }

  fmtOdds(sel: SelectionRecord) {
    return formatOdds(sel, this.auth.oddsFormat());
  }

  toggle(ev: EventRecord, mkt: MarketRecord, sel: SelectionRecord) {
    this.store.toggleSelection(ev, mkt, sel);
  }
}
