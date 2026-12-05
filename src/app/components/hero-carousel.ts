import {ChangeDetectionStrategy, Component, OnDestroy, OnInit, computed, inject, signal} from '@angular/core';
import {Router} from '@angular/router';
import {MatIconModule} from '@angular/material/icon';
import {SportsbookStore} from '../services/sportsbook-store';
import {AuthStore} from '../services/auth-store';

@Component({
  selector: 'app-hero-carousel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatIconModule],
  template: `
    @if (activeSlide(); as slide) {
      <section
        class="relative rounded-xl overflow-hidden border border-[#203653] bg-gradient-to-r from-[#060E1B] via-[#0B2042] to-[#0E3675] min-h-[260px] sm:min-h-[290px] flex items-center"
      >
        <!-- Stadium Floodlight & Atmospheric Beams -->
        <div class="absolute inset-0 pointer-events-none overflow-hidden" aria-hidden="true">
          <div class="absolute -top-24 right-20 w-80 h-80 rounded-full bg-[#1769D2]/30 blur-3xl"></div>
          <div class="absolute bottom-0 right-1/4 w-96 h-32 bg-[#1769D2]/20 blur-2xl"></div>
          <svg class="absolute inset-0 w-full h-full opacity-25" viewBox="0 0 800 320" preserveAspectRatio="none">
            <polygon points="440,0 560,0 720,320 510,320" fill="url(#beam1)" />
            <polygon points="580,0 700,0 800,320 620,320" fill="url(#beam2)" />
            <defs>
              <linearGradient id="beam1" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stop-color="#93C5FD" stop-opacity="0.7" />
                <stop offset="100%" stop-color="#1769D2" stop-opacity="0" />
              </linearGradient>
              <linearGradient id="beam2" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stop-color="#DBEAFE" stop-opacity="0.6" />
                <stop offset="100%" stop-color="#1769D2" stop-opacity="0" />
              </linearGradient>
            </defs>
          </svg>
        </div>

        <!-- Sport-Themed Right Artwork -->
        <div class="hidden sm:block absolute right-0 bottom-0 top-0 w-[48%] pointer-events-none select-none overflow-hidden" aria-hidden="true">
          @switch (slide.theme) {
            @case ('FOOTBALL') {
              <svg class="w-full h-full object-contain" viewBox="0 0 420 300" fill="none">
                <!-- Stadium field lines -->
                <path d="M40 275 L390 275 M80 250 L370 250" stroke="#3B82F6" stroke-opacity="0.35" stroke-width="2" />
                <!-- Stylized Football Athlete #26 -->
                <g transform="translate(85 14)">
                  <!-- Shoulders & Jersey -->
                  <path d="M55 120 C55 86 90 72 135 72 C180 72 220 88 225 125 L245 205 L195 225 L190 280 L85 280 L80 210 L40 190 Z" fill="#0D47A1" stroke="#60A5FA" stroke-width="2" />
                  <path d="M70 122 L95 160 L80 205 L45 188 Z" fill="#1565C0" />
                  <path d="M210 122 L238 195 L196 218 L185 155 Z" fill="#1565C0" />
                  <!-- Jersey Number 26 -->
                  <text x="115" y="182" fill="#FFFFFF" font-family="Barlow Condensed, sans-serif" font-weight="800" font-style="italic" font-size="68">26</text>
                  <!-- Helmet & Facemask -->
                  <ellipse cx="138" cy="52" rx="40" ry="38" fill="#0B2E6B" stroke="#93C5FD" stroke-width="2.5" />
                  <path d="M112 36 C125 22 155 22 172 38" stroke="#FFFFFF" stroke-width="4" stroke-linecap="round" />
                  <rect x="108" y="48" width="48" height="26" rx="8" fill="#07111F" stroke="#CBD5E1" stroke-width="2" />
                  <path d="M112 57 H152 M112 65 H152 M125 48 V74 M140 48 V74" stroke="#E2E8F0" stroke-width="2" />
                  <!-- Football tucked in arm -->
                  <ellipse cx="82" cy="182" rx="34" ry="20" transform="rotate(-18 82 182)" fill="#6B3410" stroke="#F59E0B" stroke-opacity="0.4" stroke-width="1.5" />
                  <path d="M68 178 L96 172 M76 172 L78 180 M84 170 L86 178 M92 168 L94 176" stroke="#FFFFFF" stroke-width="2" stroke-linecap="round" />
                </g>
              </svg>
            }
            @case ('BASKETBALL') {
              <svg class="w-full h-full" viewBox="0 0 420 300" fill="none">
                <circle cx="250" cy="150" r="95" fill="#C2410C" stroke="#FB923C" stroke-width="3" />
                <path d="M155 150 H345 M250 55 V245 M182 82 C215 118 215 182 182 218 M318 82 C285 118 285 182 318 218" stroke="#1E1B18" stroke-width="4" />
                <rect x="115" y="40" width="120" height="80" rx="6" stroke="#93C5FD" stroke-opacity="0.45" stroke-width="3" />
              </svg>
            }
            @case ('BASEBALL') {
              <svg class="w-full h-full" viewBox="0 0 420 300" fill="none">
                <circle cx="260" cy="150" r="88" fill="#F8FAFC" stroke="#CBD5E1" stroke-width="3" />
                <path d="M202 84 C232 125 232 175 202 216 M318 84 C288 125 288 175 318 216" stroke="#E50926" stroke-width="4" stroke-dasharray="8 6" />
              </svg>
            }
            @case ('SOCCER') {
              <svg class="w-full h-full" viewBox="0 0 420 300" fill="none">
                <circle cx="255" cy="150" r="88" fill="#F8FAFC" stroke="#94A3B8" stroke-width="3" />
                <polygon points="255,112 288,136 275,175 235,175 222,136" fill="#0F172A" />
                <path d="M255 112 V65 M288 136 L332 118 M275 175 L308 218 M235 175 L202 218 M222 136 L178 118" stroke="#0F172A" stroke-width="4" />
              </svg>
            }
            @default {
              <svg class="w-full h-full" viewBox="0 0 420 300" fill="none">
                <rect x="150" y="55" width="90" height="130" rx="10" transform="rotate(-12 150 55)" fill="#FFFFFF" />
                <rect x="220" y="65" width="90" height="130" rx="10" transform="rotate(10 220 65)" fill="#F8FAFC" />
                <text x="165" y="92" fill="#0F172A" font-size="24" font-weight="800">A♠</text>
                <text x="235" y="102" fill="#E50926" font-size="24" font-weight="800">A♥</text>
              </svg>
            }
          }
        </div>

        <!-- Left Headline & Primary CTA -->
        <div class="relative z-10 px-6 sm:px-9 py-7 max-w-xl space-y-3">
          <div>
            <h1 class="font-display italic font-extrabold uppercase tracking-tight leading-[0.95] text-4xl sm:text-5xl text-white">
              {{ slide.headlineTop }}
            </h1>
            <div class="font-display italic font-extrabold uppercase tracking-tight leading-[0.95] text-4xl sm:text-5xl text-[#E50926]">
              {{ slide.headlineAccent }}
            </div>
          </div>
          <p class="font-display italic font-bold text-lg sm:text-2xl text-slate-100 tracking-wide">
            {{ slide.subline }}
          </p>
          <div class="pt-1 flex items-center gap-3">
            <button
              type="button"
              (click)="onPrimaryCta(slide.ctaRoute)"
              class="inline-flex items-center gap-2 px-6 py-2.5 rounded-lg bg-[#E50926] hover:bg-[#c80720] text-white font-display font-bold text-base uppercase tracking-wider shadow-sm transition-colors cursor-pointer"
            >
              <span>{{ auth.isAuthenticated() ? 'BET NOW' : slide.ctaLabel }}</span>
              <mat-icon class="!text-lg !w-5 !h-5">chevron_right</mat-icon>
            </button>
          </div>
        </div>

        <!-- Carousel Pagination Dots -->
        <div class="absolute bottom-3 left-1/2 -translate-x-1/2 z-10 flex items-center gap-2">
          @for (s of slides(); track s.id; let idx = $index) {
            <button
              type="button"
              (click)="activeIndex.set(idx)"
              [attr.aria-label]="'Slide ' + (idx + 1)"
              class="w-2.5 h-2.5 rounded-full transition-all cursor-pointer"
              [class.bg-[#E50926]]="activeIndex() === idx"
              [class.scale-110]="activeIndex() === idx"
              [class.bg-white/60]="activeIndex() !== idx"
            ></button>
          }
        </div>
      </section>
    }
  `,
})
export class HeroCarousel implements OnInit, OnDestroy {
  private readonly store = inject(SportsbookStore);
  readonly auth = inject(AuthStore);
  private readonly router = inject(Router);

  readonly activeIndex = signal(0);
  readonly slides = computed(() => this.store.heroSlides());
  readonly activeSlide = computed(() => {
    const list = this.slides();
    return list[this.activeIndex() % Math.max(1, list.length)] ?? null;
  });

  private timer: ReturnType<typeof setInterval> | null = null;

  ngOnInit() {
    if (typeof window !== 'undefined') {
      this.timer = setInterval(() => {
        const len = this.slides().length;
        if (len > 1) {
          this.activeIndex.update((i) => (i + 1) % len);
        }
      }, 7000);
    }
  }

  ngOnDestroy() {
    if (this.timer) {
      clearInterval(this.timer);
    }
  }

  onPrimaryCta(route: string) {
    if (!this.auth.isAuthenticated()) {
      this.auth.authModalMode.set('REGISTER');
    } else {
      this.router.navigateByUrl(route);
    }
  }
}
