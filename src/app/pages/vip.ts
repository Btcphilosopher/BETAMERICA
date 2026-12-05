import {ChangeDetectionStrategy, Component, OnInit, inject, signal} from '@angular/core';
import {HttpClient} from '@angular/common/http';
import {MatIconModule} from '@angular/material/icon';
import {firstValueFrom} from 'rxjs';
import {AuthStore} from '../services/auth-store';

@Component({
  selector: 'app-vip-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatIconModule],
  template: `
    <div class="space-y-4">
      <section class="bg-gradient-to-r from-[#0E2448] to-[#0B1729] border border-[#203653] rounded-xl p-6 space-y-2">
        <h1 class="font-display font-bold text-2xl uppercase tracking-wide text-white">BETAMERICA VIP CLUB</h1>
        <p class="text-xs text-[#AAB5C6]">
          Tiered loyalty rewards governed by responsible gambling and state compliance rules.
        </p>
      </section>

      @if (!auth.isAuthenticated()) {
        <div class="bg-[#0E1C33] border border-[#203653] rounded-xl p-6 text-center space-y-3">
          <p class="text-sm text-slate-200">Sign in to view your VIP tier, loyalty points, and concierge status.</p>
          <button
            type="button"
            (click)="auth.authModalMode.set('LOGIN')"
            class="px-5 py-2 rounded-lg bg-[#E50926] text-white text-xs font-semibold cursor-pointer"
          >
            Log In
          </button>
        </div>
      } @else if (vip(); as data) {
        <div class="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div class="bg-[#0E1C33] border border-[#203653] rounded-xl p-4">
            <div class="text-xs text-[#AAB5C6]">Current Tier</div>
            <div class="font-display font-bold text-2xl text-amber-300 mt-1">{{ data.tier }}</div>
          </div>
          <div class="bg-[#0E1C33] border border-[#203653] rounded-xl p-4">
            <div class="text-xs text-[#AAB5C6]">Loyalty Points</div>
            <div class="font-mono font-bold text-2xl text-white tabular-nums mt-1">{{ data.loyaltyPoints }}</div>
          </div>
          <div class="bg-[#0E1C33] border border-[#203653] rounded-xl p-4">
            <div class="text-xs text-[#AAB5C6]">VIP Account Manager</div>
            <div class="text-sm font-semibold text-white mt-1">{{ data.accountManager }}</div>
          </div>
        </div>

        <div class="bg-[#0E1C33] border border-[#203653] rounded-xl p-5 space-y-3">
          <h2 class="text-sm font-bold uppercase tracking-wide text-white">Eligible Tier Benefits</h2>
          <div class="divide-y divide-[#203653]">
            @for (r of data.rewards; track r.name) {
              <div class="py-3 flex items-center justify-between text-sm">
                <div>
                  <div class="font-medium text-white">{{ r.name }}</div>
                  <div class="text-xs text-[#AAB5C6]">Requirement: {{ r.requirement }}</div>
                </div>
                <span class="text-xs font-semibold" [class.text-[#22A45A]]="r.active" [class.text-[#AAB5C6]]="!r.active">
                  {{ r.active ? 'Unlocked' : 'Locked' }}
                </span>
              </div>
            }
          </div>
        </div>
      }
    </div>
  `,
})
export class VipClubPage implements OnInit {
  readonly auth = inject(AuthStore);
  private readonly http = inject(HttpClient);
  readonly vip = signal<{
    tier: string;
    loyaltyPoints: number;
    nextTierPoints: number;
    accountManager: string;
    rewards: {name: string; requirement: string; active: boolean}[];
  } | null>(null);

  async ngOnInit() {
    if (!this.auth.isAuthenticated()) return;
    const res = await firstValueFrom(
      this.http.get<{
        tier: string;
        loyaltyPoints: number;
        nextTierPoints: number;
        accountManager: string;
        rewards: {name: string; requirement: string; active: boolean}[];
      }>('/api/vip', {headers: this.auth.authHeaders()}),
    );
    this.vip.set(res);
  }
}
