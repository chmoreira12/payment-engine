import { Component, DestroyRef, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormBuilder, ReactiveFormsModule } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { exhaustMap, finalize, Subscription, takeUntil, takeWhile, timer } from 'rxjs';
import { AuthService } from '../../core/auth/auth.service';
import { PaymentApi, PaymentFilters } from '../../core/api/payment-api.service';
import { CreatePayment, Payment, PaymentPage, PaymentStatus } from '../../core/api/models';
import { displayLabel } from '../../core/api/display-label';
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
  readonly displayLabel = displayLabel;

  constructor() {
    try {
      const subject = this.auth.session()?.subject;
      if (!subject) throw new Error('Missing authenticated caller');
      this.store = new DraftStore(sessionStorage, subject);
      const saved = this.store.read();
      if (saved) this.lockDraft(saved);
    } catch {
      this.storageError.set('Não foi possível recuperar o registro de nova tentativa. O envio está bloqueado para evitar gerar outra chave.');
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
        this.submissionError.set('Informe dois UUIDs diferentes e um valor positivo com até duas casas decimais.');
        return;
      }
      try {
        // Persist before sending, including when the response is lost or the page reloads.
        draft = { key: crypto.randomUUID(), body };
        this.store.save(draft);
        this.lockDraft(draft);
      } catch {
        this.storageError.set('Não foi possível salvar o registro de nova tentativa. Nenhum pagamento foi enviado.');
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
          this.storageError.set('Resposta recebida, mas o registro de nova tentativa não pôde ser removido. Não crie outra solicitação.');
        }
        this.loadHistory(0);
        if (payment.status === 'PENDING') this.watch();
      },
      error: (error: unknown) => {
        const status = error instanceof HttpErrorResponse ? error.status : 0;
        this.submissionError.set(status === 409
          ? 'Conflito de idempotência. Consulte a solicitação original antes de continuar.'
          : status === 400
            ? 'A API rejeitou os parâmetros. Revise a solicitação antes de iniciar outra.'
            : 'Aceite não confirmado. Reenvie a solicitação salva com a chave original.');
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
      this.storageError.set('Não foi possível remover o registro. Nenhuma nova solicitação será enviada.');
    }
  }

  applyFilters(): void {
    const { status, accountId, from, to } = this.filters.getRawValue();
    if (accountId && !validAccount(accountId)) {
      this.historyError.set('O filtro de conta deve ser um UUID.');
      return;
    }
    if (from && to && from >= to) {
      this.historyError.set('A data final deve ser posterior à inicial.');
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
      error: () => this.historyError.set('Histórico de pagamentos indisponível. Atualize para tentar novamente.'),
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
    this.watchMessage.set('Acompanhando a situação por até 30 segundos.');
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
          this.watchMessage.set('Resultado definitivo recebido.');
          this.loadHistory(0);
        }
      },
      error: () => this.watchMessage.set('Situação indisponível. O último estado observado não é um novo resultado.'),
      complete: () => {
        if (this.selected()?.status === 'PENDING') this.watchMessage.set('Acompanhamento encerrado. O pagamento ainda pode estar em processamento; consulte novamente.');
      },
    });
  }
}
