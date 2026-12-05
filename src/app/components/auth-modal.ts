import {ChangeDetectionStrategy, Component, inject, signal} from '@angular/core';
import {FormControl, FormGroup, ReactiveFormsModule, Validators} from '@angular/forms';
import {MatIconModule} from '@angular/material/icon';
import {AuthStore} from '../services/auth-store';
import {SportsbookStore} from '../services/sportsbook-store';

@Component({
  selector: 'app-auth-modal',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, MatIconModule],
  template: `
    @if (auth.authModalMode(); as mode) {
      <div
        class="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
        role="dialog"
        aria-modal="true"
      >
        <div class="w-full max-w-md bg-[#0E1C33] border border-[#203653] rounded-2xl overflow-hidden shadow-xl">
          <!-- Modal Header -->
          <div class="flex items-center justify-between px-6 py-4 bg-[#0B1729] border-b border-[#203653]">
            <div>
              <h2 class="font-display font-bold text-xl uppercase tracking-wide text-white">
                {{ mode === 'LOGIN' ? 'Log In to BETAMERICA' : 'Join BETAMERICA Sandbox' }}
              </h2>
              <p class="text-xs text-[#AAB5C6]">21+ · US Jurisdiction-Aware Demonstration Environment</p>
            </div>
            <button
              type="button"
              (click)="close()"
              aria-label="Close modal"
              class="text-[#AAB5C6] hover:text-white cursor-pointer"
            >
              <mat-icon>close</mat-icon>
            </button>
          </div>

          <!-- Switch Tabs -->
          <div class="grid grid-cols-2 border-b border-[#203653] bg-[#0B1729]/60">
            <button
              type="button"
              (click)="switchMode('LOGIN')"
              class="py-2.5 text-sm font-semibold border-b-2 transition-colors cursor-pointer"
              [class.text-white]="mode === 'LOGIN'"
              [class.border-[#E50926]]="mode === 'LOGIN'"
              [class.text-[#AAB5C6]]="mode !== 'LOGIN'"
              [class.border-transparent]="mode !== 'LOGIN'"
            >
              Log In
            </button>
            <button
              type="button"
              (click)="switchMode('REGISTER')"
              class="py-2.5 text-sm font-semibold border-b-2 transition-colors cursor-pointer"
              [class.text-white]="mode === 'REGISTER'"
              [class.border-[#E50926]]="mode === 'REGISTER'"
              [class.text-[#AAB5C6]]="mode !== 'REGISTER'"
              [class.border-transparent]="mode !== 'REGISTER'"
            >
              Join Now
            </button>
          </div>

          <div class="p-6 space-y-4">
            @if (errorMsg()) {
              <div class="p-3 rounded-lg bg-[#E50926]/15 border border-[#E50926]/40 text-xs text-red-200">
                {{ errorMsg() }}
              </div>
            }

            @if (mode === 'LOGIN') {
              <form [formGroup]="loginForm" (ngSubmit)="submitLogin()" class="space-y-4">
                <div>
                  <label for="login-email" class="block text-xs font-medium text-[#AAB5C6] mb-1">Email Address</label>
                  <input
                    id="login-email"
                    type="email"
                    formControlName="email"
                    placeholder="you@example.com"
                    class="w-full bg-[#0B1729] border border-[#203653] focus:border-[#1769D2] rounded-lg px-3.5 py-2.5 text-sm text-white focus:outline-none"
                  />
                </div>
                <div>
                  <label for="login-password" class="block text-xs font-medium text-[#AAB5C6] mb-1">Password</label>
                  <input
                    id="login-password"
                    type="password"
                    formControlName="password"
                    placeholder="Minimum 8 characters"
                    class="w-full bg-[#0B1729] border border-[#203653] focus:border-[#1769D2] rounded-lg px-3.5 py-2.5 text-sm text-white focus:outline-none"
                  />
                </div>
                @if (mfaRequired()) {
                  <div>
                    <label for="login-mfa" class="block text-xs font-medium text-amber-300 mb-1">
                      Sandbox MFA Code (Use 424242)
                    </label>
                    <input
                      id="login-mfa"
                      type="text"
                      formControlName="mfaCode"
                      placeholder="424242"
                      class="w-full bg-[#0B1729] border border-amber-500/50 rounded-lg px-3.5 py-2.5 text-sm font-mono text-white focus:outline-none"
                    />
                  </div>
                }
                <button
                  type="submit"
                  [disabled]="submitting()"
                  class="w-full py-2.5 px-4 rounded-lg bg-[#E50926] hover:bg-[#c80720] disabled:opacity-50 text-white font-semibold text-sm transition-colors flex items-center justify-center gap-2 cursor-pointer"
                >
                  <mat-icon class="!text-base !w-4 !h-4">login</mat-icon>
                  <span>{{ submitting() ? 'Signing In...' : 'Log In' }}</span>
                </button>
              </form>
            } @else {
              <form [formGroup]="registerForm" (ngSubmit)="submitRegister()" class="space-y-3">
                <div class="flex items-center justify-between">
                  <span class="text-xs text-[#AAB5C6]">Create a demonstration customer profile</span>
                  <button
                    type="button"
                    (click)="fillSampleRegistration()"
                    class="text-xs font-medium text-[#1769D2] hover:underline cursor-pointer"
                  >
                    Auto-fill sample
                  </button>
                </div>
                <div>
                  <label for="reg-name" class="block text-xs font-medium text-[#AAB5C6] mb-1">Full Legal Name</label>
                  <input
                    id="reg-name"
                    type="text"
                    formControlName="fullName"
                    placeholder="Alex Morgan"
                    class="w-full bg-[#0B1729] border border-[#203653] focus:border-[#1769D2] rounded-lg px-3.5 py-2 text-sm text-white focus:outline-none"
                  />
                </div>
                <div>
                  <label for="reg-email" class="block text-xs font-medium text-[#AAB5C6] mb-1">Email Address</label>
                  <input
                    id="reg-email"
                    type="email"
                    formControlName="email"
                    placeholder="alex@example.com"
                    class="w-full bg-[#0B1729] border border-[#203653] focus:border-[#1769D2] rounded-lg px-3.5 py-2 text-sm text-white focus:outline-none"
                  />
                </div>
                <div class="grid grid-cols-2 gap-3">
                  <div>
                    <label for="reg-dob" class="block text-xs font-medium text-[#AAB5C6] mb-1">Date of Birth (21+)</label>
                    <input
                      id="reg-dob"
                      type="date"
                      formControlName="dateOfBirth"
                      class="w-full bg-[#0B1729] border border-[#203653] focus:border-[#1769D2] rounded-lg px-3 py-2 text-sm text-white focus:outline-none"
                    />
                  </div>
                  <div>
                    <label for="reg-state" class="block text-xs font-medium text-[#AAB5C6] mb-1">State Jurisdiction</label>
                    <select
                      id="reg-state"
                      formControlName="stateCode"
                      class="w-full bg-[#0B1729] border border-[#203653] focus:border-[#1769D2] rounded-lg px-3 py-2 text-sm text-white focus:outline-none"
                    >
                      <option value="NJ">New Jersey (NJ)</option>
                      <option value="PA">Pennsylvania (PA)</option>
                      <option value="MI">Michigan (MI)</option>
                      <option value="NY">New York (NY - Sports Only)</option>
                      <option value="IL">Illinois (IL - Sports Only)</option>
                      <option value="CO">Colorado (CO - Sports Only)</option>
                      <option value="NV">Nevada (NV)</option>
                      <option value="CA">California (CA - Restricted)</option>
                    </select>
                  </div>
                </div>
                <div>
                  <label for="reg-addr" class="block text-xs font-medium text-[#AAB5C6] mb-1">Street Address</label>
                  <input
                    id="reg-addr"
                    type="text"
                    formControlName="address"
                    placeholder="100 Boardwalk Ave, Atlantic City, NJ"
                    class="w-full bg-[#0B1729] border border-[#203653] focus:border-[#1769D2] rounded-lg px-3.5 py-2 text-sm text-white focus:outline-none"
                  />
                </div>
                <div>
                  <label for="reg-pw" class="block text-xs font-medium text-[#AAB5C6] mb-1">Password</label>
                  <input
                    id="reg-pw"
                    type="password"
                    formControlName="password"
                    placeholder="Minimum 8 characters"
                    class="w-full bg-[#0B1729] border border-[#203653] focus:border-[#1769D2] rounded-lg px-3.5 py-2 text-sm text-white focus:outline-none"
                  />
                </div>
                <button
                  type="submit"
                  [disabled]="submitting()"
                  class="w-full py-2.5 px-4 rounded-lg bg-[#E50926] hover:bg-[#c80720] disabled:opacity-50 text-white font-semibold text-sm transition-colors flex items-center justify-center gap-2 cursor-pointer"
                >
                  <mat-icon class="!text-base !w-4 !h-4">person_add</mat-icon>
                  <span>{{ submitting() ? 'Creating Account...' : 'Create Sandbox Account' }}</span>
                </button>
              </form>
            }
          </div>
        </div>
      </div>
    }
  `,
})
export class AuthModal {
  readonly auth = inject(AuthStore);
  private readonly sportsbook = inject(SportsbookStore);

  readonly submitting = signal(false);
  readonly errorMsg = signal<string | null>(null);
  readonly mfaRequired = signal(false);

  readonly loginForm = new FormGroup({
    email: new FormControl('', [Validators.required, Validators.email]),
    password: new FormControl('', [Validators.required, Validators.minLength(8)]),
    mfaCode: new FormControl(''),
  });

  readonly registerForm = new FormGroup({
    fullName: new FormControl('', [Validators.required, Validators.minLength(2)]),
    email: new FormControl('', [Validators.required, Validators.email]),
    dateOfBirth: new FormControl('1994-06-15', [Validators.required]),
    stateCode: new FormControl('NJ', [Validators.required]),
    address: new FormControl('100 Boardwalk Ave, Atlantic City, NJ', [Validators.required]),
    password: new FormControl('', [Validators.required, Validators.minLength(8)]),
  });

  close() {
    this.auth.authModalMode.set(null);
    this.errorMsg.set(null);
    this.mfaRequired.set(false);
  }

  switchMode(mode: 'LOGIN' | 'REGISTER') {
    this.auth.authModalMode.set(mode);
    this.errorMsg.set(null);
  }

  fillSampleRegistration() {
    const suffix = Math.floor(100 + Math.random() * 900);
    this.registerForm.patchValue({
      fullName: 'Jordan Hayes',
      email: `player${suffix}@betamerica.demo`,
      dateOfBirth: '1993-04-12',
      stateCode: this.auth.selectedState(),
      address: '250 Hudson St, Jersey City, NJ',
      password: 'SandboxPass!2026',
    });
  }

  async submitLogin() {
    if (this.loginForm.invalid) {
      this.errorMsg.set('Enter a valid email and password (8+ characters).');
      return;
    }
    this.submitting.set(true);
    this.errorMsg.set(null);
    try {
      const {email, password, mfaCode} = this.loginForm.getRawValue();
      const res = await this.auth.login(email || '', password || '', mfaCode || undefined);
      if (res.mfaRequired) {
        this.mfaRequired.set(true);
        this.errorMsg.set(res.message || 'MFA verification code required.');
      } else {
        await this.sportsbook.loadCatalog(this.auth.selectedState());
      }
    } catch (err: unknown) {
      this.errorMsg.set((err as {error?: {error?: string}})?.error?.error || 'Sign-in failed.');
    } finally {
      this.submitting.set(false);
    }
  }

  async submitRegister() {
    if (this.registerForm.invalid) {
      this.errorMsg.set('Please complete all required registration fields.');
      return;
    }
    this.submitting.set(true);
    this.errorMsg.set(null);
    try {
      const val = this.registerForm.getRawValue();
      await this.auth.register({
        email: val.email || '',
        password: val.password || '',
        fullName: val.fullName || '',
        dateOfBirth: val.dateOfBirth || '',
        stateCode: val.stateCode || 'NJ',
        address: val.address || '',
      });
      await this.sportsbook.loadCatalog(this.auth.selectedState());
    } catch (err: unknown) {
      this.errorMsg.set((err as {error?: {error?: string}})?.error?.error || 'Registration failed.');
    } finally {
      this.submitting.set(false);
    }
  }
}
