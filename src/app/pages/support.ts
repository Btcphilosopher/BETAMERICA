import {ChangeDetectionStrategy, Component, OnInit, inject, signal} from '@angular/core';
import {HttpClient} from '@angular/common/http';
import {FormControl, FormGroup, ReactiveFormsModule, Validators} from '@angular/forms';
import {MatIconModule} from '@angular/material/icon';
import {firstValueFrom} from 'rxjs';
import {AuthStore} from '../services/auth-store';

@Component({
  selector: 'app-support-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, MatIconModule],
  template: `
    <div class="space-y-4">
      <section class="bg-[#0E1C33] border border-[#203653] rounded-xl p-5">
        <h1 class="font-display font-bold text-2xl uppercase tracking-wide text-white">HELP &amp; CUSTOMER SUPPORT</h1>
        <p class="text-xs text-[#AAB5C6] mt-1">
          FAQs, bet settlement enquiries, KYC support, and 24/7 sandbox support ticket desk.
        </p>
      </section>

      <!-- FAQs -->
      <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
        @for (faq of faqs(); track faq.question) {
          <div class="bg-[#0E1C33] border border-[#203653] rounded-xl p-4 space-y-1.5">
            <div class="text-[11px] font-semibold uppercase tracking-wider text-[#1769D2]">{{ faq.category }}</div>
            <h2 class="text-sm font-bold text-white">{{ faq.question }}</h2>
            <p class="text-xs text-[#AAB5C6] leading-relaxed">{{ faq.answer }}</p>
          </div>
        }
      </div>

      <!-- Ticket Submission & Tracking -->
      <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div class="bg-[#0E1C33] border border-[#203653] rounded-xl p-5 space-y-3">
          <h2 class="text-sm font-bold uppercase tracking-wide text-white">Open a Support Ticket</h2>
          @if (!auth.isAuthenticated()) {
            <p class="text-xs text-[#AAB5C6]">Please sign in to submit and track support enquiries.</p>
            <button
              type="button"
              (click)="auth.authModalMode.set('LOGIN')"
              class="px-4 py-2 rounded-lg bg-[#E50926] text-white text-xs font-semibold cursor-pointer"
            >
              Log In
            </button>
          } @else {
            <form [formGroup]="ticketForm" (ngSubmit)="submitTicket()" class="space-y-3">
              <div>
                <label for="tkt-cat" class="block text-xs text-[#AAB5C6] mb-1">Enquiry Category</label>
                <select id="tkt-cat" formControlName="category" class="w-full bg-[#0B1729] border border-[#203653] rounded-lg px-3 py-2 text-xs text-white">
                  <option value="ACCOUNT">Account Support</option>
                  <option value="PAYMENTS">Payment Enquiry</option>
                  <option value="BET_SETTLEMENT">Bet Settlement Enquiry</option>
                  <option value="KYC">Identity Verification (KYC)</option>
                  <option value="RESPONSIBLE_GAMBLING">Responsible Gambling Support</option>
                  <option value="OTHER">Other</option>
                </select>
              </div>
              <div>
                <label for="tkt-subj" class="block text-xs text-[#AAB5C6] mb-1">Subject</label>
                <input
                  id="tkt-subj"
                  type="text"
                  formControlName="subject"
                  placeholder="Brief summary of your enquiry"
                  class="w-full bg-[#0B1729] border border-[#203653] rounded-lg px-3 py-2 text-xs text-white"
                />
              </div>
              <div>
                <label for="tkt-msg" class="block text-xs text-[#AAB5C6] mb-1">Message</label>
                <textarea
                  id="tkt-msg"
                  rows="3"
                  formControlName="message"
                  placeholder="Provide bet ID, transaction ref, or details..."
                  class="w-full bg-[#0B1729] border border-[#203653] rounded-lg px-3 py-2 text-xs text-white"
                ></textarea>
              </div>
              <button
                type="submit"
                class="px-4 py-2 rounded-lg bg-[#1769D2] hover:bg-[#1458b0] text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <mat-icon class="!text-sm !w-4 !h-4">send</mat-icon>
                <span>Submit Ticket</span>
              </button>
            </form>
          }
        </div>

        <div class="bg-[#0E1C33] border border-[#203653] rounded-xl p-5 space-y-3">
          <h2 class="text-sm font-bold uppercase tracking-wide text-white">Your Support Tickets</h2>
          @if (tickets().length === 0) {
            <p class="text-xs text-[#AAB5C6]">No support tickets opened yet.</p>
          } @else {
            <div class="space-y-2.5">
              @for (t of tickets(); track t.id) {
                <div class="bg-[#0B1729] border border-[#203653] rounded-lg p-3 space-y-1.5">
                  <div class="flex items-center justify-between text-xs">
                    <span class="font-mono text-[#AAB5C6]">{{ t.id }} · {{ t.category }}</span>
                    <span class="font-semibold text-[#22A45A]">{{ t.status }}</span>
                  </div>
                  <div class="text-sm font-semibold text-white">{{ t.subject }}</div>
                  @for (m of t.messages; track m.id) {
                    <div class="text-xs text-slate-300 bg-[#12213A] rounded px-2.5 py-1.5">
                      <span class="font-semibold text-[#93C5FD]">{{ m.sender }}:</span> {{ m.body }}
                    </div>
                  }
                </div>
              }
            </div>
          }
        </div>
      </div>
    </div>
  `,
})
export class SupportPage implements OnInit {
  readonly auth = inject(AuthStore);
  private readonly http = inject(HttpClient);

  readonly faqs = signal<{category: string; question: string; answer: string}[]>([]);
  readonly tickets = signal<
    {
      id: string;
      category: string;
      subject: string;
      status: string;
      messages: {id: string; sender: string; body: string}[];
    }[]
  >([]);

  readonly ticketForm = new FormGroup({
    category: new FormControl('ACCOUNT', [Validators.required]),
    subject: new FormControl('', [Validators.required, Validators.minLength(3)]),
    message: new FormControl('', [Validators.required, Validators.minLength(5)]),
  });

  async ngOnInit() {
    const res = await firstValueFrom(
      this.http.get<{faqs: {category: string; question: string; answer: string}[]}>('/api/support/faqs'),
    );
    this.faqs.set(res.faqs);
    if (this.auth.isAuthenticated()) {
      await this.loadTickets();
    }
  }

  async loadTickets() {
    const res = await firstValueFrom(
      this.http.get<{
        tickets: {
          id: string;
          category: string;
          subject: string;
          status: string;
          messages: {id: string; sender: string; body: string}[];
        }[];
      }>('/api/support/tickets', {headers: this.auth.authHeaders()}),
    );
    this.tickets.set(res.tickets);
  }

  async submitTicket() {
    if (this.ticketForm.invalid) return;
    await firstValueFrom(
      this.http.post('/api/support/tickets', this.ticketForm.getRawValue(), {
        headers: this.auth.authHeaders(),
      }),
    );
    this.ticketForm.reset({category: 'ACCOUNT', subject: '', message: ''});
    this.auth.showToast('Support ticket created.', 'success');
    await this.loadTickets();
  }
}
