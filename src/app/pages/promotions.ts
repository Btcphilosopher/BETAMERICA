import {ChangeDetectionStrategy, Component, OnInit, inject, signal} from '@angular/core';
import {HttpClient} from '@angular/common/http';
import {MatIconModule} from '@angular/material/icon';
import {firstValueFrom} from 'rxjs';
import {AuthStore} from '../services/auth-store';
import {PromotionRecord, WalletRecord, formatMoney} from '../models/betamerica.models';

@Component({
  selector: 'app-promotions-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatIconModule],
  template: `
    <div class="space-y-4">
      <section class="bg-[#0E1C33] border border-[#203653] rounded-xl p-5">
        <h1 class="font-display font-bold text-2xl uppercase tracking-wide text-white">
          PROMOTIONS &amp; BONUS ENGINE
        </h1>
        <p class="text-xs text-[#AAB5C6] mt-1">
          State-filtered offers for {{ auth.selectedState() }} · Automatically suppressed when responsible gambling opt-out is active.
        </p>
      </section>

      @if (suppressedReason()) {
        <div class="p-5 rounded-xl bg-amber-500/15 border border-amber-500/40 text-sm text-amber-200">
          {{ suppressedReason() }}
        </div>
      } @else {
        <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
          @for (promo of promotions(); track promo.id) {
            <div class="bg-[#0E1C33] border border-[#203653] rounded-xl p-5 flex flex-col justify-between space-y-4">
              <div class="space-y-2">
                <div class="flex items-center justify-between text-xs">
                  <span class="font-mono font-bold text-[#1769D2]">{{ promo.type }}</span>
                  <span class="font-mono text-[#AAB5C6]">Code: {{ promo.code }}</span>
                </div>
                <h2 class="font-display font-extrabold text-xl text-white">{{ promo.title }}</h2>
                <p class="text-sm text-slate-200">{{ promo.subtitle }}</p>
                <p class="text-xs text-[#AAB5C6] leading-relaxed">{{ promo.terms }}</p>
                <div class="text-[11px] font-mono text-slate-400">
                  Max Bonus: {{ money(promo.maxBonusCents) }} · Eligible: {{ promo.eligibleStates.join(', ') }}
                </div>
              </div>
              <button
                type="button"
                (click)="claim(promo)"
                class="w-full py-2.5 px-4 rounded-lg bg-[#E50926] hover:bg-[#c80720] text-white font-semibold text-xs uppercase tracking-wider transition-colors flex items-center justify-center gap-2 cursor-pointer"
              >
                <mat-icon class="!text-base !w-4 !h-4">redeem</mat-icon>
                <span>Claim Sandbox Offer</span>
              </button>
            </div>
          }
        </div>
      }
    </div>
  `,
})
export class PromotionsPage implements OnInit {
  readonly auth = inject(AuthStore);
  private readonly http = inject(HttpClient);

  readonly promotions = signal<PromotionRecord[]>([]);
  readonly suppressedReason = signal<string | null>(null);

  async ngOnInit() {
    const res = await firstValueFrom(
      this.http.get<{promotions: PromotionRecord[]; suppressedReason?: string}>(
        `/api/promotions?state=${this.auth.selectedState()}`,
        {headers: this.auth.authHeaders()},
      ),
    );
    this.promotions.set(res.promotions);
    this.suppressedReason.set(res.suppressedReason ?? null);
  }

  async claim(promo: PromotionRecord) {
    if (!this.auth.isAuthenticated()) {
      this.auth.authModalMode.set('REGISTER');
      return;
    }
    try {
      const res = await firstValueFrom(
        this.http.post<{bonusCreditCents: number; wallet: WalletRecord}>(
          `/api/promotions/${promo.id}/claim`,
          {},
          {headers: this.auth.authHeaders()},
        ),
      );
      this.auth.updateWallet(res.wallet);
      this.auth.showToast(`Claimed ${formatMoney(res.bonusCreditCents)} sandbox bonus!`, 'success');
    } catch (err: unknown) {
      this.auth.showToast((err as {error?: {error?: string}})?.error?.error || 'Unable to claim offer.', 'error');
    }
  }

  money(cents: number) {
    return formatMoney(cents);
  }
}
