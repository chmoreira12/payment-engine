import { Component, DestroyRef, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormBuilder, ReactiveFormsModule } from '@angular/forms';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { finalize, Subscription } from 'rxjs';
import { LedgerApi, StatementFilters } from '../../core/api/ledger-api.service';
import { Account, Slice, StatementDirection, StatementEntry } from '../../core/api/models';
import { formatBrl } from '../../core/api/money';

@Component({
  selector: 'pe-accounts',
  imports: [ReactiveFormsModule, DatePipe],
  templateUrl: './accounts.html',
  styleUrl: './accounts.scss',
})
export class Accounts {
  private readonly api = inject(LedgerApi);
  private readonly destroyRef = inject(DestroyRef);
  private readonly fb = inject(FormBuilder);
  private listRequest?: Subscription;
  private detailRequest?: Subscription;
  private statementRequest?: Subscription;
  private accountPage = 0;
  private statementPage = 0;
  private appliedFilters: StatementFilters = { size: 10 };

  readonly accounts = signal<Slice<Account> | null>(null);
  readonly accountsBusy = signal(false);
  readonly accountsError = signal('');
  readonly selectedId = signal<string | null>(null);
  readonly detail = signal<Account | null>(null);
  readonly detailBusy = signal(false);
  readonly detailError = signal('');
  readonly statement = signal<Slice<StatementEntry> | null>(null);
  readonly statementBusy = signal(false);
  readonly statementError = signal('');
  readonly filterError = signal('');
  readonly filters = this.fb.nonNullable.group({ direction: '', from: '', to: '' });
  readonly money = formatBrl;

  constructor() { this.loadAccounts(0); }

  loadAccounts(page: number): void {
    if (page < 0 || page > 10000) return;
    this.listRequest?.unsubscribe();
    this.accountPage = page;
    this.accounts.set(null);
    this.accountsError.set('');
    this.accountsBusy.set(true);
    this.listRequest = this.api.accounts(page, 10).pipe(
      takeUntilDestroyed(this.destroyRef), finalize(() => this.accountsBusy.set(false)),
    ).subscribe({
      next: value => this.accounts.set(value),
      error: () => this.accountsError.set('Customer accounts unavailable. Refresh to try again.'),
    });
  }

  select(id: string): void {
    this.selectedId.set(id);
    this.filters.reset();
    this.appliedFilters = { size: 10 };
    this.filterError.set('');
    this.statementPage = 0;
    this.loadDetail(id);
    this.loadStatement(0);
  }

  refresh(): void {
    this.loadAccounts(this.accountPage);
    const id = this.selectedId();
    if (id) {
      this.loadDetail(id);
      this.loadStatement(this.statementPage);
    }
  }

  private loadDetail(id: string): void {
    this.detailRequest?.unsubscribe();
    this.detail.set(null);
    this.detailError.set('');
    this.detailBusy.set(true);
    this.detailRequest = this.api.account(id).pipe(
      takeUntilDestroyed(this.destroyRef), finalize(() => this.detailBusy.set(false)),
    ).subscribe({
      next: value => this.detail.set(value),
      error: () => this.detailError.set('Selected account balance unavailable.'),
    });
  }

  applyFilters(): void {
    const { direction, from, to } = this.filters.getRawValue();
    if (direction && direction !== 'DEBIT' && direction !== 'CREDIT') {
      this.filterError.set('Invalid statement direction.');
      return;
    }
    if (from && to && from >= to) {
      this.filterError.set('The end date must follow the start date.');
      return;
    }
    this.filterError.set('');
    this.appliedFilters = {
      size: 10, direction: direction ? direction as StatementDirection : undefined,
      from: from ? from + 'T00:00:00Z' : undefined,
      to: to ? to + 'T00:00:00Z' : undefined,
    };
    this.loadStatement(0);
  }

  loadStatement(page: number): void {
    const id = this.selectedId();
    if (!id || page < 0 || page > 10000) return;
    this.statementRequest?.unsubscribe();
    this.statementPage = page;
    this.statement.set(null);
    this.statementError.set('');
    this.statementBusy.set(true);
    this.statementRequest = this.api.statement(id, { ...this.appliedFilters, page }).pipe(
      takeUntilDestroyed(this.destroyRef), finalize(() => this.statementBusy.set(false)),
    ).subscribe({
      next: value => this.statement.set(value),
      error: () => this.statementError.set('Journal statement unavailable. Refresh to try again.'),
    });
  }
}
