import {ChangeDetectionStrategy, Component, OnInit, computed, inject, input, signal} from '@angular/core';
import {HttpClient} from '@angular/common/http';
import {RouterLink} from '@angular/router';
import {MatIconModule} from '@angular/material/icon';
import {firstValueFrom} from 'rxjs';
import {SportsbookStore} from '../services/sportsbook-store';
import {AuthStore} from '../services/auth-store';
import {EventRecord, MarketRecord, SelectionRecord, formatOdds} from '../models/betamerica.models';

@Component({
  selector: 'app-event-detail-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, MatIconModule],
  template: `
    @if (activeEvent(); as ev) {
      <div class="space-y-4">
        <a routerLink="/sports" class="inline-flex items-center gap-1 text-xs text-[#AAB5C6] hover:text-white">
          <mat-icon class="!text-sm !w-4 !h-4">arrow_back</mat-icon>
          <span>Back to Sportsbook</span>
        </a>

        <!-- Scoreboard Header -->
        <section class="bg-gradient-to-br from-[#0E2448] to-[#0B1729] border border-[#203653] rounded-xl p-5 space-y-4">
          <div class="flex items-center justify-between text-xs text-[#AAB5C6]">
            <span>{{ ev.sportName }} · {{ ev.competitionName }} · {{ ev.venue }}</span>
            <span class="font-mono font-semibold text-[#22A45A]">{{ ev.status }} · {{ ev.clock }}</span>
          </div>

          <div class="grid grid-cols-3 items-center text-center gap-4 py-2">
            <div>
              <div class="font-display font-bold text-xl sm:text-2xl text-white">{{ ev.homeTeam }}</div>
              <div class="text-xs font-mono text-[#AAB5C6]">{{ ev.homeAbbr }}</div>
            </div>
            <div>
              @if (ev.scoreDetail) {
                <div class="font-mono font-bold text-lg sm:text-2xl tabular-nums text-white">{{ ev.scoreDetail }}</div>
              } @else {
                <div class="font-mono font-extrabold text-3xl sm:text-4xl tabular-nums text-white">
                  {{ ev.scoreHome }} : {{ ev.scoreAway }}
                </div>
              }
            </div>
            <div>
              <div class="font-display font-bold text-xl sm:text-2xl text-white">{{ ev.awayTeam }}</div>
              <div class="text-xs font-mono text-[#AAB5C6]">{{ ev.awayAbbr }}</div>
            </div>
          </div>

          @if (ev.stats.length > 0) {
            <div class="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-3 border-t border-[#203653]">
              @for (st of ev.stats; track st.label) {
                <div class="bg-[#07111F]/70 rounded-lg p-2.5 text-center">
                  <div class="text-[11px] text-[#AAB5C6]">{{ st.label }}</div>
                  <div class="font-mono text-xs font-bold tabular-nums text-white mt-0.5">
                    {{ st.home }} <span class="text-[#AAB5C6] font-normal">vs</span> {{ st.away }}
                  </div>
                </div>
              }
            </div>
          }
        </section>

        <!-- Market Category Tabs -->
        <div class="flex items-center gap-2 overflow-x-auto">
          @for (cat of ['ALL', 'MAIN', 'TOTALS', 'PLAYER_PROPS']; track cat) {
            <button
              type="button"
              (click)="categoryFilter.set(cat)"
              class="px-3.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors whitespace-nowrap cursor-pointer"
              [class.bg-[#1769D2]]="categoryFilter() === cat"
              [class.border-[#1769D2]]="categoryFilter() === cat"
              [class.text-white]="categoryFilter() === cat"
              [class.bg-[#0E1C33]]="categoryFilter() !== cat"
              [class.border-[#203653]]="categoryFilter() !== cat"
              [class.text-[#AAB5C6]]="categoryFilter() !== cat"
            >
              {{ cat.replace('_', ' ') }}
            </button>
          }
        </div>

        <!-- Markets List -->
        <div class="space-y-3">
          @for (mkt of filteredMarkets(); track mkt.id) {
            <div class="bg-[#0E1C33] border border-[#203653] rounded-xl p-4 space-y-3">
              <div class="flex items-center justify-between">
                <h2 class="text-sm font-bold text-white">{{ mkt.name }}</h2>
                <span class="text-[11px] font-mono text-[#AAB5C6]">
                  {{ mkt.status === 'OPEN' ? 'Open' : mkt.status }}
                </span>
              </div>
              <div class="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2">
                @for (sel of mkt.selections; track sel.id) {
                  <button
                    type="button"
                    [disabled]="mkt.status !== 'OPEN' || sel.status !== 'OPEN'"
                    (click)="toggle(ev, mkt, sel)"
                    class="px-3.5 py-2.5 rounded-lg flex items-center justify-between text-xs transition-colors cursor-pointer disabled:opacity-45"
                    [class.bg-[#1769D2]]="isSelected(sel.id)"
                    [class.text-white]="isSelected(sel.id)"
                    [class.bg-[#203653]]="!isSelected(sel.id)"
                    [class.hover:bg-[#2A476E]]="!isSelected(sel.id)"
                  >
                    <span class="font-medium text-white truncate">{{ sel.name }}</span>
                    <span class="font-mono font-bold tabular-nums ml-2">
                      {{ mkt.status === 'OPEN' && sel.status === 'OPEN' ? fmtOdds(sel) : 'SUSP' }}
                    </span>
                  </button>
                }
              </div>
            </div>
          }
        </div>
      </div>
    } @else {
      <div class="p-8 text-center text-sm text-[#AAB5C6]">Loading event markets...</div>
    }
  `,
})
export class EventDetailPage implements OnInit {
  readonly eventId = input.required<string>();
  private readonly store = inject(SportsbookStore);
  private readonly auth = inject(AuthStore);
  private readonly http = inject(HttpClient);

  private readonly fetchedEvent = signal<EventRecord | null>(null);
  readonly categoryFilter = signal('ALL');

  readonly activeEvent = computed(() => {
    const live = this.store.events().find((e) => e.id === this.eventId());
    return live ?? this.fetchedEvent();
  });

  readonly filteredMarkets = computed(() => {
    const ev = this.activeEvent();
    if (!ev) return [];
    const cat = this.categoryFilter();
    return ev.markets.filter((m) => cat === 'ALL' || m.category === cat);
  });

  async ngOnInit() {
    try {
      const res = await firstValueFrom(
        this.http.get<{event: EventRecord}>(`/api/sportsbook/events/${this.eventId()}`),
      );
      this.fetchedEvent.set(res.event);
    } catch {
      // handled by empty check
    }
  }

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
