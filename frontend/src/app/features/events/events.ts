import { Component, DestroyRef, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { FormBuilder, ReactiveFormsModule } from '@angular/forms';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { catchError, finalize, forkJoin, map, Observable, of, Subscription } from 'rxjs';
import { EventApi, EventFilters, EventSource } from '../../core/api/event-api.service';
import { PaymentApi } from '../../core/api/payment-api.service';
import { LedgerPaymentSnapshot, OutboxEvent, Payment, PublicationState, Slice } from '../../core/api/models';
import { displayLabel } from '../../core/api/display-label';
import { formatBrl } from '../../core/api/money';

type Read<T> = { kind: 'available'; value: T } | { kind: 'not-found' | 'unavailable' };
function observe<T>(request: Observable<T>): Observable<Read<T>> {
  return request.pipe(
    map(value => ({ kind: 'available', value }) as const),
    catchError(error => of({ kind: error instanceof HttpErrorResponse && error.status === 404
      ? 'not-found' : 'unavailable' } as const)),
  );
}
function panel(source: EventSource, title: string, scope: string) {
  return { source, title, scope, page: signal<Slice<OutboxEvent> | null>(null),
    busy: signal(false), error: signal(''), index: 0, request: undefined as Subscription | undefined };
}
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
interface Investigation {
  request: Read<Slice<OutboxEvent>>;
  outcome: Read<Slice<OutboxEvent>>;
  projection: Read<Payment>;
  ledger: Read<LedgerPaymentSnapshot>;
}

@Component({
  selector: 'pe-events',
  imports: [DatePipe, ReactiveFormsModule],
  templateUrl: './events.html',
  styleUrl: './events.scss',
})
export class Events {
  private readonly api = inject(EventApi);
  private readonly payments = inject(PaymentApi);
  private readonly destroyRef = inject(DestroyRef);
  private readonly fb = inject(FormBuilder);
  private applied: EventFilters = { size: 10 };
  private investigationRequest?: Subscription;

  readonly panels = [
    panel('request', 'Outbox de solicitações', 'Serviço de pagamentos · Escopo do usuário autenticado'),
    panel('outcome', 'Outbox de resultados', 'Processador de transações · Escopo geral do operador'),
  ];
  readonly filters = this.fb.nonNullable.group({ paymentId: '', state: '', from: '', to: '' });
  readonly filterError = signal('');
  readonly correlation = this.fb.nonNullable.control('');
  readonly correlationError = signal('');
  readonly selectedId = signal<string | null>(null);
  readonly investigation = signal<Investigation | null>(null);
  readonly investigating = signal(false);
  readonly money = formatBrl;
  readonly displayLabel = displayLabel;

  constructor() { this.refresh(); }

  load(source: EventSource, page: number): void {
    const target = this.panels.find(value => value.source === source);
    if (!target || page < 0 || page > 10000) return;
    target.request?.unsubscribe();
    target.index = page;
    target.page.set(null);
    target.error.set('');
    target.busy.set(true);
    target.request = this.api.list(source, { ...this.applied, page }).pipe(
      takeUntilDestroyed(this.destroyRef), finalize(() => target.busy.set(false)),
    ).subscribe({
      next: value => target.page.set(value),
      error: () => target.error.set('Metadados de eventos indisponíveis. Atualize para tentar novamente.'),
    });
  }

  applyFilters(): void {
    const { paymentId, state, from, to } = this.filters.getRawValue();
    const id = paymentId.trim();
    if (id && !uuid.test(id)) {
      this.filterError.set('O ID do pagamento deve ser um UUID.');
      return;
    }
    if (state && !['PENDING', 'RETRY_PENDING', 'PUBLISHED'].includes(state)) {
      this.filterError.set('Estado de publicação inválido.');
      return;
    }
    if (from && to && from >= to) {
      this.filterError.set('A data final deve ser posterior à inicial.');
      return;
    }
    this.filterError.set('');
    this.applied = { size: 10, paymentId: id || undefined,
      state: state ? state as PublicationState : undefined,
      from: from ? from + 'T00:00:00Z' : undefined,
      to: to ? to + 'T00:00:00Z' : undefined };
    for (const target of this.panels) this.load(target.source, 0);
  }

  refresh(): void {
    for (const target of this.panels) this.load(target.source, target.index);
    const id = this.selectedId();
    if (id) this.inspect(id);
  }

  inspect(value: string): void {
    const id = value.trim().toLowerCase();
    if (!uuid.test(id)) {
      this.correlationError.set('Informe um UUID de pagamento válido.');
      return;
    }
    this.investigationRequest?.unsubscribe();
    this.correlationError.set('');
    this.correlation.setValue(id);
    this.selectedId.set(id);
    this.investigation.set(null);
    this.investigating.set(true);
    // Exact payment correlation is deliberately independent of the list filters/page.
    this.investigationRequest = forkJoin({
      request: observe(this.api.list('request', { paymentId: id, page: 0, size: 10 })),
      outcome: observe(this.api.list('outcome', { paymentId: id, page: 0, size: 10 })),
      projection: observe(this.payments.find(id)),
      ledger: observe(this.api.ledgerPayment(id)),
    }).pipe(takeUntilDestroyed(this.destroyRef), finalize(() => this.investigating.set(false)))
      .subscribe(result => this.investigation.set(result));
  }
}
