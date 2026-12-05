import {ChangeDetectionStrategy, Component, OnInit, computed, inject, signal} from '@angular/core';
import {HttpClient} from '@angular/common/http';
import {FormControl, FormGroup, ReactiveFormsModule, Validators} from '@angular/forms';
import {MatIconModule} from '@angular/material/icon';
import {firstValueFrom} from 'rxjs';
import {AuthStore} from '../services/auth-store';
import {BetRecord, UserProfile, WalletRecord, formatAmerican, formatMoney} from '../models/betamerica.models';

interface LedgerEntryItem {
  id: string;
  transactionId: string;
  account: string;
  direction: 'DEBIT' | 'CREDIT';
  amountCents: number;
  type: string;
  description: string;
  createdAt: string;
}

interface CasinoRoundItem {
  id: string;
  gameTitle: string;
  wagerCents: number;
  winCents: number;
  summary: string;
  createdAt: string;
}

@Component({
  selector: 'app-account-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, MatIconModule],
  template: `
    <div class="space-y-4">
      @if (!auth.isAuthenticated()) {
        <div class="bg-[#0E1C33] border border-[#203653] rounded-xl p-8 text-center space-y-3">
          <mat-icon class="!text-4xl text-[#1769D2]">account_circle</mat-icon>
          <h1 class="font-display font-bold text-2xl uppercase text-white">Customer Account &amp; Wallet</h1>
          <p class="text-xs text-[#AAB5C6] max-w-md mx-auto">
            Log in or create a sandbox account to manage KYC verification, double-entry wallet deposits, bet history, and responsible gambling limits.
          </p>
          <div class="flex items-center justify-center gap-3 pt-1">
            <button
              type="button"
              (click)="auth.authModalMode.set('LOGIN')"
              class="px-5 py-2 rounded-lg border border-[#2E486B] text-xs font-semibold text-white cursor-pointer"
            >
              Log In
            </button>
            <button
              type="button"
              (click)="auth.authModalMode.set('REGISTER')"
              class="px-5 py-2 rounded-lg bg-[#E50926] text-xs font-semibold text-white cursor-pointer"
            >
              Join Now
            </button>
          </div>
        </div>
      } @else {
        <!-- Account Header & Summary Strip -->
        <section class="bg-[#0E1C33] border border-[#203653] rounded-xl p-4 sm:p-5 space-y-4">
          <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h1 class="font-display font-bold text-2xl uppercase tracking-wide text-white">
                {{ auth.user()?.fullName }}
              </h1>
              <p class="text-xs text-[#AAB5C6]">
                {{ auth.user()?.email }} · State: {{ auth.user()?.stateCode }} · KYC:
                <span
                  class="font-semibold"
                  [class.text-[#22A45A]]="auth.user()?.kycStatus === 'VERIFIED'"
                  [class.text-amber-400]="auth.user()?.kycStatus !== 'VERIFIED'"
                >
                  {{ auth.user()?.kycStatus }}
                </span>
                · Status: {{ auth.user()?.accountStatus }}
              </p>
            </div>
            <div class="flex items-center gap-4 font-mono tabular-nums">
              <div>
                <div class="text-[11px] text-[#AAB5C6]">Available</div>
                <div class="text-lg font-bold text-[#22A45A]">{{ money(auth.wallet()?.availableCents ?? 0) }}</div>
              </div>
              <div>
                <div class="text-[11px] text-[#AAB5C6]">Reserved (Open Bets)</div>
                <div class="text-lg font-bold text-white">{{ money(auth.wallet()?.reservedCents ?? 0) }}</div>
              </div>
            </div>
          </div>

          <!-- Navigation Tabs -->
          <div class="flex items-center gap-1.5 overflow-x-auto border-t border-[#203653] pt-3">
            @for (tab of tabs; track tab.key) {
              <button
                type="button"
                (click)="setTab(tab.key)"
                class="px-3.5 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer"
                [class.bg-[#1769D2]]="activeTab() === tab.key"
                [class.text-white]="activeTab() === tab.key"
                [class.bg-[#0B1729]]="activeTab() !== tab.key"
                [class.text-[#AAB5C6]]="activeTab() !== tab.key"
              >
                {{ tab.label }}
              </button>
            }
          </div>
        </section>

        <!-- TAB: OVERVIEW & KYC -->
        @if (activeTab() === 'OVERVIEW') {
          <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div class="bg-[#0E1C33] border border-[#203653] rounded-xl p-5 space-y-3">
              <h2 class="text-sm font-bold uppercase tracking-wide text-white">Identity &amp; Age Verification (KYC)</h2>
              @if (auth.user()?.kycStatus === 'VERIFIED') {
                <div class="p-4 rounded-xl bg-[#22A45A]/15 border border-[#22A45A]/40 flex items-center gap-3">
                  <mat-icon class="text-[#22A45A]">verified_user</mat-icon>
                  <div class="text-xs text-slate-200">
                    <div class="font-bold text-white">Sandbox Identity Verified (21+)</div>
                    <div>Authorized for sandbox wagering and withdrawals in {{ auth.user()?.stateCode }}.</div>
                  </div>
                </div>
              } @else {
                <p class="text-xs text-[#AAB5C6]">
                  Real-money wagering and withdrawals require verified identity (21+). Complete the simulated sandbox KYC check below.
                </p>
                <form [formGroup]="kycForm" (ngSubmit)="submitKyc()" class="space-y-3">
                  <div>
                    <label for="kyc-doc" class="block text-xs text-[#AAB5C6] mb-1">Document Type</label>
                    <select id="kyc-doc" formControlName="documentType" class="w-full bg-[#0B1729] border border-[#203653] rounded-lg px-3 py-2 text-xs text-white">
                      <option value="DRIVERS_LICENSE">US Driver's License (Sandbox)</option>
                      <option value="PASSPORT">US Passport (Sandbox)</option>
                    </select>
                  </div>
                  <div>
                    <label for="kyc-ssn" class="block text-xs text-[#AAB5C6] mb-1">Last 4 Digits of SSN (Demo Input, e.g. 1234)</label>
                    <input
                      id="kyc-ssn"
                      type="text"
                      maxlength="4"
                      formControlName="last4Ssn"
                      class="w-full bg-[#0B1729] border border-[#203653] rounded-lg px-3 py-2 text-xs font-mono text-white"
                    />
                  </div>
                  <button
                    type="submit"
                    class="px-4 py-2 rounded-lg bg-[#22A45A] hover:bg-[#1c8a4b] text-white text-xs font-semibold cursor-pointer"
                  >
                    Complete Simulated KYC Verification
                  </button>
                </form>
              }
            </div>

            <div class="bg-[#0E1C33] border border-[#203653] rounded-xl p-5 space-y-3">
              <h2 class="text-sm font-bold uppercase tracking-wide text-white">Profile &amp; State Jurisdiction</h2>
              <form [formGroup]="profileForm" (ngSubmit)="saveProfile()" class="space-y-3">
                <div>
                  <label for="prof-name" class="block text-xs text-[#AAB5C6] mb-1">Full Legal Name</label>
                  <input id="prof-name" type="text" formControlName="fullName" class="w-full bg-[#0B1729] border border-[#203653] rounded-lg px-3 py-2 text-xs text-white" />
                </div>
                <div>
                  <label for="prof-state" class="block text-xs text-[#AAB5C6] mb-1">State Jurisdiction</label>
                  <select id="prof-state" formControlName="stateCode" class="w-full bg-[#0B1729] border border-[#203653] rounded-lg px-3 py-2 text-xs text-white">
                    <option value="NJ">New Jersey (NJ)</option>
                    <option value="PA">Pennsylvania (PA)</option>
                    <option value="MI">Michigan (MI)</option>
                    <option value="NY">New York (NY)</option>
                    <option value="IL">Illinois (IL)</option>
                    <option value="CO">Colorado (CO)</option>
                    <option value="NV">Nevada (NV)</option>
                    <option value="CA">California (CA - Restricted)</option>
                  </select>
                </div>
                <div>
                  <label for="prof-addr" class="block text-xs text-[#AAB5C6] mb-1">Residential Address</label>
                  <input id="prof-addr" type="text" formControlName="address" class="w-full bg-[#0B1729] border border-[#203653] rounded-lg px-3 py-2 text-xs text-white" />
                </div>
                <button type="submit" class="px-4 py-2 rounded-lg bg-[#1769D2] text-white text-xs font-semibold cursor-pointer">
                  Save Profile
                </button>
              </form>
            </div>
          </div>
        }

        <!-- TAB: WALLET & DOUBLE-ENTRY LEDGER -->
        @if (activeTab() === 'WALLET') {
          <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div class="bg-[#0E1C33] border border-[#203653] rounded-xl p-5 space-y-4">
              <h2 class="text-sm font-bold uppercase tracking-wide text-white">Sandbox Deposit &amp; Withdrawal</h2>
              <p class="text-xs text-[#AAB5C6]">
                Uses tokenized sandbox payment references (raw card PANs are never stored). All entries post atomically to the double-entry ledger.
              </p>

              <form [formGroup]="depositForm" (ngSubmit)="submitDeposit()" class="space-y-3 bg-[#0B1729] border border-[#203653] rounded-xl p-4">
                <div class="text-xs font-semibold text-white">Deposit Sandbox Funds</div>
                <div class="flex gap-2">
                  <input
                    type="number"
                    min="5"
                    max="10000"
                    formControlName="amountDollars"
                    class="flex-1 bg-[#12213A] border border-[#203653] rounded-lg px-3 py-2 text-sm font-mono text-white"
                  />
                  <button type="submit" class="px-4 py-2 rounded-lg bg-[#22A45A] hover:bg-[#1c8a4b] text-white text-xs font-semibold cursor-pointer">
                    Deposit
                  </button>
                </div>
                <div class="flex gap-2">
                  @for (amt of [50, 100, 250, 500]; track amt) {
                    <button
                      type="button"
                      (click)="depositForm.patchValue({amountDollars: amt})"
                      class="px-2.5 py-1 rounded bg-[#12213A] border border-[#203653] text-xs font-mono text-slate-200 cursor-pointer"
                    >
                      +\${{ amt }}
                    </button>
                  }
                </div>
              </form>

              <form [formGroup]="withdrawForm" (ngSubmit)="submitWithdraw()" class="space-y-3 bg-[#0B1729] border border-[#203653] rounded-xl p-4">
                <div class="text-xs font-semibold text-white">Withdraw Available Funds (Min $10)</div>
                <div class="flex gap-2">
                  <input
                    type="number"
                    min="10"
                    formControlName="amountDollars"
                    class="flex-1 bg-[#12213A] border border-[#203653] rounded-lg px-3 py-2 text-sm font-mono text-white"
                  />
                  <button type="submit" class="px-4 py-2 rounded-lg bg-[#1769D2] hover:bg-[#1458b0] text-white text-xs font-semibold cursor-pointer">
                    Withdraw
                  </button>
                </div>
              </form>
            </div>

            <div class="bg-[#0E1C33] border border-[#203653] rounded-xl p-5 space-y-3">
              <h2 class="text-sm font-bold uppercase tracking-wide text-white">Double-Entry Customer Ledger</h2>
              @if (ledgerEntries().length === 0) {
                <p class="text-xs text-[#AAB5C6] py-6 text-center">No ledger transactions posted yet.</p>
              } @else {
                <div class="max-h-80 overflow-y-auto divide-y divide-[#203653] text-xs">
                  @for (entry of ledgerEntries(); track entry.id) {
                    <div class="py-2.5 flex items-center justify-between gap-2">
                      <div class="min-w-0">
                        <div class="font-medium text-white truncate">{{ entry.description }}</div>
                        <div class="text-[11px] font-mono text-[#AAB5C6]">{{ entry.type }} · {{ entry.account }}</div>
                      </div>
                      <span
                        class="font-mono font-bold tabular-nums shrink-0"
                        [class.text-[#22A45A]]="entry.direction === 'CREDIT'"
                        [class.text-slate-300]="entry.direction === 'DEBIT'"
                      >
                        {{ entry.direction === 'CREDIT' ? '+' : '-' }}{{ money(entry.amountCents) }}
                      </span>
                    </div>
                  }
                </div>
              }
            </div>
          </div>
        }

        <!-- TAB: MY BETS -->
        @if (activeTab() === 'MY_BETS') {
          <div class="bg-[#0E1C33] border border-[#203653] rounded-xl p-5 space-y-4">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <h2 class="text-sm font-bold uppercase tracking-wide text-white">Betting History &amp; Settlements</h2>
              <div class="flex gap-1.5 flex-wrap">
                @for (st of ['ALL', 'OPEN', 'WON', 'LOST', 'VOID', 'CASHED_OUT']; track st) {
                  <button
                    type="button"
                    (click)="betStatusFilter.set(st)"
                    class="px-2.5 py-1 rounded text-[11px] font-semibold cursor-pointer"
                    [class.bg-[#1769D2]]="betStatusFilter() === st"
                    [class.text-white]="betStatusFilter() === st"
                    [class.bg-[#0B1729]]="betStatusFilter() !== st"
                    [class.text-[#AAB5C6]]="betStatusFilter() !== st"
                  >
                    {{ st }}
                  </button>
                }
              </div>
            </div>

            @if (filteredBets().length === 0) {
              <p class="text-xs text-[#AAB5C6] py-6 text-center">No bets match this category.</p>
            } @else {
              <div class="space-y-3">
                @for (bet of filteredBets(); track bet.id) {
                  <div class="bg-[#0B1729] border border-[#203653] rounded-xl p-4 space-y-2">
                    <div class="flex items-center justify-between text-xs">
                      <span class="font-mono text-[#AAB5C6]">{{ bet.id }} · {{ bet.betType }} · {{ bet.stateCode }}</span>
                      <span
                        class="font-bold"
                        [class.text-[#22A45A]]="bet.status === 'WON' || bet.status === 'CASHED_OUT'"
                        [class.text-[#E50926]]="bet.status === 'LOST'"
                        [class.text-[#1769D2]]="bet.status === 'OPEN'"
                      >
                        {{ bet.status }}
                      </span>
                    </div>
                    @for (s of bet.selections; track s.selectionId) {
                      <div class="flex justify-between text-xs">
                        <span class="text-white">{{ s.selectionName }} <span class="text-[#AAB5C6]">({{ s.eventTitle }} · {{ s.marketName }})</span></span>
                        <span class="font-mono tabular-nums text-white">{{ fmtAm(s.acceptedAmericanOdds) }}</span>
                      </div>
                    }
                    <div class="pt-2 border-t border-[#203653] flex items-center justify-between text-xs">
                      <div class="flex gap-4 font-mono tabular-nums">
                        <span>Stake: <strong class="text-white">{{ money(bet.stakeCents) }}</strong></span>
                        <span>Potential: <strong class="text-white">{{ money(bet.potentialPayoutCents) }}</strong></span>
                        @if (bet.status !== 'OPEN') {
                          <span>Settled: <strong class="text-[#22A45A]">{{ money(bet.settledPayoutCents) }}</strong></span>
                        }
                      </div>
                      @if (bet.status === 'OPEN') {
                        <button
                          type="button"
                          (click)="cashOut(bet.id)"
                          class="px-3 py-1 rounded bg-[#203653] hover:bg-[#1769D2] text-white text-xs font-semibold cursor-pointer"
                        >
                          Cash Out ({{ money(bet.stakeCents * 0.9) }})
                        </button>
                      }
                    </div>
                  </div>
                }
              </div>
            }
          </div>
        }

        <!-- TAB: CASINO HISTORY -->
        @if (activeTab() === 'CASINO') {
          <div class="bg-[#0E1C33] border border-[#203653] rounded-xl p-5 space-y-3">
            <h2 class="text-sm font-bold uppercase tracking-wide text-white">Sandbox Casino Round History</h2>
            @if (casinoRounds().length === 0) {
              <p class="text-xs text-[#AAB5C6] py-6 text-center">No sandbox casino rounds played yet.</p>
            } @else {
              <div class="divide-y divide-[#203653] text-xs">
                @for (r of casinoRounds(); track r.id) {
                  <div class="py-2.5 flex items-center justify-between gap-2">
                    <div>
                      <div class="font-semibold text-white">{{ r.gameTitle }}</div>
                      <div class="text-[#AAB5C6]">{{ r.summary }}</div>
                    </div>
                    <div class="text-right font-mono tabular-nums">
                      <div class="text-slate-300">Wager: {{ money(r.wagerCents) }}</div>
                      <div [class.text-[#22A45A]]="r.winCents > 0" [class.text-[#AAB5C6]]="r.winCents === 0">
                        Return: {{ money(r.winCents) }}
                      </div>
                    </div>
                  </div>
                }
              </div>
            }
          </div>
        }

        <!-- TAB: RESPONSIBLE GAMBLING -->
        @if (activeTab() === 'RESPONSIBLE_GAMING') {
          <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div class="bg-[#0E1C33] border border-[#203653] rounded-xl p-5 space-y-3">
              <h2 class="text-sm font-bold uppercase tracking-wide text-white">Server-Enforced Player Limits</h2>
              <form [formGroup]="limitsForm" (ngSubmit)="saveLimits()" class="space-y-3">
                <div class="grid grid-cols-2 gap-3">
                  <div>
                    <label for="lim-dep" class="block text-xs text-[#AAB5C6] mb-1">Daily Deposit Limit ($)</label>
                    <input id="lim-dep" type="number" formControlName="dailyDepositDollars" class="w-full bg-[#0B1729] border border-[#203653] rounded-lg px-3 py-2 text-xs font-mono text-white" />
                  </div>
                  <div>
                    <label for="lim-wag" class="block text-xs text-[#AAB5C6] mb-1">Daily Wager Limit ($)</label>
                    <input id="lim-wag" type="number" formControlName="dailyWagerDollars" class="w-full bg-[#0B1729] border border-[#203653] rounded-lg px-3 py-2 text-xs font-mono text-white" />
                  </div>
                  <div>
                    <label for="lim-loss" class="block text-xs text-[#AAB5C6] mb-1">Weekly Loss Limit ($)</label>
                    <input id="lim-loss" type="number" formControlName="weeklyLossDollars" class="w-full bg-[#0B1729] border border-[#203653] rounded-lg px-3 py-2 text-xs font-mono text-white" />
                  </div>
                  <div>
                    <label for="lim-rc" class="block text-xs text-[#AAB5C6] mb-1">Reality Check (Minutes)</label>
                    <input id="lim-rc" type="number" formControlName="realityCheckMinutes" class="w-full bg-[#0B1729] border border-[#203653] rounded-lg px-3 py-2 text-xs font-mono text-white" />
                  </div>
                </div>
                <label class="flex items-center gap-2 text-xs text-slate-200">
                  <input type="checkbox" formControlName="marketingOptOut" class="rounded" />
                  <span>Opt out of all promotional offers &amp; marketing notifications</span>
                </label>
                <button type="submit" class="px-4 py-2 rounded-lg bg-[#1769D2] text-white text-xs font-semibold cursor-pointer">
                  Update Limits
                </button>
              </form>
            </div>

            <div class="bg-[#0E1C33] border border-[#203653] rounded-xl p-5 space-y-4">
              <h2 class="text-sm font-bold uppercase tracking-wide text-white">Cool-Off Time-Out &amp; Self-Exclusion</h2>
              <p class="text-xs text-[#AAB5C6]">
                Activating a time-out or self-exclusion immediately blocks all sports wagering, casino access, deposits, and promotional offers on the backend.
              </p>
              <div class="flex flex-wrap gap-3">
                <button
                  type="button"
                  (click)="triggerExclusion('TIMEOUT_7D')"
                  class="px-4 py-2 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold cursor-pointer"
                >
                  Activate 7-Day Time-Out
                </button>
                <button
                  type="button"
                  (click)="triggerExclusion('SELF_EXCLUDE_6M')"
                  class="px-4 py-2 rounded-lg bg-[#E50926] hover:bg-[#c80720] text-white text-xs font-semibold cursor-pointer"
                >
                  Self-Exclude (6 Months)
                </button>
              </div>
              <div class="p-3 rounded-lg bg-[#0B1729] border border-[#203653] text-xs text-[#AAB5C6] space-y-1">
                <div class="font-semibold text-white">Support Resources</div>
                <div>National Council on Problem Gambling: 1-800-GAMBLER (1-800-426-2537)</div>
                <div>Confidential help available 24/7 across all US jurisdictions.</div>
              </div>
            </div>
          </div>
        }

        <!-- TAB: SECURITY & MFA -->
        @if (activeTab() === 'SECURITY') {
          <div class="bg-[#0E1C33] border border-[#203653] rounded-xl p-5 space-y-4 max-w-xl">
            <h2 class="text-sm font-bold uppercase tracking-wide text-white">Account Security &amp; Multi-Factor Authentication</h2>
            <div class="flex items-center justify-between p-4 rounded-xl bg-[#0B1729] border border-[#203653]">
              <div>
                <div class="text-sm font-semibold text-white">Two-Factor Authentication (MFA)</div>
                <div class="text-xs text-[#AAB5C6]">Sandbox verification code: 424242</div>
              </div>
              <button
                type="button"
                (click)="toggleMfa()"
                class="px-4 py-1.5 rounded-lg text-xs font-semibold cursor-pointer"
                [class.bg-[#22A45A]]="auth.user()?.mfaEnabled"
                [class.bg-[#203653]]="!auth.user()?.mfaEnabled"
              >
                {{ auth.user()?.mfaEnabled ? 'MFA Enabled (Disable)' : 'Enable MFA' }}
              </button>
            </div>
          </div>
        }
      }
    </div>
  `,
})
export class AccountPage implements OnInit {
  readonly auth = inject(AuthStore);
  private readonly http = inject(HttpClient);

  readonly activeTab = signal<'OVERVIEW' | 'WALLET' | 'MY_BETS' | 'CASINO' | 'RESPONSIBLE_GAMING' | 'SECURITY'>('OVERVIEW');
  readonly betStatusFilter = signal('ALL');
  readonly bets = signal<BetRecord[]>([]);
  readonly ledgerEntries = signal<LedgerEntryItem[]>([]);
  readonly casinoRounds = signal<CasinoRoundItem[]>([]);

  readonly tabs: {key: 'OVERVIEW' | 'WALLET' | 'MY_BETS' | 'CASINO' | 'RESPONSIBLE_GAMING' | 'SECURITY'; label: string}[] = [
    {key: 'OVERVIEW', label: 'Overview & KYC'},
    {key: 'WALLET', label: 'Wallet & Ledger'},
    {key: 'MY_BETS', label: 'My Bets'},
    {key: 'CASINO', label: 'Casino History'},
    {key: 'RESPONSIBLE_GAMING', label: 'Responsible Gaming'},
    {key: 'SECURITY', label: 'Security & MFA'},
  ];

  readonly filteredBets = computed(() => {
    const f = this.betStatusFilter();
    return this.bets().filter((b) => f === 'ALL' || b.status === f);
  });

  readonly kycForm = new FormGroup({
    documentType: new FormControl('DRIVERS_LICENSE', [Validators.required]),
    last4Ssn: new FormControl('4829', [Validators.required, Validators.pattern(/^\d{4}$/)]),
  });

  readonly profileForm = new FormGroup({
    fullName: new FormControl(''),
    stateCode: new FormControl('NJ'),
    address: new FormControl(''),
  });

  readonly depositForm = new FormGroup({
    amountDollars: new FormControl(500, [Validators.required, Validators.min(5)]),
  });

  readonly withdrawForm = new FormGroup({
    amountDollars: new FormControl(50, [Validators.required, Validators.min(10)]),
  });

  readonly limitsForm = new FormGroup({
    dailyDepositDollars: new FormControl<number | null>(2500),
    dailyWagerDollars: new FormControl<number | null>(5000),
    weeklyLossDollars: new FormControl<number | null>(2000),
    realityCheckMinutes: new FormControl<number | null>(60),
    marketingOptOut: new FormControl(false),
  });

  async ngOnInit() {
    if (!this.auth.isAuthenticated()) return;
    await this.loadAll();
  }

  setTab(tab: 'OVERVIEW' | 'WALLET' | 'MY_BETS' | 'CASINO' | 'RESPONSIBLE_GAMING' | 'SECURITY') {
    this.activeTab.set(tab);
    if (this.auth.isAuthenticated()) {
      this.loadAll();
    }
  }

  async loadAll() {
    const headers = this.auth.authHeaders();
    const u = this.auth.user();
    if (u) {
      this.profileForm.patchValue({
        fullName: u.fullName,
        stateCode: u.stateCode,
        address: u.address,
      });
      this.limitsForm.patchValue({
        dailyDepositDollars: u.limits.dailyDepositLimitCents ? u.limits.dailyDepositLimitCents / 100 : null,
        dailyWagerDollars: u.limits.dailyWagerLimitCents ? u.limits.dailyWagerLimitCents / 100 : null,
        weeklyLossDollars: u.limits.weeklyLossLimitCents ? u.limits.weeklyLossLimitCents / 100 : null,
        realityCheckMinutes: u.limits.realityCheckMinutes,
        marketingOptOut: u.limits.marketingOptOut,
      });
    }
    const [walletRes, betsRes, casinoRes] = await Promise.all([
      firstValueFrom(this.http.get<{wallet: WalletRecord; ledgerEntries: LedgerEntryItem[]}>('/api/wallet', {headers})),
      firstValueFrom(this.http.get<{bets: BetRecord[]}>('/api/bets', {headers})),
      firstValueFrom(this.http.get<{rounds: CasinoRoundItem[]}>('/api/casino/history', {headers})),
    ]);
    this.auth.updateWallet(walletRes.wallet);
    this.ledgerEntries.set(walletRes.ledgerEntries);
    this.bets.set(betsRes.bets);
    this.casinoRounds.set(casinoRes.rounds);
  }

  async submitKyc() {
    if (this.kycForm.invalid) {
      this.auth.showToast('Enter any 4 digits for sandbox KYC simulation.', 'error');
      return;
    }
    const res = await firstValueFrom(
      this.http.post<{user: UserProfile; message: string}>(
        '/api/account/kyc',
        this.kycForm.getRawValue(),
        {headers: this.auth.authHeaders()},
      ),
    );
    this.auth.updateUser(res.user);
    this.auth.showToast(res.message, 'success');
  }

  async saveProfile() {
    const res = await firstValueFrom(
      this.http.put<{user: UserProfile}>('/api/account/profile', this.profileForm.getRawValue(), {
        headers: this.auth.authHeaders(),
      }),
    );
    this.auth.updateUser(res.user);
    this.auth.showToast('Profile updated.', 'success');
  }

  async submitDeposit() {
    const amt = Number(this.depositForm.getRawValue().amountDollars || 0);
    try {
      const res = await firstValueFrom(
        this.http.post<{wallet: WalletRecord}>(
          '/api/wallet/deposit',
          {amountCents: Math.round(amt * 100), idempotencyKey: `dep_${Date.now()}`},
          {headers: this.auth.authHeaders()},
        ),
      );
      this.auth.updateWallet(res.wallet);
      this.auth.showToast(`Deposited ${formatMoney(Math.round(amt * 100))} sandbox funds.`, 'success');
      await this.loadAll();
    } catch (err: unknown) {
      this.auth.showToast((err as {error?: {error?: string}})?.error?.error || 'Deposit failed.', 'error');
    }
  }

  async submitWithdraw() {
    const amt = Number(this.withdrawForm.getRawValue().amountDollars || 0);
    try {
      const res = await firstValueFrom(
        this.http.post<{wallet: WalletRecord}>(
          '/api/wallet/withdraw',
          {amountCents: Math.round(amt * 100)},
          {headers: this.auth.authHeaders()},
        ),
      );
      this.auth.updateWallet(res.wallet);
      this.auth.showToast(`Withdrew ${formatMoney(Math.round(amt * 100))}.`, 'success');
      await this.loadAll();
    } catch (err: unknown) {
      this.auth.showToast((err as {error?: {error?: string}})?.error?.error || 'Withdrawal failed.', 'error');
    }
  }

  async cashOut(betId: string) {
    try {
      const res = await firstValueFrom(
        this.http.post<{wallet: WalletRecord}>(`/api/bets/${betId}/cashout`, {}, {headers: this.auth.authHeaders()}),
      );
      this.auth.updateWallet(res.wallet);
      this.auth.showToast('Bet cashed out.', 'success');
      await this.loadAll();
    } catch (err: unknown) {
      this.auth.showToast((err as {error?: {error?: string}})?.error?.error || 'Cash out failed.', 'error');
    }
  }

  async saveLimits() {
    const val = this.limitsForm.getRawValue();
    const res = await firstValueFrom(
      this.http.put<{user: UserProfile}>(
        '/api/account/limits',
        {
          dailyDepositLimitCents: val.dailyDepositDollars ? Math.round(val.dailyDepositDollars * 100) : null,
          dailyWagerLimitCents: val.dailyWagerDollars ? Math.round(val.dailyWagerDollars * 100) : null,
          weeklyLossLimitCents: val.weeklyLossDollars ? Math.round(val.weeklyLossDollars * 100) : null,
          realityCheckMinutes: val.realityCheckMinutes,
          marketingOptOut: Boolean(val.marketingOptOut),
        },
        {headers: this.auth.authHeaders()},
      ),
    );
    this.auth.updateUser(res.user);
    this.auth.showToast('Responsible gambling limits saved on server.', 'success');
  }

  async triggerExclusion(mode: 'TIMEOUT_7D' | 'SELF_EXCLUDE_6M') {
    const res = await firstValueFrom(
      this.http.post<{user: UserProfile}>('/api/account/self-exclude', {mode}, {headers: this.auth.authHeaders()}),
    );
    this.auth.updateUser(res.user);
    this.auth.showToast('Responsible gambling restriction activated.', 'info');
  }

  async toggleMfa() {
    const res = await firstValueFrom(
      this.http.post<{user: UserProfile}>('/api/auth/mfa/toggle', {}, {headers: this.auth.authHeaders()}),
    );
    this.auth.updateUser(res.user);
    this.auth.showToast(`MFA ${res.user.mfaEnabled ? 'enabled (Code: 424242)' : 'disabled'}.`, 'success');
  }

  money(cents: number) {
    return formatMoney(cents);
  }

  fmtAm(am: number) {
    return formatAmerican(am);
  }
}
