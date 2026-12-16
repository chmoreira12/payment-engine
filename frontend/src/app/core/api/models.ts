export type PaymentStatus = 'PENDING' | 'COMPLETED' | 'REJECTED';

export interface Payment {
  readonly id: string;
  readonly sourceAccountId: string;
  readonly destinationAccountId: string;
  readonly amount: string;
  readonly currency: string;
  readonly status: PaymentStatus;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly journalId: string | null;
  readonly reasonCode: string | null;
}

export interface PaymentPage {
  readonly items: readonly Payment[];
  readonly page: number;
  readonly size: number;
  readonly totalElements: number;
  readonly totalPages: number;
}

export interface Slice<T> {
  readonly items: readonly T[];
  readonly page: number;
  readonly size: number;
  readonly hasNext: boolean;
}

export interface PaymentSummary {
  readonly pendingPayments: number;
  readonly completedPayments: number;
  readonly rejectedPayments: number;
  readonly stalePendingPayments: number;
  readonly unpublishedEvents: number;
  readonly deferredEvents: number;
  readonly oldestPendingAgeSeconds: number;
}

export interface Account {
  readonly id: string;
  readonly name: string;
  readonly active: boolean;
  readonly currency: string;
  readonly balance: string;
}

export interface LedgerReconciliation {
  readonly accountCount: number;
  readonly balanceMismatchCount: number;
  readonly inconsistentPaymentCount: number;
  readonly totalDebits: string;
  readonly totalCredits: string;
  readonly totalBalance: string;
  readonly consistent: boolean;
}

export interface CreatePayment {
  readonly sourceAccountId: string;
  readonly destinationAccountId: string;
  readonly amount: string;
  readonly currency: 'BRL';
}

export type StatementDirection = 'DEBIT' | 'CREDIT';

export interface StatementEntry {
  readonly journalId: string;
  readonly paymentId: string | null;
  readonly kind: 'OPENING' | 'PAYMENT';
  readonly direction: StatementDirection;
  readonly counterpartyAccountId: string;
  readonly amount: string;
  readonly currency: string;
  readonly createdAt: string;
}

export type PublicationState = 'PENDING' | 'RETRY_PENDING' | 'PUBLISHED';

export interface OutboxEvent {
  readonly eventId: string;
  readonly paymentId: string;
  readonly eventType: 'PaymentRequested' | 'PaymentCompleted' | 'PaymentRejected';
  readonly topic: string;
  readonly eventKey: string;
  readonly createdAt: string;
  readonly publishedAt: string | null;
  readonly failureCount: number;
  readonly nextAttemptAt: string | null;
  readonly state: PublicationState;
}

export interface LedgerPaymentSnapshot {
  readonly paymentId: string;
  readonly sourceAccountId: string;
  readonly destinationAccountId: string;
  readonly amount: string;
  readonly currency: string;
  readonly status: 'COMPLETED' | 'REJECTED';
  readonly journalId: string | null;
  readonly reasonCode: string | null;
  readonly processedAt: string;
  readonly outcomeEventId: string | null;
  readonly outcomePublishedAt: string | null;
}
