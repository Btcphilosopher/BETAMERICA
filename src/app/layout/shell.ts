import {ChangeDetectionStrategy, Component, OnDestroy, OnInit, inject, signal} from '@angular/core';
import {RouterLink, RouterLinkActive, RouterOutlet} from '@angular/router';
import {MatIconModule} from '@angular/material/icon';
import {BetamericaLogo} from '../components/betamerica-logo';
import {BetSlipPanel} from '../components/bet-slip-panel';
import {PromoSideCards} from '../components/promo-side-cards';
import {AuthModal} from '../components/auth-modal';
import {SearchModal} from '../components/search-modal';
import {AuthStore} from '../services/auth-store';
import {SportsbookStore} from '../services/sportsbook-store';
import {OddsFormat, formatMoney} from '../models/betamerica.models';

@Component({
  selector: 'app-shell',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    RouterOutlet,
    RouterLink,
    RouterLinkActive,
    MatIconModule,
    BetamericaLogo,
    BetSlipPanel,
    PromoSideCards,
    AuthModal,
    SearchModal,
  ],
  template: `
    <div class="min-h-screen flex flex-col bg-[#07111F] text-white">
      <!-- Top Persistent Header -->
      <header class="sticky top-0 z-40 h-14 bg-[#07111F]/95 backdrop-blur border-b border-[#203653]">
        <div class="max-w-[1600px] mx-auto h-full px-3 lg:px-5 flex items-center justify-between gap-4">
          <!-- Left: Mobile Toggle + Brand + Primary Nav -->
          <div class="flex items-center gap-4 lg:gap-7 min-w-0">
            <button
              type="button"
              (click)="auth.mobileSidebarOpen.set(!auth.mobileSidebarOpen())"
              aria-label="Toggle navigation menu"
              class="lg:hidden p-1.5 rounded-lg text-[#AAB5C6] hover:text-white hover:bg-[#12213A] cursor-pointer"
            >
              <mat-icon>menu</mat-icon>
            </button>

            <a routerLink="/" class="shrink-0 focus-visible:outline-2 focus-visible:outline-[#1769D2] rounded">
              <app-betamerica-logo />
            </a>

            <nav class="hidden md:flex items-center gap-5 text-sm font-medium">
              <a
                routerLink="/sports"
                routerLinkActive="text-white"
                class="text-[#AAB5C6] hover:text-white transition-colors whitespace-nowrap shrink-0"
              >
                Sports
              </a>
              <a
                routerLink="/casino"
                routerLinkActive="text-white"
                class="text-[#AAB5C6] hover:text-white transition-colors whitespace-nowrap shrink-0"
              >
                Casino
              </a>
              <a
                routerLink="/live-casino"
                routerLinkActive="text-white"
                class="text-[#AAB5C6] hover:text-white transition-colors whitespace-nowrap shrink-0"
              >
                Live Casino
              </a>
              <a
                routerLink="/poker"
                routerLinkActive="text-white"
                class="text-[#AAB5C6] hover:text-white transition-colors whitespace-nowrap shrink-0"
              >
                Poker
              </a>
              <a
                routerLink="/promotions"
                routerLinkActive="text-white"
                class="text-[#AAB5C6] hover:text-white transition-colors whitespace-nowrap shrink-0"
              >
                Promotions
              </a>
            </nav>
          </div>

          <!-- Right: State / Odds / Search / Auth Actions -->
          <div class="flex items-center gap-2 sm:gap-3 shrink-0">
            <select
              [value]="auth.selectedState()"
              (change)="onStateChange($event)"
              aria-label="Jurisdiction State"
              class="hidden sm:block bg-[#0E1C33] border border-[#203653] rounded-md px-2 py-1 text-xs font-mono text-slate-200 focus:outline-none focus:border-[#1769D2]"
            >
              <option value="NJ">NJ · Sandbox</option>
              <option value="PA">PA · Sandbox</option>
              <option value="MI">MI · Sandbox</option>
              <option value="NY">NY · Sports Only</option>
              <option value="IL">IL · Sports Only</option>
              <option value="CO">CO · Sports Only</option>
              <option value="NV">NV · Sandbox</option>
              <option value="CA">CA · Restricted</option>
            </select>

            <select
              [value]="auth.oddsFormat()"
              (change)="onOddsFormatChange($event)"
              aria-label="Odds format"
              class="hidden sm:block bg-[#0E1C33] border border-[#203653] rounded-md px-2 py-1 text-xs font-mono text-slate-200 focus:outline-none focus:border-[#1769D2]"
            >
              <option value="AMERICAN">US (-110)</option>
              <option value="DECIMAL">DEC (1.91)</option>
              <option value="FRACTIONAL">FRAC (10/11)</option>
            </select>

            <button
              type="button"
              (click)="auth.searchModalOpen.set(true)"
              aria-label="Open global search"
              class="p-1.5 rounded-lg text-[#AAB5C6] hover:text-white hover:bg-[#12213A] transition-colors cursor-pointer"
            >
              <mat-icon class="!text-xl">search</mat-icon>
            </button>

            @if (auth.isAuthenticated()) {
              <a
                routerLink="/account"
                class="flex items-center gap-2 px-3 py-1.5 rounded-md bg-[#12213A] hover:bg-[#203653] border border-[#203653] text-xs font-medium transition-colors whitespace-nowrap shrink-0"
              >
                <mat-icon class="!text-base !w-4 !h-4 text-[#22A45A]">account_balance_wallet</mat-icon>
                <span class="font-mono font-bold tabular-nums text-white">{{ money(auth.availableBalanceCents()) }}</span>
              </a>
              <button
                type="button"
                (click)="auth.logout()"
                class="hidden sm:inline-flex items-center gap-1 px-3 py-1.5 rounded-md border border-[#2E486B] hover:border-white/50 text-xs font-medium text-slate-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <mat-icon class="!text-sm !w-3.5 !h-3.5">logout</mat-icon>
                <span>Log Out</span>
              </button>
            } @else {
              <button
                type="button"
                (click)="auth.authModalMode.set('LOGIN')"
                class="px-3.5 py-1.5 rounded-md border border-[#2E486B] hover:border-white/50 text-xs sm:text-sm font-medium text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Log In
              </button>
              <button
                type="button"
                (click)="auth.authModalMode.set('REGISTER')"
                class="px-3.5 py-1.5 rounded-md bg-[#E50926] hover:bg-[#c80720] text-xs sm:text-sm font-semibold text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Join Now
              </button>
            }
          </div>
        </div>
      </header>

      <!-- Feed Disconnected Regulatory Notice -->
      @if (sportsbook.feedHealth().status === 'DISCONNECTED') {
        <div class="bg-[#E50926]/20 border-b border-[#E50926]/40 px-4 py-2 text-center text-xs text-red-100">
          Sports data provider feed is temporarily disconnected. Affected live markets are suspended to prevent stale-odds wagering.
        </div>
      }

      <!-- Toast Notification -->
      @if (auth.toastMessage(); as toast) {
        <div
          class="fixed bottom-16 lg:bottom-5 right-5 z-50 max-w-sm px-4 py-3 rounded-xl border shadow-lg text-xs font-medium flex items-center gap-2"
          [class.bg-[#0E1C33]]="toast.type !== 'error'"
          [class.border-[#22A45A]]="toast.type === 'success'"
          [class.border-[#1769D2]]="toast.type === 'info'"
          [class.bg-[#2B0C14]]="toast.type === 'error'"
          [class.border-[#E50926]]="toast.type === 'error'"
        >
          <mat-icon class="!text-base !w-4 !h-4">
            {{ toast.type === 'success' ? 'check_circle' : toast.type === 'error' ? 'error' : 'info' }}
          </mat-icon>
          <span>{{ toast.text }}</span>
        </div>
      }

      <!-- 3-Column Sportsbook Workspace -->
      <div class="flex-1 max-w-[1600px] w-full mx-auto flex gap-4 px-3 lg:px-5 py-4">
        <!-- Left Sidebar (Desktop) -->
        <aside class="hidden lg:flex flex-col w-52 xl:w-56 shrink-0 bg-[#0B1729] border border-[#203653] rounded-xl p-2.5 h-fit sticky top-[72px]">
          <nav class="space-y-0.5 text-sm">
            <a
              routerLink="/"
              routerLinkActive="bg-[#1769D2]/25 text-white border-[#1769D2]/50"
              [routerLinkActiveOptions]="{exact: true}"
              class="flex items-center gap-3 px-3 py-2 rounded-lg text-[#AAB5C6] hover:text-white hover:bg-[#12213A] border border-transparent transition-colors"
            >
              <mat-icon class="!text-lg !w-5 !h-5">home</mat-icon>
              <span class="font-medium">Home</span>
            </a>
            <a
              routerLink="/live"
              routerLinkActive="bg-[#1769D2]/25 text-white border-[#1769D2]/50"
              class="flex items-center justify-between px-3 py-2 rounded-lg text-[#AAB5C6] hover:text-white hover:bg-[#12213A] border border-transparent transition-colors"
            >
              <span class="flex items-center gap-3">
                <mat-icon class="!text-lg !w-5 !h-5">sensors</mat-icon>
                <span class="font-medium">Live Betting</span>
              </span>
              <span class="px-1.5 py-0.5 rounded bg-[#E50926] text-[10px] font-bold tracking-wider text-white leading-none">
                LIVE
              </span>
            </a>

            @for (sp of primarySports; track sp.slug) {
              <a
                [routerLink]="['/sports', sp.slug]"
                routerLinkActive="bg-[#1769D2]/25 text-white border-[#1769D2]/50"
                class="flex items-center gap-3 px-3 py-2 rounded-lg text-[#AAB5C6] hover:text-white hover:bg-[#12213A] border border-transparent transition-colors"
              >
                <mat-icon class="!text-lg !w-5 !h-5">{{ sp.icon }}</mat-icon>
                <span class="font-medium">{{ sp.name }}</span>
              </a>
            }

            <!-- Other Sports Expandable -->
            <button
              type="button"
              (click)="otherSportsOpen.set(!otherSportsOpen())"
              class="w-full flex items-center justify-between px-3 py-2 rounded-lg text-[#AAB5C6] hover:text-white hover:bg-[#12213A] transition-colors cursor-pointer"
            >
              <span class="flex items-center gap-3">
                <mat-icon class="!text-lg !w-5 !h-5">sports</mat-icon>
                <span class="font-medium">Other Sports</span>
              </span>
              <mat-icon class="!text-base !w-4 !h-4">{{ otherSportsOpen() ? 'expand_less' : 'chevron_right' }}</mat-icon>
            </button>
            @if (otherSportsOpen()) {
              <div class="pl-8 space-y-0.5">
                @for (sp of otherSports; track sp.slug) {
                  <a
                    [routerLink]="['/sports', sp.slug]"
                    routerLinkActive="text-white"
                    class="block py-1.5 px-2 rounded text-xs text-[#AAB5C6] hover:text-white hover:bg-[#12213A]"
                  >
                    {{ sp.name }}
                  </a>
                }
              </div>
            }

            <div class="my-2 border-t border-[#203653]"></div>

            <a
              routerLink="/casino"
              routerLinkActive="bg-[#1769D2]/25 text-white border-[#1769D2]/50"
              class="flex items-center gap-3 px-3 py-2 rounded-lg text-[#AAB5C6] hover:text-white hover:bg-[#12213A] border border-transparent transition-colors"
            >
              <mat-icon class="!text-lg !w-5 !h-5">casino</mat-icon>
              <span class="font-medium">Casino</span>
            </a>
            <a
              routerLink="/live-casino"
              routerLinkActive="bg-[#1769D2]/25 text-white border-[#1769D2]/50"
              class="flex items-center gap-3 px-3 py-2 rounded-lg text-[#AAB5C6] hover:text-white hover:bg-[#12213A] border border-transparent transition-colors"
            >
              <mat-icon class="!text-lg !w-5 !h-5">live_tv</mat-icon>
              <span class="font-medium">Live Casino</span>
            </a>
            <a
              routerLink="/poker"
              routerLinkActive="bg-[#1769D2]/25 text-white border-[#1769D2]/50"
              class="flex items-center gap-3 px-3 py-2 rounded-lg text-[#AAB5C6] hover:text-white hover:bg-[#12213A] border border-transparent transition-colors"
            >
              <mat-icon class="!text-lg !w-5 !h-5">style</mat-icon>
              <span class="font-medium">Poker</span>
            </a>

            <div class="my-2 border-t border-[#203653]"></div>

            <a
              routerLink="/promotions"
              routerLinkActive="bg-[#1769D2]/25 text-white border-[#1769D2]/50"
              class="flex items-center gap-3 px-3 py-2 rounded-lg text-[#AAB5C6] hover:text-white hover:bg-[#12213A] border border-transparent transition-colors"
            >
              <mat-icon class="!text-lg !w-5 !h-5">redeem</mat-icon>
              <span class="font-medium">Promotions</span>
            </a>
            <a
              routerLink="/vip"
              routerLinkActive="bg-[#1769D2]/25 text-white border-[#1769D2]/50"
              class="flex items-center gap-3 px-3 py-2 rounded-lg text-[#AAB5C6] hover:text-white hover:bg-[#12213A] border border-transparent transition-colors"
            >
              <mat-icon class="!text-lg !w-5 !h-5">workspace_premium</mat-icon>
              <span class="font-medium">VIP Club</span>
            </a>
            <a
              routerLink="/support"
              routerLinkActive="bg-[#1769D2]/25 text-white border-[#1769D2]/50"
              class="flex items-center gap-3 px-3 py-2 rounded-lg text-[#AAB5C6] hover:text-white hover:bg-[#12213A] border border-transparent transition-colors"
            >
              <mat-icon class="!text-lg !w-5 !h-5">help_outline</mat-icon>
              <span class="font-medium">Help</span>
            </a>

            <div class="my-2 border-t border-[#203653]"></div>

            <a
              routerLink="/account"
              routerLinkActive="bg-[#1769D2]/25 text-white border-[#1769D2]/50"
              class="flex items-center gap-3 px-3 py-2 rounded-lg text-[#AAB5C6] hover:text-white hover:bg-[#12213A] border border-transparent transition-colors"
            >
              <mat-icon class="!text-lg !w-5 !h-5">account_circle</mat-icon>
              <span class="font-medium">Account &amp; Wallet</span>
            </a>
            <a
              routerLink="/admin"
              routerLinkActive="bg-[#1769D2]/25 text-white border-[#1769D2]/50"
              class="flex items-center gap-3 px-3 py-2 rounded-lg text-[#AAB5C6] hover:text-white hover:bg-[#12213A] border border-transparent transition-colors"
            >
              <mat-icon class="!text-lg !w-5 !h-5">admin_panel_settings</mat-icon>
              <span class="font-medium">Trading &amp; Admin</span>
            </a>
          </nav>
        </aside>

        <!-- Mobile Drawer Sidebar -->
        @if (auth.mobileSidebarOpen()) {
          <div class="fixed inset-0 z-50 lg:hidden flex">
            <div class="w-64 bg-[#0B1729] border-r border-[#203653] p-4 overflow-y-auto space-y-1">
              <div class="flex items-center justify-between pb-3 mb-2 border-b border-[#203653]">
                <app-betamerica-logo />
                <button type="button" (click)="auth.mobileSidebarOpen.set(false)" class="text-[#AAB5C6]">
                  <mat-icon>close</mat-icon>
                </button>
              </div>
              @for (item of mobileNavItems; track item.route) {
                <a
                  [routerLink]="item.route"
                  (click)="auth.mobileSidebarOpen.set(false)"
                  class="flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm text-slate-200 hover:bg-[#12213A]"
                >
                  <mat-icon class="!text-lg">{{ item.icon }}</mat-icon>
                  <span>{{ item.label }}</span>
                </a>
              }
            </div>
            <button
              type="button"
              aria-label="Close navigation drawer"
              (click)="auth.mobileSidebarOpen.set(false)"
              class="flex-1 bg-black/60"
            ></button>
          </div>
        }

        <!-- Central Content Viewport -->
        <main class="flex-1 min-w-0">
          <router-outlet />
        </main>

        <!-- Persistent Right Column (Bet Slip + Promo Cards on Desktop) -->
        <aside class="hidden lg:flex flex-col gap-4 w-72 xl:w-80 shrink-0">
          <app-bet-slip-panel />
          <app-promo-side-cards />
        </aside>
      </div>

      <!-- Quiet Responsible Gambling & Regulatory Footer -->
      <footer class="border-t border-[#203653] bg-[#060E1B] py-6 px-4 text-xs text-[#AAB5C6]">
        <div class="max-w-[1600px] mx-auto flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
          <div class="space-y-1">
            <p class="font-semibold text-white">
              BETAMERICA Sandbox Demonstration Platform · 21+ Only · Play Responsibly
            </p>
            <p>
              Gambling Problem? Call 1-800-GAMBLER (NJ, PA, MI, IL, CO) or 1-877-8-HOPENY (NY). All odds, casino sessions, KYC, and payment flows run in sandbox demonstration mode until licensed provider credentials are configured.
            </p>
          </div>
          <div class="flex items-center gap-4 shrink-0">
            <a routerLink="/account" class="hover:text-white transition-colors">Responsible Gaming</a>
            <a routerLink="/support" class="hover:text-white transition-colors">Help &amp; Rules</a>
            <a routerLink="/admin" class="hover:text-white transition-colors">Admin Portal</a>
          </div>
        </div>
      </footer>

      <!-- Mobile Bet Slip Floating Trigger & Bottom Sheet -->
      <div class="lg:hidden">
        @if (!auth.mobileSlipOpen()) {
          <button
            type="button"
            (click)="auth.mobileSlipOpen.set(true)"
            class="fixed bottom-4 right-4 z-40 flex items-center gap-2 px-4 py-2.5 rounded-full bg-[#E50926] text-white shadow-lg text-xs font-bold"
          >
            <mat-icon class="!text-base !w-4 !h-4">receipt_long</mat-icon>
            <span>Bet Slip ({{ sportsbook.slipSelections().length }})</span>
          </button>
        } @else {
          <div class="fixed inset-0 z-50 flex flex-col justify-end bg-black/75">
            <div class="bg-[#07111F] border-t border-[#203653] rounded-t-2xl p-4 max-h-[82vh] overflow-y-auto">
              <div class="flex items-center justify-between mb-3">
                <span class="font-display font-bold uppercase text-base">Bet Slip</span>
                <button type="button" (click)="auth.mobileSlipOpen.set(false)" class="text-[#AAB5C6]">
                  <mat-icon>close</mat-icon>
                </button>
              </div>
              <app-bet-slip-panel />
            </div>
          </div>
        }
      </div>

      <!-- Global Modals -->
      <app-auth-modal />
      <app-search-modal />
    </div>
  `,
})
export class ShellLayout implements OnInit, OnDestroy {
  readonly auth = inject(AuthStore);
  readonly sportsbook = inject(SportsbookStore);

  readonly otherSportsOpen = signal(false);

  readonly primarySports = [
    {slug: 'football', name: 'Football', icon: 'sports_football'},
    {slug: 'basketball', name: 'Basketball', icon: 'sports_basketball'},
    {slug: 'baseball', name: 'Baseball', icon: 'sports_baseball'},
    {slug: 'tennis', name: 'Tennis', icon: 'sports_tennis'},
    {slug: 'ice-hockey', name: 'Ice Hockey', icon: 'sports_hockey'},
    {slug: 'soccer', name: 'Soccer', icon: 'sports_soccer'},
  ];

  readonly otherSports = [
    {slug: 'mma', name: 'MMA & Boxing'},
    {slug: 'golf', name: 'Golf'},
    {slug: 'motorsport', name: 'Motorsport'},
    {slug: 'college-sports', name: 'College Sports'},
  ];

  readonly mobileNavItems = [
    {route: '/', label: 'Home', icon: 'home'},
    {route: '/live', label: 'Live Betting', icon: 'sensors'},
    {route: '/sports', label: 'Sportsbook', icon: 'sports_football'},
    {route: '/casino', label: 'Casino', icon: 'casino'},
    {route: '/live-casino', label: 'Live Casino', icon: 'live_tv'},
    {route: '/poker', label: 'Poker', icon: 'style'},
    {route: '/promotions', label: 'Promotions', icon: 'redeem'},
    {route: '/vip', label: 'VIP Club', icon: 'workspace_premium'},
    {route: '/account', label: 'Account & Wallet', icon: 'account_circle'},
    {route: '/support', label: 'Help & Support', icon: 'help_outline'},
    {route: '/admin', label: 'Trading & Admin', icon: 'admin_panel_settings'},
  ];

  ngOnInit() {
    this.sportsbook.loadCatalog(this.auth.selectedState());
    this.sportsbook.connectLiveStream();
  }

  ngOnDestroy() {
    this.sportsbook.disconnectLiveStream();
  }

  onStateChange(ev: Event) {
    const val = (ev.target as HTMLSelectElement).value;
    this.auth.selectedState.set(val);
    this.sportsbook.loadCatalog(val);
    this.auth.showToast(`Jurisdiction switched to ${val} Sandbox Ruleset`, 'info');
  }

  onOddsFormatChange(ev: Event) {
    const val = (ev.target as HTMLSelectElement).value as OddsFormat;
    this.auth.oddsFormat.set(val);
  }

  money(cents: number) {
    return formatMoney(cents);
  }
}
