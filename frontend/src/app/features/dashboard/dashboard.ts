import { Component, DestroyRef, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { catchError, finalize, forkJoin, map, Observable, of } from 'rxjs';
import { PaymentApi } from '../../core/api/payment-api.service';
import { LedgerApi } from '../../core/api/ledger-api.service';
import { Account, LedgerReconciliation, PaymentPage, PaymentSummary, Slice } from '../../core/api/models';
import { displayLabel } from '../../core/api/display-label';
import { formatBrl } from '../../core/api/money';

type Result<T> = { ok: true; value: T } | { ok: false };
function read<T>(source: Observable<T>): Observable<Result<T>> {
  return source.pipe(map(value => ({ ok: true, value }) as const),
    catchError(() => of({ ok: false } as const)));
}

@Component({
  selector: 'pe-dashboard',
  imports: [RouterLink, DatePipe],
  templateUrl: './dashboard.html',
  styleUrl: './dashboard.scss',
})
export class Dashboard {
  private readonly payment = inject(PaymentApi);
  private readonly ledger = inject(LedgerApi);
  private readonly destroyRef = inject(DestroyRef);

  readonly busy = signal(false);
  readonly refreshedAt = signal<Date | null>(null);
  readonly summary = signal<Result<PaymentSummary> | null>(null);
  readonly reconciliation = signal<Result<LedgerReconciliation> | null>(null);
  readonly accounts = signal<Result<Slice<Account>> | null>(null);
  readonly history = signal<Result<PaymentPage> | null>(null);
  readonly money = formatBrl;
  readonly displayLabel = displayLabel;

  constructor() { this.refresh(); }

  refresh(): void {
    if (this.busy()) return;
    this.busy.set(true);
    this.refreshedAt.set(null);
    this.summary.set(null);
    this.reconciliation.set(null);
    this.accounts.set(null);
    this.history.set(null);
    forkJoin({
      summary: read(this.payment.summary()),
      reconciliation: read(this.ledger.reconciliation()),
      accounts: read(this.ledger.accounts(0, 5)),
      history: read(this.payment.list({ page: 0, size: 5 })),
    }).pipe(takeUntilDestroyed(this.destroyRef), finalize(() => this.busy.set(false)))
      .subscribe(result => {
        this.summary.set(result.summary);
        this.reconciliation.set(result.reconciliation);
        this.accounts.set(result.accounts);
        this.history.set(result.history);
        this.refreshedAt.set(new Date());
      });
  }
}
