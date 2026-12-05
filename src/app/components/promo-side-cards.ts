import {ChangeDetectionStrategy, Component} from '@angular/core';
import {RouterLink} from '@angular/router';
import {MatIconModule} from '@angular/material/icon';

@Component({
  selector: 'app-promo-side-cards',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, MatIconModule],
  template: `
    <div class="space-y-4">
      <!-- 100% Welcome Bonus Banner matching reference image -->
      <div class="relative rounded-xl overflow-hidden border border-[#203653] bg-gradient-to-br from-[#0E2448] via-[#133364] to-[#081529] p-4 shadow-sm">
        <div class="relative z-10 max-w-[68%]">
          <div class="font-display italic font-extrabold text-3xl leading-[0.95] text-white tracking-tight">
            100%
          </div>
          <div class="font-display italic font-bold text-lg leading-tight text-white uppercase mt-0.5">
            WELCOME BONUS
          </div>
          <div class="font-display italic font-extrabold text-2xl leading-tight text-[#E50926] uppercase">
            UP TO $500
          </div>
          <p class="text-[11px] text-[#AAB5C6] mt-1 leading-snug">
            21+ · Sandbox Promotion · Terms apply
          </p>
          <a
            routerLink="/promotions"
            class="mt-3 inline-flex items-center gap-1.5 px-4 py-1.5 rounded-md bg-[#E50926] hover:bg-[#c80720] text-white font-display font-bold text-xs uppercase tracking-wider transition-colors"
          >
            <span>CLAIM NOW</span>
            <mat-icon class="!text-sm !w-3.5 !h-3.5">arrow_forward</mat-icon>
          </a>
        </div>

        <!-- Custom Playing Cards & Poker Chips SVG Illustration -->
        <svg
          class="absolute right-0 bottom-0 w-36 h-36 pointer-events-none select-none"
          viewBox="0 0 140 140"
          fill="none"
          aria-hidden="true"
        >
          <!-- Back Card -->
          <g transform="translate(52 16) rotate(-10)">
            <rect width="54" height="76" rx="6" fill="#F8FAFC" stroke="#CBD5E1" stroke-width="1.5" />
            <text x="8" y="20" fill="#0F172A" font-family="sans-serif" font-weight="800" font-size="14">A</text>
            <path d="M27 28C23 34 18 37 18 43C18 46.5 21 49 24.5 49C26 49 27 48 27 48C27 48 28 49 29.5 49C33 49 36 46.5 36 43C36 37 31 34 27 28Z" fill="#0F172A" />
            <rect x="24" y="47" width="6" height="7" fill="#0F172A" />
          </g>
          <!-- Front Card -->
          <g transform="translate(80 22) rotate(12)">
            <rect width="54" height="76" rx="6" fill="#FFFFFF" stroke="#E2E8F0" stroke-width="1.5" />
            <text x="8" y="20" fill="#E50926" font-family="sans-serif" font-weight="800" font-size="14">A</text>
            <path d="M27 32C24 27 17 28 17 35C17 42 27 49 27 49C27 49 37 42 37 35C37 28 30 27 27 32Z" fill="#E50926" />
          </g>
          <!-- Poker Chips -->
          <circle cx="48" cy="112" r="22" fill="#1769D2" stroke="#93C5FD" stroke-width="3" stroke-dasharray="6 5" />
          <circle cx="48" cy="112" r="14" fill="#0E2448" stroke="#FFFFFF" stroke-width="1.5" />
          <circle cx="80" cy="120" r="19" fill="#1D4ED8" stroke="#DBEAFE" stroke-width="3" stroke-dasharray="5 4" />
          <circle cx="80" cy="120" r="11" fill="#0B1729" />
        </svg>
      </div>

      <!-- Why BetAmerica Card matching reference image -->
      <div class="rounded-xl border border-[#203653] bg-[#0E1C33] p-4 shadow-sm">
        <div class="flex items-center justify-between gap-3">
          <div class="space-y-2.5 min-w-0">
            <h3 class="font-display font-bold text-base uppercase tracking-wide text-white">
              WHY BETAMERICA?
            </h3>
            <ul class="space-y-1.5 text-xs text-slate-200">
              <li class="flex items-center gap-2">
                <mat-icon class="!text-sm !w-4 !h-4 text-[#22A45A]">check_circle</mat-icon>
                <span>Double-Entry Wallet Ledger</span>
              </li>
              <li class="flex items-center gap-2">
                <mat-icon class="!text-sm !w-4 !h-4 text-[#22A45A]">check_circle</mat-icon>
                <span>State-Aware US Compliance</span>
              </li>
              <li class="flex items-center gap-2">
                <mat-icon class="!text-sm !w-4 !h-4 text-[#22A45A]">check_circle</mat-icon>
                <span>24/7 Support &amp; Limits Control</span>
              </li>
              <li class="flex items-center gap-2">
                <mat-icon class="!text-sm !w-4 !h-4 text-[#22A45A]">check_circle</mat-icon>
                <span>Live Betting &amp; Sandbox Casino</span>
              </li>
            </ul>
          </div>

          <!-- Shield Emblem -->
          <svg class="w-16 h-20 shrink-0" viewBox="0 0 64 80" fill="none" aria-hidden="true">
            <path
              d="M32 4L58 14V38C58 55 46.5 69.5 32 76C17.5 69.5 6 55 6 38V14L32 4Z"
              fill="#1769D2"
              stroke="#93C5FD"
              stroke-width="2.5"
            />
            <path
              d="M32 11L51 18.5V37.5C51 50.5 42.5 62 32 67.5C21.5 62 13 50.5 13 37.5V18.5L32 11Z"
              fill="#0B2244"
            />
            <path
              d="M32 21L35.6 29.8L45 30.5L37.8 36.6L40.1 45.8L32 40.8L23.9 45.8L26.2 36.6L19 30.5L28.4 29.8L32 21Z"
              fill="#FFFFFF"
            />
          </svg>
        </div>
      </div>
    </div>
  `,
})
export class PromoSideCards {}
