import {ChangeDetectionStrategy, Component, OnInit, inject, signal} from '@angular/core';
import {HttpClient} from '@angular/common/http';
import {FormControl, FormGroup, ReactiveFormsModule, Validators} from '@angular/forms';
import {MatIconModule} from '@angular/material/icon';
import {firstValueFrom} from 'rxjs';
import {AuthStore} from '../services/auth-store';
import {SportsbookStore} from '../services/sportsbook-store';
import {CasinoGameRecord, EventRecord, PromotionRecord, ProviderFeedHealth, formatAmerican, formatMoney} from '../models/betamerica.models';

interface AdminKpis {
  registeredCustomers: number;
  activeCustomers: number;
  activeEvents: number;
  openBetsCount: number;
  settledBetsCount: number;
  depositsCents: number;
  withdrawalsCents: number;
  walletLiabilitiesCents: number;
  sportsbookRevenueCents: number;
  casinoRevenueCents: number;
  grossGamingRevenueCents: number;
  promoLiabilitiesCents: number;
  openComplianceTasks: number;
}

@Component({
  selector: 'app-admin-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, MatIconModule],
  template: `
    <div class="space-y-4">
      @if (!auth.adminToken()) {
        <section class="max-w-md mx-auto bg-[#0E1C33] border border-[#203653] rounded-2xl p-6 space-y-4">
          <div class="flex items-center gap-2.5">
            <mat-icon class="text-[#E50926]">admin_panel_settings</mat-icon>
            <div>
              <h1 class="font-display font-bold text-xl uppercase text-white">BETAMERICA Staff &amp; Trading Portal</h1>
              <p class="text-xs text-[#AAB5C6]">Separate RBAC-protected administration console</p>
            </div>
          </div>

          @if (authError()) {
            <div class="p-3 rounded-lg bg-[#E50926]/15 border border-[#E50926]/40 text-xs text-red-200">
              {{ authError() }}
            </div>
          }

          @if (!bootstrapStatus().claimed) {
            <div class="p-3 rounded-lg bg-[#1769D2]/15 border border-[#1769D2]/40 text-xs text-blue-100">
              First-run setup: Claim the staff administrator credential for this sandbox instance (or set <code>ADMIN_PASSCODE</code> in environment secrets).
            </div>
            <form [formGroup]="bootstrapForm" (ngSubmit)="claimAdmin()" class="space-y-3">
              <div>
                <label for="adm-email" class="block text-xs text-[#AAB5C6] mb-1">Staff Email</label>
                <input id="adm-email" type="email" formControlName="email" class="w-full bg-[#0B1729] border border-[#203653] rounded-lg px-3 py-2 text-sm text-white" />
              </div>
              <div>
                <label for="adm-pass1" class="block text-xs text-[#AAB5C6] mb-1">Choose Admin Passcode (8+ chars)</label>
                <input id="adm-pass1" type="password" formControlName="passcode" class="w-full bg-[#0B1729] border border-[#203653] rounded-lg px-3 py-2 text-sm text-white" />
              </div>
              <button type="submit" class="w-full py-2.5 rounded-lg bg-[#E50926] text-white text-xs font-bold uppercase tracking-wider cursor-pointer">
                Initialize Admin Console
              </button>
            </form>
          } @else {
            <form [formGroup]="loginForm" (ngSubmit)="loginAdmin()" class="space-y-3">
              <div>
                <label for="adm-pass2" class="block text-xs text-[#AAB5C6] mb-1">Staff Passcode</label>
                <input id="adm-pass2" type="password" formControlName="passcode" class="w-full bg-[#0B1729] border border-[#203653] rounded-lg px-3 py-2 text-sm text-white" />
              </div>
              <button type="submit" class="w-full py-2.5 rounded-lg bg-[#1769D2] text-white text-xs font-bold uppercase tracking-wider cursor-pointer">
                Authenticate Staff Session
              </button>
            </form>
          }
        </section>
      } @else {
        <!-- Admin Top Bar & Tabs -->
        <section class="bg-[#0E1C33] border border-[#203653] rounded-xl p-4 space-y-3">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h1 class="font-display font-bold text-2xl uppercase text-white">BETAMERICA OPERATIONS &amp; TRADING</h1>
              <p class="text-xs text-[#AAB5C6]">Feed: {{ feedHealth()?.status }} · Real-time Risk, Settlement &amp; Compliance</p>
            </div>
            <button
              type="button"
              (click)="logoutAdmin()"
              class="px-3 py-1.5 rounded-lg border border-[#2E486B] text-xs text-slate-200 cursor-pointer"
            >
              Lock Admin Console
            </button>
          </div>

          <div class="flex items-center gap-1.5 overflow-x-auto pt-2 border-t border-[#203653]">
            @for (t of adminTabs; track t.key) {
              <button
                type="button"
                (click)="setTab(t.key)"
                class="px-3.5 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap cursor-pointer"
                [class.bg-[#1769D2]]="activeTab() === t.key"
                [class.text-white]="activeTab() === t.key"
                [class.bg-[#0B1729]]="activeTab() !== t.key"
                [class.text-[#AAB5C6]]="activeTab() !== t.key"
              >
                {{ t.label }}
              </button>
            }
          </div>
        </section>

        <!-- OVERVIEW KPIs -->
        @if (activeTab() === 'OVERVIEW' && kpis(); as k) {
          <div class="grid grid-cols-2 md:grid-cols-4 gap-3">
            <div class="bg-[#0E1C33] border border-[#203653] rounded-xl p-4">
              <div class="text-xs text-[#AAB5C6]">Registered / Active</div>
              <div class="font-mono font-bold text-xl text-white tabular-nums mt-1">{{ k.registeredCustomers }} / {{ k.activeCustomers }}</div>
            </div>
            <div class="bg-[#0E1C33] border border-[#203653] rounded-xl p-4">
              <div class="text-xs text-[#AAB5C6]">Open / Settled Bets</div>
              <div class="font-mono font-bold text-xl text-white tabular-nums mt-1">{{ k.openBetsCount }} / {{ k.settledBetsCount }}</div>
            </div>
            <div class="bg-[#0E1C33] border border-[#203653] rounded-xl p-4">
              <div class="text-xs text-[#AAB5C6]">Wallet Liabilities</div>
              <div class="font-mono font-bold text-xl text-amber-300 tabular-nums mt-1">{{ money(k.walletLiabilitiesCents) }}</div>
            </div>
            <div class="bg-[#0E1C33] border border-[#203653] rounded-xl p-4">
              <div class="text-xs text-[#AAB5C6]">Total GGR (Sports + Casino)</div>
              <div class="font-mono font-bold text-xl text-[#22A45A] tabular-nums mt-1">{{ money(k.grossGamingRevenueCents) }}</div>
            </div>
            <div class="bg-[#0E1C33] border border-[#203653] rounded-xl p-4">
              <div class="text-xs text-[#AAB5C6]">Total Deposits</div>
              <div class="font-mono font-bold text-lg text-white tabular-nums mt-1">{{ money(k.depositsCents) }}</div>
            </div>
            <div class="bg-[#0E1C33] border border-[#203653] rounded-xl p-4">
              <div class="text-xs text-[#AAB5C6]">Total Withdrawals</div>
              <div class="font-mono font-bold text-lg text-white tabular-nums mt-1">{{ money(k.withdrawalsCents) }}</div>
            </div>
            <div class="bg-[#0E1C33] border border-[#203653] rounded-xl p-4">
              <div class="text-xs text-[#AAB5C6]">Sportsbook Revenue</div>
              <div class="font-mono font-bold text-lg text-white tabular-nums mt-1">{{ money(k.sportsbookRevenueCents) }}</div>
            </div>
            <div class="bg-[#0E1C33] border border-[#203653] rounded-xl p-4">
              <div class="text-xs text-[#AAB5C6]">Pending KYC Tasks</div>
              <div class="font-mono font-bold text-lg text-amber-400 tabular-nums mt-1">{{ k.openComplianceTasks }}</div>
            </div>
          </div>
        }

        <!-- TRADING & SETTLEMENT -->
        @if (activeTab() === 'TRADING') {
          <div class="bg-[#0E1C33] border border-[#203653] rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <div class="text-sm font-bold text-white">Provider Feed Health Monitor</div>
              <div class="text-xs text-[#AAB5C6]">
                Status: <strong class="text-white">{{ feedHealth()?.status }}</strong> · Disconnecting auto-suspends live markets.
              </div>
            </div>
            <div class="flex gap-2">
              <button
                type="button"
                (click)="toggleFeed(false)"
                class="px-3 py-1.5 rounded-lg bg-[#E50926] text-white text-xs font-semibold cursor-pointer"
              >
                Simulate Feed Outage
              </button>
              <button
                type="button"
                (click)="toggleFeed(true)"
                class="px-3 py-1.5 rounded-lg bg-[#22A45A] text-white text-xs font-semibold cursor-pointer"
              >
                Restore Feed
              </button>
            </div>
          </div>

          <div class="space-y-3">
            @for (ev of events(); track ev.id) {
              <div class="bg-[#0E1C33] border border-[#203653] rounded-xl p-4 space-y-3">
                <div class="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div class="text-sm font-bold text-white">{{ ev.homeTeam }} vs {{ ev.awayTeam }}</div>
                    <div class="text-xs text-[#AAB5C6]">{{ ev.competitionName }} · Status: {{ ev.status }} · {{ ev.clock }}</div>
                  </div>
                  <div class="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      (click)="suspendEvent(ev.id, ev.status !== 'SUSPENDED')"
                      class="px-2.5 py-1 rounded bg-[#203653] hover:bg-[#2A476E] text-xs text-white cursor-pointer"
                    >
                      {{ ev.status === 'SUSPENDED' ? 'Reopen Event' : 'Suspend Event' }}
                    </button>
                    <button
                      type="button"
                      (click)="settleEvent(ev.id, 'HOME')"
                      class="px-2.5 py-1 rounded bg-[#22A45A] text-xs text-white font-semibold cursor-pointer"
                    >
                      Settle Home Win
                    </button>
                    <button
                      type="button"
                      (click)="settleEvent(ev.id, 'AWAY')"
                      class="px-2.5 py-1 rounded bg-[#1769D2] text-xs text-white font-semibold cursor-pointer"
                    >
                      Settle Away Win
                    </button>
                    <button
                      type="button"
                      (click)="settleEvent(ev.id, 'VOID')"
                      class="px-2.5 py-1 rounded bg-slate-700 text-xs text-white cursor-pointer"
                    >
                      Void Event
                    </button>
                  </div>
                </div>

                @if (ev.markets[0]; as m) {
                  <div class="flex flex-wrap items-center gap-2 pt-2 border-t border-[#203653] text-xs">
                    <span class="text-[#AAB5C6]">{{ m.name }}:</span>
                    @for (s of m.selections; track s.id) {
                      <span class="px-2 py-1 rounded bg-[#0B1729] border border-[#203653] font-mono">
                        {{ s.shortName }} {{ fmtAm(s.americanOdds) }}
                      </span>
                    }
                  </div>
                }
              </div>
            }
          </div>
        }

        <!-- RISK EXPOSURE -->
        @if (activeTab() === 'RISK' && risk(); as r) {
          <div class="bg-[#0E1C33] border border-[#203653] rounded-xl p-5 space-y-4">
            <div class="flex items-center justify-between">
              <h2 class="text-sm font-bold uppercase text-white">Event Exposure &amp; Liability</h2>
              <span class="font-mono font-bold text-amber-300 tabular-nums">
                Total Potential Liability: {{ money(r.totalExposureCents) }}
              </span>
            </div>
            @if (r.eventExposures.length === 0) {
              <p class="text-xs text-[#AAB5C6]">No open sportsbook liabilities.</p>
            } @else {
              <div class="divide-y divide-[#203653] text-xs">
                @for (ex of r.eventExposures; track ex.eventId) {
                  <div class="py-2.5 flex items-center justify-between">
                    <span class="text-white font-medium">{{ ex.eventTitle }} ({{ ex.betCount }} legs)</span>
                    <span class="font-mono font-bold text-amber-300 tabular-nums">{{ money(ex.exposureCents) }}</span>
                  </div>
                }
              </div>
            }
          </div>
        }

        <!-- CUSTOMERS & KYC -->
        @if (activeTab() === 'CUSTOMERS') {
          <div class="bg-[#0E1C33] border border-[#203653] rounded-xl p-5 space-y-3">
            <h2 class="text-sm font-bold uppercase text-white">Customer Administration</h2>
            @if (customers().length === 0) {
              <p class="text-xs text-[#AAB5C6]">No registered customers yet.</p>
            } @else {
              <div class="divide-y divide-[#203653] text-xs">
                @for (c of customers(); track c.id) {
                  <div class="py-3 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div class="font-semibold text-white">{{ c.fullName }} ({{ c.email }})</div>
                      <div class="text-[#AAB5C6]">
                        {{ c.stateCode }} · KYC: {{ c.kycStatus }} · Status: {{ c.accountStatus }} · Balance: {{ money(c.wallet?.availableCents ?? 0) }}
                      </div>
                    </div>
                    <div class="flex gap-2">
                      <button
                        type="button"
                        (click)="updateCustomerKyc(c.id, 'VERIFIED')"
                        class="px-2.5 py-1 rounded bg-[#22A45A] text-white font-semibold cursor-pointer"
                      >
                        Approve KYC
                      </button>
                      <button
                        type="button"
                        (click)="updateCustomerKyc(c.id, 'RESTRICTED')"
                        class="px-2.5 py-1 rounded bg-[#E50926] text-white font-semibold cursor-pointer"
                      >
                        Restrict
                      </button>
                    </div>
                  </div>
                }
              </div>
            }
          </div>
        }

        <!-- CASINO & PROMOTIONS -->
        @if (activeTab() === 'CASINO_PROMOS') {
          <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div class="bg-[#0E1C33] border border-[#203653] rounded-xl p-5 space-y-3">
              <h2 class="text-sm font-bold uppercase text-white">Casino Game Availability</h2>
              <div class="divide-y divide-[#203653] text-xs">
                @for (g of casinoGames(); track g.id) {
                  <div class="py-2.5 flex items-center justify-between">
                    <span class="text-white font-medium">{{ g.title }} ({{ g.category }})</span>
                    <button
                      type="button"
                      (click)="toggleCasinoGame(g.id)"
                      class="px-3 py-1 rounded font-semibold cursor-pointer"
                      [class.bg-[#22A45A]]="g.enabled"
                      [class.bg-slate-700]="!g.enabled"
                    >
                      {{ g.enabled ? 'Enabled' : 'Disabled' }}
                    </button>
                  </div>
                }
              </div>
            </div>

            <div class="bg-[#0E1C33] border border-[#203653] rounded-xl p-5 space-y-3">
              <h2 class="text-sm font-bold uppercase text-white">Promotion Campaigns</h2>
              <form [formGroup]="promoForm" (ngSubmit)="createPromo()" class="flex gap-2">
                <input type="text" formControlName="title" placeholder="Promo title" class="flex-1 bg-[#0B1729] border border-[#203653] rounded-lg px-2.5 py-1.5 text-xs text-white" />
                <input type="text" formControlName="code" placeholder="CODE" class="w-24 bg-[#0B1729] border border-[#203653] rounded-lg px-2.5 py-1.5 text-xs font-mono text-white" />
                <button type="submit" class="px-3 py-1.5 rounded-lg bg-[#1769D2] text-white text-xs font-semibold cursor-pointer">Add</button>
              </form>
              <div class="divide-y divide-[#203653] text-xs">
                @for (p of promotions(); track p.id) {
                  <div class="py-2.5 flex items-center justify-between gap-2">
                    <div>
                      <div class="font-semibold text-white">{{ p.title }}</div>
                      <div class="text-[#AAB5C6] font-mono">{{ p.code }} · Redemptions: {{ p.redemptionCount }}</div>
                    </div>
                    <button
                      type="button"
                      (click)="togglePromo(p.id)"
                      class="px-3 py-1 rounded font-semibold cursor-pointer"
                      [class.bg-[#22A45A]]="p.active"
                      [class.bg-slate-700]="!p.active"
                    >
                      {{ p.active ? 'Active' : 'Suspended' }}
                    </button>
                  </div>
                }
              </div>
            </div>
          </div>
        }

        <!-- RECONCILIATION & AUDIT LOGS -->
        @if (activeTab() === 'RECONCILE_AUDIT') {
          <div class="bg-[#0E1C33] border border-[#203653] rounded-xl p-5 space-y-4">
            @if (reconcile(); as rec) {
              <div class="p-4 rounded-xl bg-[#0B1729] border border-[#22A45A]/50 flex flex-wrap items-center justify-between gap-3 text-xs">
                <div>
                  <div class="font-bold text-white">Double-Entry Ledger Integrity Verification</div>
                  <div class="text-[#AAB5C6]">Total Entries: {{ rec.entryCount }} · Discrepancy: {{ money(rec.discrepancyCents) }}</div>
                </div>
                <div class="font-mono font-bold tabular-nums text-[#22A45A]">
                  {{ rec.balanced ? 'BALANCED (DEBITS === CREDITS)' : 'IMBALANCE DETECTED' }} · {{ money(rec.totalDebitsCents) }}
                </div>
              </div>
            }

            <h2 class="text-sm font-bold uppercase text-white">Immutable Audit Trail</h2>
            <div class="max-h-96 overflow-y-auto divide-y divide-[#203653] text-xs">
              @for (log of auditLogs(); track log.id) {
                <div class="py-2 flex items-center justify-between gap-3">
                  <div class="min-w-0">
                    <span class="font-mono font-bold text-[#93C5FD]">{{ log.action }}</span>
                    <span class="text-[#AAB5C6]"> · {{ log.actorRole }} ({{ log.actorId }}) · {{ log.details }}</span>
                  </div>
                  <span class="font-mono text-[11px] text-slate-400 shrink-0">{{ log.createdAt }}</span>
                </div>
              }
            </div>
          </div>
        }
      }
    </div>
  `,
})
export class AdminPage implements OnInit {
  readonly auth = inject(AuthStore);
  private readonly sportsbook = inject(SportsbookStore);
  private readonly http = inject(HttpClient);

  readonly bootstrapStatus = signal<{envPasscodeConfigured: boolean; claimed: boolean}>({
    envPasscodeConfigured: false,
    claimed: false,
  });
  readonly authError = signal<string | null>(null);
  readonly activeTab = signal<'OVERVIEW' | 'TRADING' | 'RISK' | 'CUSTOMERS' | 'CASINO_PROMOS' | 'RECONCILE_AUDIT'>('OVERVIEW');

  readonly kpis = signal<AdminKpis | null>(null);
  readonly feedHealth = signal<ProviderFeedHealth | null>(null);
  readonly events = signal<EventRecord[]>([]);
  readonly risk = signal<{
    totalExposureCents: number;
    eventExposures: {eventId: string; eventTitle: string; exposureCents: number; betCount: number}[];
  } | null>(null);
  readonly customers = signal<
    {id: string; fullName: string; email: string; stateCode: string; kycStatus: string; accountStatus: string; wallet?: {availableCents: number}}[]
  >([]);
  readonly casinoGames = signal<CasinoGameRecord[]>([]);
  readonly promotions = signal<PromotionRecord[]>([]);
  readonly reconcile = signal<{balanced: boolean; totalDebitsCents: number; discrepancyCents: number; entryCount: number} | null>(null);
  readonly auditLogs = signal<{id: string; action: string; actorId: string; actorRole: string; details: string; createdAt: string}[]>([]);

  readonly adminTabs: {key: 'OVERVIEW' | 'TRADING' | 'RISK' | 'CUSTOMERS' | 'CASINO_PROMOS' | 'RECONCILE_AUDIT'; label: string}[] = [
    {key: 'OVERVIEW', label: 'Executive KPIs'},
    {key: 'TRADING', label: 'Sports Trading & Settlement'},
    {key: 'RISK', label: 'Risk Exposure'},
    {key: 'CUSTOMERS', label: 'Customers & KYC'},
    {key: 'CASINO_PROMOS', label: 'Casino & Promotions'},
    {key: 'RECONCILE_AUDIT', label: 'Ledger & Audit Logs'},
  ];

  readonly bootstrapForm = new FormGroup({
    email: new FormControl('director@betamerica.local', [Validators.required, Validators.email]),
    passcode: new FormControl('', [Validators.required, Validators.minLength(8)]),
  });

  readonly loginForm = new FormGroup({
    passcode: new FormControl('', [Validators.required]),
  });

  readonly promoForm = new FormGroup({
    title: new FormControl('', [Validators.required]),
    code: new FormControl('', [Validators.required]),
  });

  async ngOnInit() {
    const status = await firstValueFrom(
      this.http.get<{envPasscodeConfigured: boolean; claimed: boolean}>('/api/admin/bootstrap-status'),
    );
    this.bootstrapStatus.set(status);
    if (this.auth.adminToken()) {
      await this.loadAdminData();
    }
  }

  async claimAdmin() {
    if (this.bootstrapForm.invalid) {
      this.authError.set('Enter valid email and 8+ character passcode.');
      return;
    }
    this.authError.set(null);
    try {
      const res = await firstValueFrom(
        this.http.post<{token: string}>('/api/admin/bootstrap', this.bootstrapForm.getRawValue()),
      );
      this.auth.setAdminToken(res.token);
      this.bootstrapStatus.set({envPasscodeConfigured: false, claimed: true});
      await this.loadAdminData();
    } catch (err: unknown) {
      this.authError.set((err as {error?: {error?: string}})?.error?.error || 'Claim failed.');
    }
  }

  async loginAdmin() {
    this.authError.set(null);
    try {
      const res = await firstValueFrom(
        this.http.post<{token: string}>('/api/admin/login', this.loginForm.getRawValue()),
      );
      this.auth.setAdminToken(res.token);
      await this.loadAdminData();
    } catch (err: unknown) {
      this.authError.set((err as {error?: {error?: string}})?.error?.error || 'Authentication failed.');
    }
  }

  logoutAdmin() {
    this.auth.setAdminToken(null);
  }

  setTab(tab: 'OVERVIEW' | 'TRADING' | 'RISK' | 'CUSTOMERS' | 'CASINO_PROMOS' | 'RECONCILE_AUDIT') {
    this.activeTab.set(tab);
    this.loadAdminData();
  }

  async loadAdminData() {
    const headers = this.auth.adminHeaders();
    const [ov, rsk, cust, cas, prm, rec, aud] = await Promise.all([
      firstValueFrom(this.http.get<{kpis: AdminKpis; feedHealth: ProviderFeedHealth; events: EventRecord[]}>('/api/admin/overview', {headers})),
      firstValueFrom(this.http.get<{totalExposureCents: number; eventExposures: {eventId: string; eventTitle: string; exposureCents: number; betCount: number}[]}>('/api/admin/risk', {headers})),
      firstValueFrom(this.http.get<{customers: {id: string; fullName: string; email: string; stateCode: string; kycStatus: string; accountStatus: string; wallet?: {availableCents: number}}[]}>('/api/admin/customers', {headers})),
      firstValueFrom(this.http.get<{games: CasinoGameRecord[]}>('/api/admin/casino', {headers})),
      firstValueFrom(this.http.get<{promotions: PromotionRecord[]}>('/api/admin/promotions', {headers})),
      firstValueFrom(this.http.get<{balanced: boolean; totalDebitsCents: number; discrepancyCents: number; entryCount: number}>('/api/admin/ledger-reconcile', {headers})),
      firstValueFrom(this.http.get<{auditLogs: {id: string; action: string; actorId: string; actorRole: string; details: string; createdAt: string}[]}>('/api/admin/audit-logs', {headers})),
    ]);
    this.kpis.set(ov.kpis);
    this.feedHealth.set(ov.feedHealth);
    this.events.set(ov.events);
    this.risk.set(rsk);
    this.customers.set(cust.customers);
    this.casinoGames.set(cas.games);
    this.promotions.set(prm.promotions);
    this.reconcile.set(rec);
    this.auditLogs.set(aud.auditLogs);
  }

  async toggleFeed(connected: boolean) {
    await firstValueFrom(
      this.http.post('/api/admin/trading/feed-toggle', {connected}, {headers: this.auth.adminHeaders()}),
    );
    await this.loadAdminData();
    await this.sportsbook.loadCatalog();
    this.auth.showToast(`Live feed ${connected ? 'restored' : 'disconnected (live markets suspended)'}.`, 'info');
  }

  async suspendEvent(eventId: string, suspend: boolean) {
    await firstValueFrom(
      this.http.post(`/api/admin/trading/events/${eventId}/suspend`, {suspend}, {headers: this.auth.adminHeaders()}),
    );
    await this.loadAdminData();
    await this.sportsbook.loadCatalog();
  }

  async settleEvent(eventId: string, winner: 'HOME' | 'AWAY' | 'VOID') {
    const res = await firstValueFrom(
      this.http.post<{settledBetsCount: number}>(
        `/api/admin/trading/events/${eventId}/settle`,
        {winner},
        {headers: this.auth.adminHeaders()},
      ),
    );
    this.auth.showToast(`Settled event (${winner}). Bets settled: ${res.settledBetsCount}`, 'success');
    await this.loadAdminData();
    await this.sportsbook.loadCatalog();
    await this.auth.refreshAccount();
  }

  async updateCustomerKyc(customerId: string, kycStatus: string) {
    await firstValueFrom(
      this.http.post(`/api/admin/customers/${customerId}/kyc`, {kycStatus}, {headers: this.auth.adminHeaders()}),
    );
    await this.loadAdminData();
  }

  async toggleCasinoGame(gameId: string) {
    await firstValueFrom(
      this.http.post(`/api/admin/casino/games/${gameId}/toggle`, {}, {headers: this.auth.adminHeaders()}),
    );
    await this.loadAdminData();
  }

  async togglePromo(promoId: string) {
    await firstValueFrom(
      this.http.post(`/api/admin/promotions/${promoId}/toggle`, {}, {headers: this.auth.adminHeaders()}),
    );
    await this.loadAdminData();
  }

  async createPromo() {
    if (this.promoForm.invalid) return;
    await firstValueFrom(
      this.http.post('/api/admin/promotions', this.promoForm.getRawValue(), {headers: this.auth.adminHeaders()}),
    );
    this.promoForm.reset();
    await this.loadAdminData();
  }

  money(cents: number) {
    return formatMoney(cents);
  }

  fmtAm(am: number) {
    return formatAmerican(am);
  }
}
