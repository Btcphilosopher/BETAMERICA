import {ChangeDetectionStrategy, Component, input} from '@angular/core';

@Component({
  selector: 'app-casino-card-art',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="relative w-full h-28 overflow-hidden bg-gradient-to-br" [class]="bgClass()">
      @switch (category()) {
        @case ('BLACKJACK') {
          <svg class="w-full h-full" viewBox="0 0 220 120" fill="none">
            <g transform="translate(56 14) rotate(-12)">
              <rect width="46" height="68" rx="6" fill="#FFFFFF" stroke="#CBD5E1" />
              <text x="8" y="20" fill="#0F172A" font-weight="800" font-size="14">A</text>
              <path d="M23 28C19 34 15 37 15 42C15 45 18 47 21 47C22 47 23 46 23 46C23 46 24 47 25 47C28 47 31 45 31 42C31 37 27 34 23 28Z" fill="#0F172A" />
            </g>
            <g transform="translate(96 10) rotate(8)">
              <rect width="46" height="68" rx="6" fill="#FFFFFF" stroke="#CBD5E1" />
              <text x="8" y="20" fill="#E50926" font-weight="800" font-size="14">K</text>
              <path d="M23 30C20 26 15 27 15 33C15 39 23 45 23 45C23 45 31 39 31 33C31 27 26 26 23 30Z" fill="#E50926" />
            </g>
            <circle cx="44" cy="78" r="16" fill="#E50926" stroke="#FFFFFF" stroke-width="2" stroke-dasharray="4 3" />
            <circle cx="176" cy="76" r="16" fill="#E50926" stroke="#FFFFFF" stroke-width="2" stroke-dasharray="4 3" />
          </svg>
        }
        @case ('ROULETTE') {
          <svg class="w-full h-full" viewBox="0 0 220 120" fill="none">
            <circle cx="110" cy="58" r="46" fill="#78350F" stroke="#F59E0B" stroke-width="3" />
            <circle cx="110" cy="58" r="36" fill="#0F172A" stroke="#E50926" stroke-width="7" stroke-dasharray="9 9" />
            <circle cx="110" cy="58" r="18" fill="#D97706" stroke="#FEF3C7" stroke-width="2" />
            <circle cx="110" cy="58" r="5" fill="#FEF3C7" />
          </svg>
        }
        @case ('SLOTS') {
          <svg class="w-full h-full" viewBox="0 0 220 120" fill="none">
            <rect x="34" y="18" width="152" height="72" rx="10" fill="#311042" stroke="#F59E0B" stroke-width="2" />
            <text x="52" y="69" fill="#EF4444" stroke="#FDE047" stroke-width="1.5" font-family="Barlow Condensed, sans-serif" font-weight="800" font-size="52">777</text>
            <circle cx="48" cy="30" r="4" fill="#FDE047" />
            <circle cx="174" cy="78" r="5" fill="#F59E0B" />
          </svg>
        }
        @case ('BACCARAT') {
          <svg class="w-full h-full" viewBox="0 0 220 120" fill="none">
            <g transform="translate(62 12) rotate(-10)">
              <rect width="46" height="68" rx="6" fill="#FFFFFF" />
              <text x="8" y="20" fill="#0F172A" font-weight="800" font-size="14">9</text>
              <polygon points="23,28 31,40 23,52 15,40" fill="#0F172A" />
            </g>
            <g transform="translate(104 14) rotate(10)">
              <rect width="46" height="68" rx="6" fill="#FFFFFF" />
              <text x="8" y="20" fill="#E50926" font-weight="800" font-size="14">A</text>
              <path d="M23 30C20 26 15 27 15 33C15 39 23 45 23 45C23 45 31 39 31 33C31 27 26 26 23 30Z" fill="#E50926" />
            </g>
            <circle cx="172" cy="74" r="14" fill="#F59E0B" stroke="#FEF3C7" stroke-width="2" />
          </svg>
        }
        @default {
          <svg class="w-full h-full" viewBox="0 0 220 120" fill="none">
            <circle cx="52" cy="64" r="22" fill="#4F46E5" stroke="#E0E7FF" stroke-width="2.5" stroke-dasharray="5 4" />
            <g transform="translate(86 12) rotate(-6)">
              <rect width="46" height="68" rx="6" fill="#FFFFFF" />
              <text x="8" y="20" fill="#E50926" font-weight="800" font-size="14">A♦</text>
            </g>
            <g transform="translate(114 14) rotate(8)">
              <rect width="46" height="68" rx="6" fill="#FFFFFF" />
              <text x="8" y="20" fill="#0F172A" font-weight="800" font-size="14">K♠</text>
            </g>
          </svg>
        }
      }
      <div class="absolute inset-x-0 bottom-0 h-10 bg-gradient-to-t from-black/90 via-black/55 to-transparent"></div>
      <div class="absolute inset-x-0 bottom-1.5 text-center font-display font-extrabold text-sm tracking-wider uppercase text-amber-300 drop-shadow">
        {{ title() }}
      </div>
    </div>
  `,
})
export class CasinoCardArt {
  readonly category = input.required<string>();
  readonly title = input.required<string>();

  bgClass() {
    switch (this.category()) {
      case 'BLACKJACK':
        return 'from-[#1B0A2E] via-[#2B1045] to-[#0B1729]';
      case 'ROULETTE':
        return 'from-[#2A1809] via-[#1C120C] to-[#0B1729]';
      case 'SLOTS':
        return 'from-[#190B42] via-[#3B0D54] to-[#111827]';
      case 'BACCARAT':
        return 'from-[#062E24] via-[#0B3B2E] to-[#0B1729]';
      default:
        return 'from-[#231047] via-[#1A1A4E] to-[#0B1729]';
    }
  }
}
