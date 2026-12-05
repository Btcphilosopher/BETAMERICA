import {ChangeDetectionStrategy, Component, OnInit, computed, inject, signal} from '@angular/core';
import {HttpClient} from '@angular/common/http';
import {Router, RouterLink} from '@angular/router';
import {MatIconModule} from '@angular/material/icon';
import {firstValueFrom} from 'rxjs';
import {HeroCarousel} from '../components/hero-carousel';
import {CasinoCardArt} from '../components/casino-card-art';
import {SportsbookStore} from '../services/sportsbook-store';
import {AuthStore} from '../services/auth-store';
import {CasinoGameRecord, EventRecord, MarketRecord, SelectionRecord, formatOdds} from '../models/betamerica.models';

@Component({
  selector: 'app-home-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, MatIconModule, HeroCarousel, CasinoCardArt],
  template: `
    <div class="space-y-4">
      <!-- Main Hero Carousel -->
      <app-hero-carousel />

      <!-- LIVE BETTING Section matching reference image -->
      <section class="bg-[#0E1C33] border border-[#203653] rounded-xl overflow-hidden shadow-sm">
        <div class="flex items-center justify-between px-4 py-3 border-b border-[#203653] bg-[#0B1729]">
          <div class="flex items-center gap-2.5">
            <span
              class="w-2.5 h-2.5 rounded-full"
              [class.bg-[#E50926]]="store.feedHealth().status === 'CONNECTED'"
              [class.bg-amber-400]="store.feedHealth().status !== 'CONNECTED'"
            ></span>
            <h2 class="font-display font-bold text-base sm:text-lg tracking-wide uppercase text-white">
              LIVE BETTING
            </h2>
            <span class="text-[11px] text-[#AAB5C6] hidden sm:inline">
              · Sandbox Feed
            </span>
          </div>
          <a
            routerLink="/live"
            class="inline-flex items-center gap-1 text-xs font-medium text-[#AAB5C6] hover:text-white transition-colors"
          >
            <span>View All</span>
            <mat-icon class="!text-sm !w-4 !h-4">arrow_forward</mat-icon>
          </a>
        </div>

        @if (store.loading() && store.events().length === 0) {
          <div class="p-6 text-center text-xs text-[#AAB5C6]">Loading live markets...</div>
        } @else if (liveList().length === 0) {
          <div class="p-6 text-center text-xs text-[#AAB5C6]">
            No live events available in {{ auth.selectedState() }}.
          </div>
        } @else {
          <div class="divide-y divide-[#203653]">
            @for (ev of liveList(); track ev.id) {
              @let mainMarket = ev.markets[0];
              <div class="px-4 py-3 hover:bg-[#12213A]/60 transition-colors flex flex-col md:flex-row md:items-center justify-between gap-3">
                <!-- Left: Sport Icon + Teams + Score + Clock -->
                <div class="flex items-center justify-between md:justify-start gap-3 min-w-0 flex-1">
                  <div class="flex items-center gap-2.5 min-w-0">
                    <mat-icon class="!text-lg !w-5 !h-5 text-[#AAB5C6] shrink-0">{{ sportIcon(ev.sportSlug) }}</mat-icon>
                    <a
                      [routerLink]="['/event', ev.id]"
                      class="text-sm font-semibold text-white hover:text-[#93C5FD] truncate transition-colors"
                    >
                      {{ ev.homeTeam }} vs {{ ev.awayTeam }}
                    </a>
                  </div>
                  <div class="flex items-center gap-3 shrink-0 font-mono text-xs tabular-nums">
                    @if (ev.scoreDetail) {
                      <span class="font-bold text-white">{{ ev.scoreDetail }}</span>
                    } @else {
                      <span class="font-bold text-white">{{ ev.scoreHome }} - {{ ev.scoreAway }}</span>
                    }
                    <span class="text-[#22A45A] font-semibold">{{ ev.clock }}</span>
                  </div>
                </div>

                <!-- Right: Market Label + Odds Buttons + More Count -->
                @if (mainMarket) {
                  <div class="flex items-center justify-between md:justify-end gap-2.5 shrink-0">
                    <span class="text-xs text-[#AAB5C6] w-24 truncate">{{ mainMarket.name }}</span>
                    <div class="flex items-center gap-1.5">
                      @for (sel of mainMarket.selections; track sel.id) {
                        <button
                          type="button"
                          [disabled]="mainMarket.status !== 'OPEN' || sel.status !== 'OPEN'"
                          (click)="onSelectOdd(ev, mainMarket, sel)"
                          [title]="sel.name"
                          class="min-w-[66px] px-2.5 py-1.5 rounded-md text-xs font-mono font-bold tabular-nums transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                          [class.bg-[#1769D2]]="isSelected(sel.id)"
                          [class.text-white]="isSelected(sel.id)"
                          [class.bg-[#203653]]="!isSelected(sel.id)"
                          [class.hover:bg-[#2A476E]]="!isSelected(sel.id)"
                          [class.text-slate-100]="!isSelected(sel.id)"
                        >
                          {{ sel.status === 'OPEN' && mainMarket.status === 'OPEN' ? fmtOdds(sel) : 'SUSP' }}
                        </button>
                      }
                    </div>
                    <a
                      [routerLink]="['/event', ev.id]"
                      class="text-xs font-mono text-[#AAB5C6] hover:text-white flex items-center gap-0.5 pl-1"
                    >
                      <span>+{{ ev.markets.length }}</span>
                      <mat-icon class="!text-sm !w-4 !h-4">expand_more</mat-icon>
                    </a>
                  </div>
                }
              </div>
            }
          </div>
        }
      </section>

      <!-- TOP CASINO GAMES Horizontal Strip matching reference image -->
      <section class="space-y-3">
        <div class="flex items-center justify-between">
          <h2 class="font-display font-bold text-base sm:text-lg tracking-wide uppercase text-white">
            TOP CASINO GAMES
          </h2>
          <a
            routerLink="/casino"
            class="inline-flex items-center gap-1 text-xs font-medium text-[#AAB5C6] hover:text-white transition-colors"
          >
            <span>View All</span>
            <mat-icon class="!text-sm !w-4 !h-4">arrow_forward</mat-icon>
          </a>
        </div>

        <div class="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-5 gap-3">
          @for (game of topGames(); track game.id) {
            <button
              type="button"
              (click)="openCasinoGame(game)"
              class="group text-left rounded-xl overflow-hidden border border-[#203653] hover:border-[#1769D2] bg-[#0E1C33] transition-all cursor-pointer"
            >
              <app-casino-card-art [category]="game.category" [title]="game.title" />
              <div class="px-2.5 py-2 flex items-center justify-between text-[11px] text-[#AAB5C6]">
                <span class="truncate">{{ game.category }}</span>
                <span class="text-[#22A45A] font-medium">Sandbox</span>
              </div>
            </button>
          }
        </div>
      </section>

      <!-- Featured Upcoming Sportsbook Slate -->
      <section class="bg-[#0E1C33] border border-[#203653] rounded-xl overflow-hidden shadow-sm">
        <div class="flex items-center justify-between px-4 py-3 border-b border-[#203653] bg-[#0B1729]">
          <h2 class="font-display font-bold text-base tracking-wide uppercase text-white">
            FEATURED COMPETITIONS · UPCOMING
          </h2>
          <a
            routerLink="/sports"
            class="inline-flex items-center gap-1 text-xs font-medium text-[#AAB5C6] hover:text-white transition-colors"
          >
            <span>All Sports</span>
            <mat-icon class="!text-sm !w-4 !h-4">arrow_forward</mat-icon>
          </a>
        </div>
        <div class="divide-y divide-[#203653]">
          @for (ev of upcomingList(); track ev.id) {
            @let mainMarket = ev.markets[0];
            <div class="px-4 py-3 hover:bg-[#12213A]/60 transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div class="min-w-0">
                <div class="text-[11px] text-[#AAB5C6]">{{ ev.competitionName }} · {{ ev.clock }}</div>
                <a [routerLink]="['/event', ev.id]" class="text-sm font-semibold text-white hover:text-[#93C5FD] truncate block">
                  {{ ev.homeTeam }} vs {{ ev.awayTeam }}
                </a>
              </div>
              @if (mainMarket) {
                <div class="flex items-center gap-1.5 shrink-0">
                  @for (sel of mainMarket.selections; track sel.id) {
                    <button
                      type="button"
                      (click)="onSelectOdd(ev, mainMarket, sel)"
                      class="min-w-[74px] px-2.5 py-1.5 rounded-md text-xs font-mono font-bold tabular-nums transition-colors cursor-pointer"
                      [class.bg-[#1769D2]]="isSelected(sel.id)"
                      [class.text-white]="isSelected(sel.id)"
                      [class.bg-[#203653]]="!isSelected(sel.id)"
                      [class.hover:bg-[#2A476E]]="!isSelected(sel.id)"
                    >
                      <span class="text-[10px] font-sans font-normal text-[#AAB5C6] mr-1">{{ sel.shortName }}</span>
                      <span>{{ fmtOdds(sel) }}</span>
                    </button>
                  }
                </div>
              }
            </div>
          }
        </div>
      </section>
    </div>
  `,
})
export class HomePage implements OnInit {
  readonly store = inject(SportsbookStore);
  readonly auth = inject(AuthStore);
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);

  readonly casinoGames = signal<CasinoGameRecord[]>([]);

  readonly liveList = computed(() => this.store.liveEvents().slice(0, 4));
  readonly upcomingList = computed(() => this.store.upcomingEvents().slice(0, 4));
  readonly topGames = computed(() => this.casinoGames().filter((g) => g.featured).slice(0, 5));

  async ngOnInit() {
    try {
      const res = await firstValueFrom(
        this.http.get<{games: CasinoGameRecord[]}>(`/api/casino/games?state=${this.auth.selectedState()}`),
      );
      this.casinoGames.set(res.games);
    } catch {
      // fallback empty
    }
  }

  sportIcon(slug: string): string {
    const map: Record<string, string> = {
      football: 'sports_football',
      basketball: 'sports_basketball',
      baseball: 'sports_baseball',
      tennis: 'sports_tennis',
      'ice-hockey': 'sports_hockey',
      soccer: 'sports_soccer',
      mma: 'sports_mma',
    };
    return map[slug] || 'sports';
  }

  isSelected(selectionId: string) {
    return this.store.selectedSelectionIds().has(selectionId);
  }

  fmtOdds(sel: SelectionRecord) {
    return formatOdds(sel, this.auth.oddsFormat());
  }

  onSelectOdd(ev: EventRecord, mkt: MarketRecord, sel: SelectionRecord) {
    this.store.toggleSelection(ev, mkt, sel);
  }

  openCasinoGame(game: CasinoGameRecord) {
    this.router.navigate(['/casino'], {queryParams: {launch: game.id}});
  }
}
