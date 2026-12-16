import { Component, DestroyRef, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormBuilder, ReactiveFormsModule } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { exhaustMap, finalize, Subscription, takeUntil, takeWhile, timer } from 'rxjs';
import { AuthService } from '../../core/auth/auth.service';
import { PaymentApi, PaymentFilters } from '../../core/api/payment-api.service';
import { CreatePayment, Payment, PaymentPage, PaymentStatus } from '../../core/api/models';
import { formatBrl } from '../../core/api/money';
import { DEMO_A, DEMO_B, DraftStore, PaymentDraft, validAccount, validPayment } from './payment-draft';

@Component({
  selector: 'pe-transactions',
  imports: [ReactiveFormsModule, DatePipe],
  templateUrl: './transactions.html',
  styleUrl: './transactions.scss',
})
export class Transactions {
  private readonly auth = inject(AuthService);
  private readonly api = inject(PaymentApi);
  private readonly destroyRef = inject(DestroyRef);
  private readonly fb = inject(FormBuilder);
  private store: DraftStore | null = null;
  private watcher?: Subscription;
  private historyRequest?: Subscription;
  private appliedFilters: PaymentFilters = { page: 0, size: 10 };

  readonly form = this.fb.nonNullable.group({ sourceAccountId: DEMO_A, destinationAccountId: DEMO_B, amount: '' });
  readonly filters = this.fb.nonNullable.group({ status: '', accountId: '', from: '', to: '' });
  readonly draft = signal<PaymentDraft | null>(null);
  readonly storageError = signal('');
  readonly submissionError = signal('');
  readonly submitting = signal(false);
  readonly selected = signal<Payment | null>(null);
  readonly watching = signal(false);
  readonly watchMessage = signal('');
  readonly history = signal<PaymentPage | null>(null);
  readonly historyBusy = signal(false);
  readonly historyError = signal('');
  readonly money = formatBrl;

  constructor() {
    try {
      const subject = this.auth.session()?.subject;
      if (!subject) throw new Error('Missing authenticated caller');
      this.store = new DraftStore(sessionStorage, subject);
      const saved = this.store.read();
      if (saved) this.lockDraft(saved);
    } catch {
      this.storageError.set('Cannot recover the retry record. Submission is disabled to avoid generating a new key.');
    }
    this.loadHistory(0);
  }

  useDemo(reverse = false): void {
    if (!this.draft() && !this.submitting()) {
      this.form.patchValue({ sourceAccountId: reverse ? DEMO_B : DEMO_A, destinationAccountId: reverse ? DEMO_A : DEMO_B });
    }
  }

  private lockDraft(draft: PaymentDraft): void {
    this.draft.set(draft);
    this.form.patchValue(draft.body);
    this.form.disable();
  }

  submit(): void {
    if (this.submitting() || this.storageError() || !this.store || !this.auth.token()) return;
    this.submissionError.set('');
    let draft = this.draft();
    if (!draft) {
      const body: CreatePayment = { ...this.form.getRawValue(), currency: 'BRL' };
      if (!validPayment(body)) {
        this.submissionError.set('Use two distinct UUIDs and a positive decimal amount with up to two fractional digits.');
        return;
      }
      try {
        // Persist before sending, including when the response is lost or the page reloads.
        draft = { key: crypto.randomUUID(), body };
        this.store.save(draft);
        this.lockDraft(draft);
      } catch {
        this.storageError.set('Cannot persist the retry record. No payment request was sent.');
        return;
      }
    }
    this.stopWatching();
    this.selected.set(null);
    this.watchMessage.set('');
    this.submitting.set(true);
    this.api.create(draft.body, draft.key).pipe(
      takeUntilDestroyed(this.destroyRef), finalize(() => this.submitting.set(false)),
    ).subscribe({
      next: payment => {
        this.selected.set(payment);
        try {
          this.store!.clear();
          this.draft.set(null);
          this.form.enable();
          this.form.controls.amount.reset();
        } catch {
          this.storageError.set('Payment response received, but the retry record could not be cleared. Do not create a new request.');
        }
        this.loadHistory(0);
        if (payment.status === 'PENDING') this.watch();
      },
      error: (error: unknown) => {
        const status = error instanceof HttpErrorResponse ? error.status : 0;
        this.submissionError.set(status === 409
          ? 'Idempotency conflict. Inspect the original request before proceeding.'
          : status === 400
            ? 'The API rejected the request parameters. Review the request before starting another.'
            : 'Acceptance not confirmed. Retry the exact saved request with its original key.');
      },
    });
  }

  discard(acknowledged: boolean): void {
    if (!acknowledged || this.submitting() || !this.store || this.storageError()) return;
    try {
      this.store.clear();
      this.draft.set(null);
      this.form.enable();
      this.form.controls.amount.reset();
      this.submissionError.set('');
    } catch {
      this.storageError.set('Could not remove the retry record. No new request will be sent.');
    }
  }

  applyFilters(): void {
    const { status, accountId, from, to } = this.filters.getRawValue();
    if (accountId && !validAccount(accountId)) {
      this.historyError.set('Account filter must be a UUID.');
      return;
    }
    if (from && to && from >= to) {
      this.historyError.set('The end date must follow the start date.');
      return;
    }
    this.appliedFilters = {
      size: 10, status: status ? status as PaymentStatus : undefined,
      accountId: accountId || undefined,
      from: from ? from + 'T00:00:00Z' : undefined,
      to: to ? to + 'T00:00:00Z' : undefined,
    };
    this.loadHistory(0);
  }

  loadHistory(page: number): void {
    if (page < 0 || page > 10000) return;
    this.historyRequest?.unsubscribe();
    this.historyBusy.set(true);
    this.historyError.set('');
    this.history.set(null);
    this.historyRequest = this.api.list({ ...this.appliedFilters, page }).pipe(
      takeUntilDestroyed(this.destroyRef), finalize(() => this.historyBusy.set(false)),
    ).subscribe({
      next: value => this.history.set(value),
      error: () => this.historyError.set('Payment history unavailable. Refresh to try again.'),
    });
  }

  select(payment: Payment): void {
    this.stopWatching();
    this.selected.set(payment);
    this.watchMessage.set('');
    if (payment.status === 'PENDING') this.watch();
  }

  stopWatching(): void {
    this.watcher?.unsubscribe();
    this.watcher = undefined;
    this.watching.set(false);
  }

  watch(): void {
    const current = this.selected();
    if (!current || current.status !== 'PENDING' || this.watching()) return;
    this.watchMessage.set('Watching status for up to 30 seconds.');
    this.watching.set(true);
    this.watcher = timer(0, 2000).pipe(
      exhaustMap(() => this.api.find(current.id)),
      takeWhile(payment => payment.status === 'PENDING', true),
      takeUntil(timer(30000)), takeUntilDestroyed(this.destroyRef),
      finalize(() => this.watching.set(false)),
    ).subscribe({
      next: payment => {
        this.selected.set(payment);
        if (payment.status !== 'PENDING') {
          this.watchMessage.set('Terminal outcome received.');
          this.loadHistory(0);
        }
      },
      error: () => this.watchMessage.set('Status unavailable. The last observed status is not a new outcome.'),
      complete: () => {
        if (this.selected()?.status === 'PENDING') this.watchMessage.set('Watch ended. Payment may still be processing; check again.');
      },
    });
  }
}
