import { displayLabel } from '../../core/api/display-label';
import { Component, DestroyRef, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { finalize, Observable } from 'rxjs';
import { AuthService } from '../../core/auth/auth.service';
import { PaymentApi } from '../../core/api/payment-api.service';
import { CONCURRENCY, ExperimentResult, IdempotencyExperiment, REQUEST_COUNT } from './idempotency-experiment';

import { BalanceContention, ContentionResult, CONTENTION_COUNT, CONTENTION_CONCURRENCY } from './balance-contention';
import { AsyncProcessing, AsyncResult, ASYNC_COUNT, ASYNC_CONCURRENCY, ProgressSample, THROUGHPUT_COUNT, THROUGHPUT_CONCURRENCY } from './async-processing';
import { measure } from './throughput-metrics';
import { ResiliencePanel } from './resilience-panel';
import { formatBrl } from '../../core/api/money';

@Component({
  selector: 'pe-lab',
  imports: [RouterLink, ResiliencePanel],
  templateUrl: './lab.html',
  styleUrl: './lab.scss',
})
export class Lab {
  private readonly auth = inject(AuthService);
  private readonly api = inject(PaymentApi);
  private readonly experiment = inject(IdempotencyExperiment);
  private readonly contention = inject(BalanceContention);
  private readonly asynchronous = inject(AsyncProcessing);
  private readonly destroyRef = inject(DestroyRef);
  private readonly storageKey = 'payment-engine.lab.v1.' + this.auth.session()?.subject;
  readonly enabled = signal(false);
  readonly checking = signal(true);
  readonly busy = signal(false);
  readonly consent = signal(false);
  readonly error = signal('');
  readonly runKey = signal<string | null>(null);
  readonly result = signal<ExperimentResult | null>(null);
  readonly contentionResult = signal<ContentionResult | null>(null);
  readonly samples = signal<readonly ProgressSample[]>([]);
  readonly throughput = signal<ReturnType<typeof measure> | null>(null);
  readonly throughputCount = THROUGHPUT_COUNT;
  readonly throughputConcurrency = THROUGHPUT_CONCURRENCY;
  readonly asyncCount = ASYNC_COUNT;
  readonly asyncConcurrency = ASYNC_CONCURRENCY;
  readonly displayLabel = displayLabel;
  readonly mode = signal<'idempotency' | 'contention' | 'async' | 'throughput'>('idempotency');
  readonly count = REQUEST_COUNT;
  readonly contentionCount = CONTENTION_COUNT;
  readonly contentionConcurrency = CONTENTION_CONCURRENCY;
  readonly money = formatBrl;
  readonly concurrency = CONCURRENCY;

  constructor() {
    try { this.runKey.set(sessionStorage.getItem(this.storageKey)); }
    catch { this.error.set('Registro de execução indisponível. Experimentos desabilitados.'); }
    this.api.labAvailability().pipe(takeUntilDestroyed(this.destroyRef),
      finalize(() => this.checking.set(false))).subscribe({
      next: value => this.enabled.set(value.enabled === true),
      error: () => this.error.set('Não foi possível confirmar a disponibilidade do laboratório. Nenhum experimento pode ser executado.'),
    });
  }

  metric(value: number | null): string { return value === null ? '—' : value.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }); }

  run(acknowledged: boolean, mode: 'idempotency' | 'contention' | 'async' | 'throughput' = 'idempotency'): void {
    if (!acknowledged || !this.auth.operator() || !this.auth.token() || !this.enabled()
        || this.checking() || this.busy() || this.runKey() || this.error()) return;
    this.result.set(null);
    this.contentionResult.set(null);
    this.samples.set([]);
    this.throughput.set(null);
    this.mode.set(mode);
    this.busy.set(true);
    let key: string;
    try { key = crypto.randomUUID(); }
    catch {
      this.error.set('Não foi possível gerar um identificador de execução.');
      this.busy.set(false);
      return;
    }
    const reserve = () => {
      if (sessionStorage.getItem(this.storageKey) !== null) throw new Error('Run already reserved');
      sessionStorage.setItem(this.storageKey, key);
      this.runKey.set(key);
    };
    const execution: Observable<ExperimentResult> = mode === 'contention'
      ? this.contention.run(key, reserve) : (mode === 'async' || mode === 'throughput')
        ? this.asynchronous.run(key, reserve, sample => this.samples.update(rows => [...rows, sample]), mode)
        : this.experiment.run(key, reserve);
    execution.pipe(takeUntilDestroyed(this.destroyRef), finalize(() => this.busy.set(false))).subscribe({
      next: result => {
        this.result.set(result);
        if (mode === 'contention') this.contentionResult.set(result as ContentionResult);
        if (mode === 'throughput') this.throughput.set(measure(result as AsyncResult));
      },
      error: () => this.error.set('Experimento interrompido. O aceite pode não estar confirmado; consulte o histórico antes de continuar.'),
    });
  }
}
