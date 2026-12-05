import {ChangeDetectionStrategy, Component, computed, inject, input, signal} from '@angular/core';
import {RouterLink} from '@angular/router';
import {MatIconModule} from '@angular/material/icon';
import {SportsbookStore} from '../services/sportsbook-store';
import {AuthStore} from '../services/auth-store';
import {EventRecord, MarketRecord, SelectionRecord, formatOdds} from '../models/betamerica.models';

@Component({
  selector: 'app-sportsbook-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, MatIconModule],
  template: `
    <div class="space-y-4">
      <!-- Page Header & League Filter Bar -->
      <div class="bg-[#0E1C33] border border-[#203653] rounded-xl p-4 space-y-3">
        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h1 class="font-display font-bold text-2xl uppercase tracking-wide text-white">
              {{ pageTitle() }}
            </h1>
            <p class="text-xs text-[#AAB5C6]">
              Authorized competitions for {{ store.jurisdiction()?.stateName || auth.selectedState() }} · Sandbox Demonstration Odds
            </p>
          </div>
          <div class="flex items-center gap-1.5 bg-[#0B1729] p-1 rounded-lg border border-[#203653]">
            @for (tab of ['ALL', 'LIVE', 'UPCOMING']; track tab) {
              <button
                type="button"
                (click)="statusFilter.set(tab)"
                class="px-3 py-1 rounded-md text-xs font-semibold transition-colors cursor-pointer"
                [class.bg-[#1769D2]]="statusFilter() === tab"
                [class.text-white]="statusFilter() === tab"
                [class.text-[#AAB5C6]]="statusFilter() !== tab"
              >
                {{ tab }}
              </button>
            }
          </div>
        </div>

        <!-- Sport Quick Pills -->
        <div class="flex items-center gap-2 overflow-x-auto pb-1">
          <a
            routerLink="/sports"
            class="px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 border transition-colors"
            [class.bg-[#1769D2]]="!sportSlug()"
            [class.border-[#1769D2]]="!sportSlug()"
            [class.text-white]="!sportSlug()"
            [class.bg-[#0B1729]]="!!sportSlug()"
            [class.border-[#203653]]="!!sportSlug()"
            [class.text-[#AAB5C6]]="!!sportSlug()"
          >
            All Sports
          </a>
          @for (sp of store.sports(); track sp.id) {
            <a
              [routerLink]="['/sports', sp.slug]"
              class="px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 border transition-colors flex items-center gap-1.5"
              [class.bg-[#1769D2]]="sportSlug() === sp.slug"
              [class.border-[#1769D2]]="sportSlug() === sp.slug"
              [class.text-white]="sportSlug() === sp.slug"
              [class.bg-[#0B1729]]="sportSlug() !== sp.slug"
              [class.border-[#203653]]="sportSlug() !== sp.slug"
              [class.text-[#AAB5C6]]="sportSlug() !== sp.slug"
            >
              <mat-icon class="!text-sm !w-4 !h-4">{{ sp.icon }}</mat-icon>
              <span>{{ sp.name }}</span>
            </a>
          }
        </div>
      </div>

      @if (!store.jurisdiction()?.sportsbookEnabled) {
        <div class="p-6 rounded-xl bg-[#2B0C14] border border-[#E50926]/50 text-center space-y-2">
          <mat-icon class="!text-3xl text-[#E50926]">location_off</mat-icon>
          <h2 class="font-display font-bold text-xl text-white">Sportsbook Unavailable in {{ auth.selectedState() }}</h2>
          <p class="text-xs text-red-200 max-w-md mx-auto">
            Online sportsbook wagering is restricted in {{ store.jurisdiction()?.stateName }}. Switch to an eligible sandbox state (NJ, PA, MI, NY, IL, CO, NV) in the header.
          </p>
        </div>
      } @else if (filteredEvents().length === 0) {
        <div class="p-8 rounded-xl bg-[#0E1C33] border border-[#203653] text-center text-sm text-[#AAB5C6]">
          No events match this filter right now.
        </div>
      } @else {
        <div class="space-y-3">
          @for (ev of filteredEvents(); track ev.id) {
            <div class="bg-[#0E1C33] border border-[#203653] rounded-xl overflow-hidden">
              <div class="px-4 py-2.5 bg-[#0B1729] border-b border-[#203653] flex items-center justify-between text-xs">
                <div class="flex items-center gap-2">
                  @if (ev.status === 'LIVE') {
                    <span class="px-1.5 py-0.5 rounded bg-[#E50926] text-[10px] font-bold text-white">LIVE</span>
                  }
                  <span class="font-semibold text-white">{{ ev.competitionName }}</span>
                  <span class="text-[#AAB5C6]">· {{ ev.clock }}</span>
                </div>
                <a [routerLink]="['/event', ev.id]" class="text-[#1769D2] hover:underline font-medium">
                  All Markets ({{ ev.markets.length }})
                </a>
              </div>

              <div class="p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <a [routerLink]="['/event', ev.id]" class="space-y-1.5 min-w-0 flex-1 group">
                  <div class="flex items-center justify-between max-w-sm">
                    <span class="text-sm font-semibold text-white group-hover:text-[#93C5FD] transition-colors">{{ ev.homeTeam }}</span>
                    @if (ev.status === 'LIVE') {
                      <span class="font-mono font-bold tabular-nums text-white">{{ ev.scoreHome }}</span>
                    }
                  </div>
                  <div class="flex items-center justify-between max-w-sm">
                    <span class="text-sm font-semibold text-white group-hover:text-[#93C5FD] transition-colors">{{ ev.awayTeam }}</span>
                    @if (ev.status === 'LIVE') {
                      <span class="font-mono font-bold tabular-nums text-white">{{ ev.scoreAway }}</span>
                    }
                  </div>
                  <div class="text-[11px] text-[#AAB5C6]">{{ ev.venue }}</div>
                </a>

                <div class="flex flex-wrap items-center gap-3">
                  @for (mkt of ev.markets.slice(0, 2); track mkt.id) {
                    <div class="space-y-1">
                      <div class="text-[10px] uppercase tracking-wider text-[#AAB5C6]">{{ mkt.name }}</div>
                      <div class="flex items-center gap-1.5">
                        @for (sel of mkt.selections; track sel.id) {
                          <button
                            type="button"
                            [disabled]="mkt.status !== 'OPEN' || sel.status !== 'OPEN'"
                            (click)="toggle(ev, mkt, sel)"
                            class="px-3 py-1.5 rounded-md text-xs font-mono font-bold tabular-nums transition-colors cursor-pointer disabled:opacity-45"
                            [class.bg-[#1769D2]]="isSelected(sel.id)"
                            [class.text-white]="isSelected(sel.id)"
                            [class.bg-[#203653]]="!isSelected(sel.id)"
                            [class.hover:bg-[#2A476E]]="!isSelected(sel.id)"
                          >
                            <span class="text-[10px] font-sans font-normal text-[#AAB5C6] mr-1">{{ sel.shortName }}</span>
                            <span>{{ sel.status === 'OPEN' && mkt.status === 'OPEN' ? fmtOdds(sel) : 'SUSP' }}</span>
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
      }
    </div>
  `,
})
export class SportsbookPage {
  readonly store = inject(SportsbookStore);
  readonly auth = inject(AuthStore);
  readonly sportSlug = input<string>();

  readonly statusFilter = signal<string>('ALL');

  readonly pageTitle = computed(() => {
    const slug = this.sportSlug();
    if (!slug) {
      return 'ALL SPORTSBOOK MARKETS';
    }
    const found = this.store.sports().find((s) => s.slug === slug);
    return found ? `${found.name} Betting` : 'Sportsbook';
  });

  readonly filteredEvents = computed(() => {
    const slug = this.sportSlug();
    const st = this.statusFilter();
    return this.store.events().filter((e) => {
      if (slug && e.sportSlug !== slug) return false;
      if (st === 'LIVE' && e.status !== 'LIVE' && e.status !== 'SUSPENDED') return false;
      if (st === 'UPCOMING' && e.status !== 'UPCOMING') return false;
      return true;
    });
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
