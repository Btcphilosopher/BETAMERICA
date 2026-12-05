import {Injectable, computed, inject, signal} from '@angular/core';
import {HttpClient, HttpHeaders} from '@angular/common/http';
import {firstValueFrom} from 'rxjs';
import {OddsFormat, UserProfile, WalletRecord} from '../models/betamerica.models';

@Injectable({providedIn: 'root'})
export class AuthStore {
  private readonly http = inject(HttpClient);

  // Kept strictly in memory (never localStorage/sessionStorage)
  private readonly _token = signal<string | null>(null);
  private readonly _user = signal<UserProfile | null>(null);
  private readonly _wallet = signal<WalletRecord | null>(null);
  private readonly _adminToken = signal<string | null>(null);

  readonly selectedState = signal<string>('NJ');
  readonly oddsFormat = signal<OddsFormat>('AMERICAN');
  readonly authModalMode = signal<'LOGIN' | 'REGISTER' | null>(null);
  readonly searchModalOpen = signal<boolean>(false);
  readonly mobileSidebarOpen = signal<boolean>(false);
  readonly mobileSlipOpen = signal<boolean>(false);
  readonly toastMessage = signal<{text: string; type: 'success' | 'error' | 'info'} | null>(null);

  readonly token = this._token.asReadonly();
  readonly user = this._user.asReadonly();
  readonly wallet = this._wallet.asReadonly();
  readonly adminToken = this._adminToken.asReadonly();

  readonly isAuthenticated = computed(() => Boolean(this._token() && this._user()));
  readonly availableBalanceCents = computed(() => this._wallet()?.availableCents ?? 0);

  showToast(text: string, type: 'success' | 'error' | 'info' = 'info') {
    this.toastMessage.set({text, type});
    setTimeout(() => {
      if (this.toastMessage()?.text === text) {
        this.toastMessage.set(null);
      }
    }, 4000);
  }

  authHeaders(): HttpHeaders {
    const t = this._token();
    return t ? new HttpHeaders({Authorization: `Bearer ${t}`}) : new HttpHeaders();
  }

  adminHeaders(): HttpHeaders {
    const t = this._adminToken();
    return t ? new HttpHeaders({Authorization: `Bearer ${t}`}) : new HttpHeaders();
  }

  setAdminToken(token: string | null) {
    this._adminToken.set(token);
  }

  updateWallet(wallet: WalletRecord | null) {
    this._wallet.set(wallet);
  }

  updateUser(user: UserProfile | null) {
    this._user.set(user);
    if (user?.stateCode) {
      this.selectedState.set(user.stateCode);
    }
  }

  async login(email: string, password: string, mfaCode?: string) {
    const res = await firstValueFrom(
      this.http.post<{
        token?: string;
        user?: UserProfile;
        wallet?: WalletRecord;
        mfaRequired?: boolean;
        message?: string;
      }>('/api/auth/login', {email, password, mfaCode}),
    );
    if (res.mfaRequired) {
      return {mfaRequired: true, message: res.message};
    }
    if (res.token && res.user) {
      this._token.set(res.token);
      this._user.set(res.user);
      this._wallet.set(res.wallet ?? null);
      this.selectedState.set(res.user.stateCode);
      this.authModalMode.set(null);
      this.showToast(`Signed in as ${res.user.fullName}`, 'success');
    }
    return {mfaRequired: false};
  }

  async register(payload: {
    email: string;
    password: string;
    fullName: string;
    dateOfBirth: string;
    stateCode: string;
    address: string;
  }) {
    const res = await firstValueFrom(
      this.http.post<{token: string; user: UserProfile; wallet: WalletRecord}>(
        '/api/auth/register',
        payload,
      ),
    );
    this._token.set(res.token);
    this._user.set(res.user);
    this._wallet.set(res.wallet);
    this.selectedState.set(res.user.stateCode);
    this.authModalMode.set(null);
    this.showToast('Sandbox account created. Complete KYC & deposit in Account to wager.', 'success');
    return res;
  }

  async refreshAccount() {
    if (!this._token()) {
      return;
    }
    try {
      const res = await firstValueFrom(
        this.http.get<{user: UserProfile; wallet: WalletRecord}>('/api/auth/me', {
          headers: this.authHeaders(),
        }),
      );
      this._user.set(res.user);
      this._wallet.set(res.wallet);
    } catch {
      this.clearSession();
    }
  }

  async logout() {
    const t = this._token();
    if (t) {
      try {
        await firstValueFrom(
          this.http.post('/api/auth/logout', {}, {headers: this.authHeaders()}),
        );
      } catch {
        // ignore network errors during logout
      }
    }
    this.clearSession();
    this.showToast('Signed out securely.', 'info');
  }

  clearSession() {
    this._token.set(null);
    this._user.set(null);
    this._wallet.set(null);
  }
}
