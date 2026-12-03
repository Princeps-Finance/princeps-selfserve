import { Injectable, inject, signal } from '@angular/core';
import type { PayoffQuote, PaySource } from './data-access/account-contract';
import { SessionService } from './session/session.service';

/** Exactly what is being paid. While an attempt is unresolved the screen shows these and nothing else can be chosen. */
export interface MoneyDetails {
  amount: number;
  source: PaySource;
  cardId?: string;
  /** A payoff pays one quote; reopening must not fetch another while this one may still be going through. */
  quote?: PayoffQuote;
}

/** A failed answer that says nothing about whether money moved (dropped connection, timeout, server error). */
export interface Unclear {
  status: 'failed';
  reason: 'service-down';
}

export interface MoneyAttempt<R> {
  /** The Idempotency-Key. It stays the same until the outcome is known, so a retry can never charge twice. */
  readonly key: string;
  readonly details: MoneyDetails;
  /** The request still running, or null when it ended without a clear answer. */
  running: Promise<R> | null;
}

const isUnclear = (result: unknown): result is Unclear =>
  !!result &&
  typeof result === 'object' &&
  (result as Unclear).status === 'failed' &&
  (result as Unclear).reason === 'service-down';

/**
 * Money actions (a repayment, a payoff, a wallet top-up) whose outcome is not known yet: still running, or ended in a way that does
 * not say whether money moved. They live here, not in a dialog or page, so closing and reopening the dialog or leaving the page cannot
 * start a second charge with a new key: the screen reattaches to the running request, or retries the unclear one with the same key
 * and the same details. An attempt is forgotten only once its outcome is clear (paid, sent to the provider, or a definite refusal),
 * and on sign-out. Held in memory only.
 */
@Injectable({ providedIn: 'root' })
export class MoneyAttempts {
  private readonly session = inject(SessionService);
  private readonly attempts = new Map<string, MoneyAttempt<unknown>>();
  /** Bumped whenever an attempt starts or ends, so screens that read `unresolved()` in a computed update. */
  private readonly version = signal(0);

  constructor() {
    this.session.onCustomerChange(() => {
      this.attempts.clear();
      this.version.update((v) => v + 1);
    });
  }

  /** The attempt for this action whose outcome is not known yet, if any. */
  unresolved<R>(id: string): MoneyAttempt<R> | null {
    this.version();
    return (this.attempts.get(id) as MoneyAttempt<R> | undefined) ?? null;
  }

  /**
   * Sends the action once per attempt. With an unresolved attempt for `id`, the running request is returned, or the unclear one is
   * retried with its own key and details (the `details` given here are then ignored). Never throws: a thrown error counts as unclear.
   */
  run<R>(
    id: string,
    details: MoneyDetails,
    send: (key: string, details: MoneyDetails) => Promise<R>,
  ): Promise<R> {
    const existing = this.attempts.get(id) as MoneyAttempt<R> | undefined;
    if (existing?.running) return existing.running;
    const attempt: MoneyAttempt<R> = existing ?? {
      key: crypto.randomUUID(),
      details,
      running: null,
    };
    const running: Promise<R> = send(attempt.key, attempt.details)
      .catch((): R => ({ status: 'failed', reason: 'service-down' }) as R)
      .then((result) => {
        if (this.attempts.get(id) === attempt) {
          if (isUnclear(result)) attempt.running = null;
          else this.attempts.delete(id);
          this.version.update((v) => v + 1);
        }
        return result;
      });
    attempt.running = running;
    this.attempts.set(id, attempt as MoneyAttempt<unknown>);
    this.version.update((v) => v + 1);
    return running;
  }
}
