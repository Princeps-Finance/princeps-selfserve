import { Injectable, inject, signal } from '@angular/core';
import { ACCOUNT_API } from '../data-access/account-api';
import { SessionService } from '../session/session.service';

/**
 * Asks the customer to confirm something sensitive (removing a card, changing a phone number, removing a passkey). With a passkey
 * the device asks for Face ID or a fingerprint; otherwise a fresh one-time code is texted. A screen calls `ask()` and waits: it gets
 * the proof, or null if the customer cancelled. Payments do not use this. The dialog that shows the question is
 * `StepUpDialogComponent`. The server still checks the code; this only collects it.
 */
@Injectable({ providedIn: 'root' })
export class StepUpService {
  /** What the open question is for ("Confirm this payment"), or null when none is open. */
  readonly purpose = signal<string | null>(null);
  private resolver: ((code: string | null) => void) | null = null;

  private readonly api = inject(ACCOUNT_API);

  constructor() {
    // A question for a customer who has signed out is cancelled, never shown to the next one.
    inject(SessionService).onCustomerChange(() => this.answer(null));
  }

  async ask(purpose: string): Promise<string | null> {
    try {
      const proof = await this.api.getPasskeyProof();
      if (proof) return proof;
    } catch {
      /* fall back to the texted code */
    }
    return this.askCode(purpose);
  }

  private askCode(purpose: string): Promise<string | null> {
    // Only one question at a time: a new one closes the old as cancelled.
    this.resolver?.(null);
    this.purpose.set(purpose);
    return new Promise<string | null>((resolve) => (this.resolver = resolve));
  }

  answer(code: string | null): void {
    const r = this.resolver;
    this.resolver = null;
    this.purpose.set(null);
    r?.(code);
  }
}
