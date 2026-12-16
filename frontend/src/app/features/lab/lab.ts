import { Component, DestroyRef, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { finalize, Observable } from 'rxjs';
import { AuthService } from '../../core/auth/auth.service';
import { PaymentApi } from '../../core/api/payment-api.service';
import { CONCURRENCY, ExperimentResult, IdempotencyExperiment, REQUEST_COUNT } from './idempotency-experiment';

import { BalanceContention, ContentionResult, CONTENTION_COUNT, CONTENTION_CONCURRENCY } from './balance-contention';
import { AsyncProcessing, ASYNC_COUNT, ASYNC_CONCURRENCY, ProgressSample } from './async-processing';
import { formatBrl } from '../../core/api/money';

@Component({
  selector: 'pe-lab',
  imports: [RouterLink],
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
  readonly asyncCount = ASYNC_COUNT;
  readonly asyncConcurrency = ASYNC_CONCURRENCY;
  readonly mode = signal<'idempotency' | 'contention' | 'async'>('idempotency');
  readonly count = REQUEST_COUNT;
  readonly contentionCount = CONTENTION_COUNT;
  readonly contentionConcurrency = CONTENTION_CONCURRENCY;
  readonly money = formatBrl;
  readonly concurrency = CONCURRENCY;

  constructor() {
    try { this.runKey.set(sessionStorage.getItem(this.storageKey)); }
    catch { this.error.set('Run record unavailable. Experiments are disabled.'); }
    this.api.labAvailability().pipe(takeUntilDestroyed(this.destroyRef),
      finalize(() => this.checking.set(false))).subscribe({
      next: value => this.enabled.set(value.enabled === true),
      error: () => this.error.set('Could not confirm lab availability. No experiment may run.'),
    });
  }

  run(acknowledged: boolean, mode: 'idempotency' | 'contention' | 'async' = 'idempotency'): void {
    if (!acknowledged || !this.auth.operator() || !this.auth.token() || !this.enabled()
        || this.checking() || this.busy() || this.runKey() || this.error()) return;
    this.result.set(null);
    this.contentionResult.set(null);
    this.samples.set([]);
    this.mode.set(mode);
    this.busy.set(true);
    let key: string;
    try { key = crypto.randomUUID(); }
    catch {
      this.error.set('Cannot generate a run identity.');
      this.busy.set(false);
      return;
    }
    const reserve = () => {
      if (sessionStorage.getItem(this.storageKey) !== null) throw new Error('Run already reserved');
      sessionStorage.setItem(this.storageKey, key);
      this.runKey.set(key);
    };
    const execution: Observable<ExperimentResult> = mode === 'contention'
      ? this.contention.run(key, reserve) : mode === 'async'
        ? this.asynchronous.run(key, reserve, sample => this.samples.update(rows => [...rows, sample]))
        : this.experiment.run(key, reserve);
    execution.pipe(takeUntilDestroyed(this.destroyRef), finalize(() => this.busy.set(false))).subscribe({
      next: result => {
        this.result.set(result);
        if (mode === 'contention') this.contentionResult.set(result as ContentionResult);
      },
      error: () => this.error.set('Experiment interrupted. Acceptance may be unconfirmed; inspect history before further work.'),
    });
  }
}
