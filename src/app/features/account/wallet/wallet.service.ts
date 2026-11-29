import { Injectable, effect, inject, signal } from '@angular/core';
import type { PaymentMethodCard, Wallet, WalletTransaction } from '../data-access/account-contract';
import { ACCOUNT_API } from '../data-access/account-api';
import { SessionService } from '../session/session.service';
import type { LoadState } from '../loans/loan-book.service';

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
    effect(() => {
      if (!this.session.signedIn()) this.clear();
    });
  }

  async loadWallet(force = false): Promise<void> {
    if (!force && (this.walletState() === 'loading' || this.walletState() === 'ready')) return;
    this.walletState.set('loading');
    try {
      this.wallet.set(await this.api.getWallet());
      this.walletState.set('ready');
    } catch {
      this.walletState.set('error');
    }
  }

  async loadCards(force = false): Promise<void> {
    if (!force && (this.cardsState() === 'loading' || this.cardsState() === 'ready')) return;
    this.cardsState.set('loading');
    try {
      this.cards.set(await this.api.listCards());
      this.cardsState.set('ready');
    } catch {
      this.cardsState.set('error');
    }
  }

  async loadTransactions(force = false): Promise<void> {
    if (!force && (this.txState() === 'loading' || this.txState() === 'ready')) return;
    this.txState.set('loading');
    try {
      this.transactions.set(await this.api.listWalletTransactions());
      this.txState.set('ready');
    } catch {
      this.txState.set('error');
    }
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
