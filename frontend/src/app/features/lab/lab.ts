import { Component, DestroyRef, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { finalize } from 'rxjs';
import { AuthService } from '../../core/auth/auth.service';
import { PaymentApi } from '../../core/api/payment-api.service';
import { CONCURRENCY, ExperimentResult, IdempotencyExperiment, REQUEST_COUNT } from './idempotency-experiment';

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
  private readonly destroyRef = inject(DestroyRef);
  private readonly storageKey = 'payment-engine.lab.v1.' + this.auth.session()?.subject;
  readonly enabled = signal(false);
  readonly checking = signal(true);
  readonly busy = signal(false);
  readonly consent = signal(false);
  readonly error = signal('');
  readonly runKey = signal<string | null>(null);
  readonly result = signal<ExperimentResult | null>(null);
  readonly count = REQUEST_COUNT;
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

  run(acknowledged: boolean): void {
    if (!acknowledged || !this.auth.operator() || !this.auth.token() || !this.enabled()
        || this.checking() || this.busy() || this.runKey() || this.error()) return;
    this.result.set(null);
    this.busy.set(true);
    let key: string;
    try { key = crypto.randomUUID(); }
    catch {
      this.error.set('Cannot generate a run identity.');
      this.busy.set(false);
      return;
    }
    this.experiment.run(key, () => {
      if (sessionStorage.getItem(this.storageKey) !== null) throw new Error('Run already reserved');
      sessionStorage.setItem(this.storageKey, key);
      this.runKey.set(key);
    }).pipe(takeUntilDestroyed(this.destroyRef), finalize(() => this.busy.set(false))).subscribe({
      next: result => this.result.set(result),
      error: () => this.error.set('Experiment interrupted. Acceptance may be unconfirmed; inspect history before further work.'),
    });
  }
}
