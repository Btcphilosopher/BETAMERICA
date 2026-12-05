import {ChangeDetectionStrategy, Component, inject, signal} from '@angular/core';
import {HttpClient} from '@angular/common/http';
import {Router} from '@angular/router';
import {MatIconModule} from '@angular/material/icon';
import {firstValueFrom} from 'rxjs';
import {AuthStore} from '../services/auth-store';
import {CasinoGameRecord, EventRecord, PromotionRecord, SportRecord} from '../models/betamerica.models';

@Component({
  selector: 'app-search-modal',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatIconModule],
  template: `
    @if (auth.searchModalOpen()) {
      <div
        class="fixed inset-0 z-50 flex items-start justify-center bg-black/75 backdrop-blur-sm p-4 pt-16"
        role="dialog"
        aria-modal="true"
      >
        <div class="w-full max-w-2xl bg-[#0E1C33] border border-[#203653] rounded-2xl overflow-hidden shadow-xl">
          <div class="flex items-center gap-3 px-4 py-3 bg-[#0B1729] border-b border-[#203653]">
            <mat-icon class="text-[#AAB5C6]">search</mat-icon>
            <input
              type="text"
              [value]="query()"
              (input)="onSearchInput($event)"
              placeholder="Search teams, leagues, events, casino games, or promotions..."
              class="flex-1 bg-transparent text-sm text-white placeholder-[#AAB5C6] focus:outline-none"
            />
            <button
              type="button"
              (click)="close()"
              aria-label="Close search"
              class="text-[#AAB5C6] hover:text-white cursor-pointer"
            >
              <mat-icon>close</mat-icon>
            </button>
          </div>

          <!-- Category Filter Bar -->
          <div class="flex items-center gap-2 px-4 py-2.5 border-b border-[#203653] bg-[#0B1729]/50 overflow-x-auto">
            @for (cat of categories; track cat.key) {
              <button
                type="button"
                (click)="setCategory(cat.key)"
                class="px-3 py-1 rounded-md text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer"
                [class.bg-[#1769D2]]="category() === cat.key"
                [class.text-white]="category() === cat.key"
                [class.bg-[#12213A]]="category() !== cat.key"
                [class.text-[#AAB5C6]]="category() !== cat.key"
              >
                {{ cat.label }}
              </button>
            }
          </div>

          <div class="p-4 max-h-[60vh] overflow-y-auto space-y-4">
            @if (!query()) {
              <div>
                <p class="text-xs font-semibold uppercase tracking-wider text-[#AAB5C6] mb-2">Quick Suggestions</p>
                <div class="flex flex-wrap gap-2">
                  @for (term of recentSearches(); track term) {
                    <button
                      type="button"
                      (click)="runQuickSearch(term)"
                      class="px-3 py-1.5 rounded-lg bg-[#12213A] hover:bg-[#203653] border border-[#203653] text-xs text-white transition-colors cursor-pointer"
                    >
                      {{ term }}
                    </button>
                  }
                </div>
              </div>
            } @else if (searching()) {
              <p class="text-xs text-[#AAB5C6] py-6 text-center">Searching BETAMERICA catalog...</p>
            } @else {
              @if (results().events.length > 0) {
                <div class="space-y-2">
                  <p class="text-xs font-semibold uppercase tracking-wider text-[#AAB5C6]">Sporting Events</p>
                  @for (ev of results().events; track ev.id) {
                    <button
                      type="button"
                      (click)="go('/event/' + ev.id)"
                      class="w-full flex items-center justify-between px-3 py-2.5 rounded-lg bg-[#0B1729] hover:bg-[#12213A] border border-[#203653] text-left transition-colors cursor-pointer"
                    >
                      <div>
                        <div class="text-sm font-semibold text-white">{{ ev.homeTeam }} vs {{ ev.awayTeam }}</div>
                        <div class="text-xs text-[#AAB5C6]">{{ ev.sportName }} · {{ ev.competitionName }} · {{ ev.clock }}</div>
                      </div>
                      <span class="text-xs font-medium text-[#1769D2]">Open</span>
                    </button>
                  }
                </div>
              }

              @if (results().games.length > 0) {
                <div class="space-y-2">
                  <p class="text-xs font-semibold uppercase tracking-wider text-[#AAB5C6]">Casino Games</p>
                  @for (g of results().games; track g.id) {
                    <button
                      type="button"
                      (click)="go('/casino')"
                      class="w-full flex items-center justify-between px-3 py-2.5 rounded-lg bg-[#0B1729] hover:bg-[#12213A] border border-[#203653] text-left transition-colors cursor-pointer"
                    >
                      <div>
                        <div class="text-sm font-semibold text-white">{{ g.title }}</div>
                        <div class="text-xs text-[#AAB5C6]">{{ g.category }} · RTP {{ g.rtpPercent }}%</div>
                      </div>
                      <span class="text-xs font-medium text-[#E50926]">Play Demo</span>
                    </button>
                  }
                </div>
              }

              @if (results().sports.length > 0) {
                <div class="space-y-2">
                  <p class="text-xs font-semibold uppercase tracking-wider text-[#AAB5C6]">Sports</p>
                  @for (s of results().sports; track s.id) {
                    <button
                      type="button"
                      (click)="go('/sports/' + s.slug)"
                      class="w-full flex items-center justify-between px-3 py-2 rounded-lg bg-[#0B1729] hover:bg-[#12213A] border border-[#203653] text-left transition-colors cursor-pointer"
                    >
                      <span class="text-sm font-medium text-white">{{ s.name }}</span>
                      <mat-icon class="!text-base text-[#AAB5C6]">chevron_right</mat-icon>
                    </button>
                  }
                </div>
              }

              @if (results().promotions.length > 0) {
                <div class="space-y-2">
                  <p class="text-xs font-semibold uppercase tracking-wider text-[#AAB5C6]">Promotions</p>
                  @for (p of results().promotions; track p.id) {
                    <button
                      type="button"
                      (click)="go('/promotions')"
                      class="w-full flex items-center justify-between px-3 py-2 rounded-lg bg-[#0B1729] hover:bg-[#12213A] border border-[#203653] text-left transition-colors cursor-pointer"
                    >
                      <div>
                        <div class="text-sm font-medium text-white">{{ p.title }}</div>
                        <div class="text-xs text-[#AAB5C6]">Code: {{ p.code }}</div>
                      </div>
                      <span class="text-xs text-[#22A45A]">View Offer</span>
                    </button>
                  }
                </div>
              }

              @if (results().events.length === 0 && results().games.length === 0 && results().sports.length === 0 && results().promotions.length === 0) {
                <p class="text-xs text-[#AAB5C6] py-6 text-center">No matching events, casino games, or promotions found.</p>
              }
            }
          </div>
        </div>
      </div>
    }
  `,
})
export class SearchModal {
  readonly auth = inject(AuthStore);
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);

  readonly query = signal('');
  readonly category = signal('ALL');
  readonly searching = signal(false);
  readonly recentSearches = signal<string[]>([
    'Chiefs',
    'Lakers',
    'Real Madrid',
    'Blackjack',
    'Yankees',
    'Welcome Bonus',
  ]);
  readonly results = signal<{
    sports: SportRecord[];
    events: EventRecord[];
    games: CasinoGameRecord[];
    promotions: PromotionRecord[];
  }>({sports: [], events: [], games: [], promotions: []});

  readonly categories = [
    {key: 'ALL', label: 'All'},
    {key: 'EVENTS', label: 'Events & Markets'},
    {key: 'SPORTS', label: 'Sports'},
    {key: 'CASINO', label: 'Casino'},
    {key: 'PROMOTIONS', label: 'Promotions'},
  ];

  private debounceTimer: ReturnType<typeof setTimeout> | null = null;

  close() {
    this.auth.searchModalOpen.set(false);
  }

  setCategory(cat: string) {
    this.category.set(cat);
    if (this.query()) {
      this.executeSearch(this.query());
    }
  }

  runQuickSearch(term: string) {
    this.query.set(term);
    this.executeSearch(term);
  }

  onSearchInput(ev: Event) {
    const val = (ev.target as HTMLInputElement).value;
    this.query.set(val);
    if (this.debounceTimer) {
      clearTimeout(this.debounceTimer);
    }
    this.debounceTimer = setTimeout(() => this.executeSearch(val), 180);
  }

  async executeSearch(q: string) {
    const trimmed = q.trim();
    if (!trimmed) {
      this.results.set({sports: [], events: [], games: [], promotions: []});
      return;
    }
    this.searching.set(true);
    try {
      const res = await firstValueFrom(
        this.http.get<{
          sports: SportRecord[];
          events: EventRecord[];
          games: CasinoGameRecord[];
          promotions: PromotionRecord[];
        }>(`/api/search?q=${encodeURIComponent(trimmed)}&category=${encodeURIComponent(this.category())}`),
      );
      this.results.set(res);
      if (!this.recentSearches().includes(trimmed)) {
        this.recentSearches.update((list) => [trimmed, ...list].slice(0, 6));
      }
    } finally {
      this.searching.set(false);
    }
  }

  go(path: string) {
    this.close();
    this.router.navigateByUrl(path);
  }
}
