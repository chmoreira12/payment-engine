import { displayLabel } from '../../core/api/display-label';
import { Component, DestroyRef, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { catchError, finalize, forkJoin, map, Observable, of } from 'rxjs';
import { HealthApi, ProbeName, ProbeObservation, ServiceName } from '../../core/api/health-api.service';
import { PaymentApi } from '../../core/api/payment-api.service';
import { LedgerApi } from '../../core/api/ledger-api.service';
import { LedgerReconciliation, PaymentSummary } from '../../core/api/models';

type Read<T> = { ok: true; value: T } | { ok: false };
function read<T>(source: Observable<T>): Observable<Read<T>> {
  return source.pipe(map(value => ({ ok: true, value }) as const),
    catchError(() => of({ ok: false } as const)));
}

interface ProbeRow {
  name: ProbeName;
  label: string;
  observation: ProbeObservation;
}
interface ServiceSnapshot {
  service: ServiceName;
  probes: ProbeRow[];
}

@Component({
  selector: 'pe-infrastructure',
  imports: [DatePipe, RouterLink],
  templateUrl: './infrastructure.html',
  styleUrl: './infrastructure.scss',
})
export class Infrastructure {
  private readonly health = inject(HealthApi);
  private readonly payment = inject(PaymentApi);
  private readonly ledger = inject(LedgerApi);
  private readonly destroyRef = inject(DestroyRef);
  readonly busy = signal(false);
  readonly refreshedAt = signal<Date | null>(null);
  readonly snapshots = signal<readonly ServiceSnapshot[] | null>(null);
  readonly summary = signal<Read<PaymentSummary> | null>(null);
  readonly reconciliation = signal<Read<LedgerReconciliation> | null>(null);
  readonly names: Record<ServiceName, string> = { payment: 'Serviço de pagamentos', ledger: 'Processador de transações' };

  constructor() { this.refresh(); }

  private service(service: ServiceName): Observable<ServiceSnapshot> {
    const probes: { name: ProbeName; label: string }[] = [
      { name: 'health', label: 'Saúde geral' },
      { name: 'liveness', label: 'Atividade (liveness)' },
      { name: 'readiness', label: 'Prontidão (readiness)' },
    ];
    return forkJoin(probes.map(probe => this.health.probe(service, probe.name)
      .pipe(map(observation => ({ ...probe, observation })))))
      .pipe(map(rows => ({ service, probes: rows })));
  }

  refresh(): void {
    if (this.busy()) return;
    this.busy.set(true);
    this.snapshots.set(null);
    this.summary.set(null);
    this.reconciliation.set(null);
    this.refreshedAt.set(null);
    forkJoin({
      services: forkJoin([this.service('payment'), this.service('ledger')]),
      summary: read(this.payment.summary()),
      reconciliation: read(this.ledger.reconciliation()),
    }).pipe(takeUntilDestroyed(this.destroyRef), finalize(() => this.busy.set(false)))
      .subscribe(result => {
        this.snapshots.set(result.services);
        this.summary.set(result.summary);
        this.reconciliation.set(result.reconciliation);
        this.refreshedAt.set(new Date());
      });
  }

  label(value: ProbeObservation): string {
    if (value.kind === 'reported') return displayLabel(value.status ?? 'UNKNOWN');
    return value.kind === 'unreachable' ? 'SEM RESPOSTA' : 'NÃO VERIFICADO';
  }

  tone(value: ProbeObservation): string {
    if (value.kind !== 'reported') return 'unknown';
    if (value.status === 'UP') return 'up';
    return value.status === 'DOWN' || value.status === 'OUT_OF_SERVICE' ? 'down' : 'unknown';
  }
}
