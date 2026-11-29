import { Injectable, inject, signal } from '@angular/core';
import type { PaymentMethodCard, Wallet, WalletTransaction } from '../data-access/account-contract';
import { ACCOUNT_API } from '../data-access/account-api';
import { SessionService } from '../session/session.service';
import { type LoadState, loadForSession } from '../session/load-for-session';

/** The customer's wallet, saved cards and wallet activity, loaded once and shared. Cleared on sign out. */
@Injectable({ providedIn: 'root' })
export class WalletService {
  private readonly api = inject(ACCOUNT_API);
  private readonly session = inject(SessionService);

  readonly wallet = signal<Wallet | null>(null);
  readonly cards = signal<PaymentMethodCard[]>([]);
  readonly transactions = signal<WalletTransaction[]>([]);
  readonly walletState = signal<LoadState>('idle');
  readonly cardsState = signal<LoadState>('idle');
  readonly txState = signal<LoadState>('idle');

  constructor() {
    this.session.onCustomerChange(() => this.clear());
  }

  loadWallet(force = false): Promise<void> {
    return loadForSession(
      this.session,
      this.walletState,
      this.wallet,
      () => this.api.getWallet(),
      force,
    );
  }

  loadCards(force = false): Promise<void> {
    return loadForSession(
      this.session,
      this.cardsState,
      this.cards,
      () => this.api.listCards(),
      force,
    );
  }

  loadTransactions(force = false): Promise<void> {
    return loadForSession(
      this.session,
      this.txState,
      this.transactions,
      () => this.api.listWalletTransactions(),
      force,
    );
  }

  /** After any money moved: everything that shows money is loaded again. */
  refreshAll(): void {
    void this.loadWallet(true);
    void this.loadTransactions(true);
    void this.loadCards(true);
  }

  private clear(): void {
    this.wallet.set(null);
    this.cards.set([]);
    this.transactions.set([]);
    this.walletState.set('idle');
    this.cardsState.set('idle');
    this.txState.set('idle');
  }
}
