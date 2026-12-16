import { CreatePayment } from '../../core/api/models';

export interface PaymentDraft {
  readonly key: string;
  readonly body: CreatePayment;
}

export const DEMO_A = '44d56a27-c613-448d-8b31-95e4545d5dd9';
export const DEMO_B = 'ae6a2490-ef7f-4ec8-acaf-789322db9b6d';
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function validAccount(value: string): boolean { return uuid.test(value); }

export function validAmount(value: string): boolean {
  return /^(?:0|[1-9][0-9]{0,16})(?:\.[0-9]{1,2})?$/.test(value) && /[1-9]/.test(value);
}

export function validPayment(body: CreatePayment): boolean {
  return validAccount(body.sourceAccountId) && validAccount(body.destinationAccountId)
    && body.sourceAccountId.toLowerCase() !== body.destinationAccountId.toLowerCase()
    && validAmount(body.amount) && body.currency === 'BRL';
}

export class DraftStore {
  private readonly storageKey: string;

  constructor(private readonly storage: Storage, subject: string) {
    this.storageKey = 'payment-engine.unconfirmed.v1.' + subject;
  }

  read(): PaymentDraft | null {
    const value = this.storage.getItem(this.storageKey);
    if (value === null) return null;
    const draft = JSON.parse(value) as PaymentDraft;
    if (typeof draft?.key !== 'string' || !uuid.test(draft.key) ||
        typeof draft.body?.sourceAccountId !== 'string' ||
        typeof draft.body?.destinationAccountId !== 'string' ||
        typeof draft.body?.amount !== 'string' || !validPayment(draft.body)) {
      throw new Error('Unconfirmed request record is invalid');
    }
    return draft;
  }

  save(draft: PaymentDraft): void {
    this.storage.setItem(this.storageKey, JSON.stringify(draft));
  }

  clear(): void {
    this.storage.removeItem(this.storageKey);
  }
}
