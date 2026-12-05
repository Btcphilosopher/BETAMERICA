import {ChangeDetectionStrategy, Component} from '@angular/core';

@Component({
  selector: 'app-betamerica-logo',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <span class="inline-flex items-center gap-2 select-none whitespace-nowrap shrink-0">
      <svg class="w-7 h-7 shrink-0" viewBox="0 0 40 40" fill="none" aria-hidden="true">
        <path
          d="M20 3L24.5 14.2L36.5 15L27.2 22.8L30.2 34.6L20 28L9.8 34.6L12.8 22.8L3.5 15L15.5 14.2L20 3Z"
          fill="#FFFFFF"
        />
        <path
          d="M5 29.5L35 12.5L37 16.5L7 33.5L5 29.5Z"
          fill="#E50926"
        />
      </svg>
      <span
        class="font-display italic font-extrabold tracking-tight text-xl leading-none text-white"
        style="letter-spacing: -0.02em;"
      >
        BET<span class="font-bold text-slate-200">AMERICA</span>
      </span>
    </span>
  `,
})
export class BetamericaLogo {}
