import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { ACCOUNT_API } from '../data-access/account-api';
import { LangService } from '../../../core/i18n/lang.service';
import { TPipe } from '../../../core/i18n/t.pipe';
import { ToastService } from '../../../shared/components/toast/toast.service';
import { WalletService } from './wallet.service';

/** Where the payment provider sends the customer back after saving a card. It asks the server whether the card was saved. */
@Component({
  selector: 'app-card-return',
  imports: [TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="page">
      @if (failed()) {
        <p class="error" role="alert">{{ 'account.cards.error' | t }}</p>
        <button type="button" class="alt" (click)="back()">{{ 'account.cards.back' | t }}</button>
      } @else {
        <p class="msg" role="status">{{ 'account.cards.finishing' | t }}</p>
      }
    </section>
  `,
  styles: [
    '.page { display: flex; flex-direction: column; gap: var(--space-3); padding-top: var(--space-6); } .msg { color: var(--ink-soft); margin: 0; } .error { color: var(--danger-text); margin: 0; }',
  ],
})
export class CardReturnComponent implements OnInit {
  /** From the address (`?reference=`). */
  /** From the address the provider sends the customer back to (`?reference=`). It proves nothing: the server is asked. */
  readonly reference = signal(inject(ActivatedRoute).snapshot.queryParamMap.get('reference') ?? '');
  private readonly api = inject(ACCOUNT_API);
  private readonly router = inject(Router);
  private readonly wallet = inject(WalletService);
  private readonly toast = inject(ToastService);
  private readonly lang = inject(LangService);
  protected readonly failed = signal(false);

  async ngOnInit(): Promise<void> {
    try {
      const card = this.reference() ? await this.api.completeAddCard(this.reference()) : null;
      if (!card) {
        this.failed.set(true);
        return;
      }
      this.toast.success(this.lang.t('account.cards.added'), 3500);
      await this.wallet.loadCards(true);
      await this.router.navigateByUrl('/account/wallet');
    } catch {
      this.failed.set(true);
    }
  }

  protected back(): void {
    void this.router.navigateByUrl('/account/wallet');
  }
}
