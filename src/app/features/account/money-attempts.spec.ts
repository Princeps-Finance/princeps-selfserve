import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { apiOrigin } from '../../core/api-origin';
import type { LoanAccount, PayResult } from './data-access/account-contract';
import { PayDialogComponent } from './loans/dialogs/pay-dialog.component';
import { MoneyAttempts } from './money-attempts.service';
import { SessionService } from './session/session.service';

const api = (path: string) => `${apiOrigin()}/api/account${path}`;
const wrapped = (data: unknown) => ({ statusCode: 200, status: 'success', code: 'SUCCESS', data });
const unclear: PayResult = { status: 'failed', reason: 'service-down' };

const loan: LoanAccount = {
  id: 'ln-1',
  reference: 'PRN-1',
  kind: 'salary-backed',
  productName: 'IPPIS Salary Advance',
  status: 'active',
  principal: 300_000,
  totalRepayable: 360_000,
  outstanding: 240_000,
  arrears: 0,
  monthlyRepayment: 30_000,
  nextDueDate: '2026-12-25',
  instalmentsPaid: 4,
  instalmentsTotal: 12,
  ratePercent: 5,
  disbursedAt: '2026-08-01',
  topUp: { eligible: false },
  purchase: null,
  repaymentMethod: 'salary-deduction',
  mandateStatus: 'active',
  capabilities: {
    repayNow: true,
    repayEarly: true,
    liquidate: true,
    addCard: true,
    autoDebit: false,
    statement: true,
  },
};

describe('MoneyAttempts', () => {
  let attempts: MoneyAttempts;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    attempts = TestBed.inject(MoneyAttempts);
  });

  it('sends a running attempt only once, however often it is asked for', async () => {
    let finish!: (r: PayResult) => void;
    const send = vi.fn(() => new Promise<PayResult>((resolve) => (finish = resolve)));
    const first = attempts.run('pay:ln-1', { amount: 30_000, source: 'wallet' }, send);
    const second = attempts.run('pay:ln-1', { amount: 99_000, source: 'card', cardId: 'c1' }, send);
    expect(second).toBe(first);
    expect(send).toHaveBeenCalledTimes(1);
    finish({ status: 'successful', reference: 'PAY-1' });
    await expect(first).resolves.toEqual({ status: 'successful', reference: 'PAY-1' });
    expect(attempts.unresolved('pay:ln-1')).toBeNull();
  });

  it('retries an unclear attempt with its own key and details, and forgets it after a clear refusal', async () => {
    const send = vi.fn<(key: string, d: { amount: number }) => Promise<PayResult>>();
    send.mockResolvedValueOnce(unclear);
    await attempts.run('pay:ln-1', { amount: 30_000, source: 'wallet' }, send);
    expect(attempts.unresolved('pay:ln-1')?.details.amount).toBe(30_000);

    send.mockResolvedValueOnce({ status: 'failed', reason: 'declined' });
    await attempts.run('pay:ln-1', { amount: 99_000, source: 'wallet' }, send);
    const [firstKey] = send.mock.calls[0];
    const [secondKey, secondDetails] = send.mock.calls[1];
    expect(secondKey).toBe(firstKey);
    expect(secondDetails.amount).toBe(30_000);
    expect(attempts.unresolved('pay:ln-1')).toBeNull();
  });

  it('treats a thrown error as unclear, keeping the attempt', async () => {
    await expect(
      attempts.run('pay:ln-1', { amount: 30_000, source: 'wallet' }, () =>
        Promise.reject(new Error('offline')),
      ),
    ).resolves.toEqual(unclear);
    expect(attempts.unresolved('pay:ln-1')).not.toBeNull();
  });

  it('forgets everything on sign-out', async () => {
    const session = TestBed.inject(SessionService);
    session.start({ firstName: 'Ada', fullName: 'Ada Obi' });
    TestBed.tick();
    await attempts.run('pay:ln-1', { amount: 30_000, source: 'wallet' }, () =>
      Promise.resolve(unclear),
    );
    expect(attempts.unresolved('pay:ln-1')).not.toBeNull();
    const signOut = session.signOut();
    TestBed.inject(HttpTestingController)
      .match(() => true)
      .forEach((r) => r.flush(wrapped({})));
    await signOut;
    TestBed.tick();
    expect(attempts.unresolved('pay:ln-1')).toBeNull();
  });
});

describe('PayDialogComponent', () => {
  let http: HttpTestingController;

  beforeEach(() => {
    // jsdom has <dialog> but not its modal methods.
    HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
      this.setAttribute('open', '');
    };
    HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
      this.removeAttribute('open');
      this.dispatchEvent(new Event('close'));
    };
    TestBed.configureTestingModule({
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    });
    http = TestBed.inject(HttpTestingController);
  });

  /** Answers the wallet and cards reads the dialog makes each time it opens. */
  async function answerWalletReads() {
    const wallet = await vi.waitFor(() => http.expectOne(api('/wallet')));
    wallet.flush(wrapped({ wallet: { balance: 500_000, pending: 0, virtualAccount: null } }));
    const cards = await vi.waitFor(() => http.expectOne(api('/cards')));
    cards.flush(wrapped({ cards: [] }));
  }

  async function settle(fixture: { detectChanges(): void; whenStable(): Promise<unknown> }) {
    await fixture.whenStable();
    fixture.detectChanges();
  }

  async function openDialog() {
    const fixture = TestBed.createComponent(PayDialogComponent);
    fixture.componentRef.setInput('loan', loan);
    fixture.componentRef.setInput('open', true);
    fixture.detectChanges();
    await answerWalletReads();
    await settle(fixture);
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(payButton(fixture.nativeElement).disabled).toBe(false);
    });
    return fixture;
  }

  async function reopen(fixture: Awaited<ReturnType<typeof openDialog>>) {
    fixture.componentRef.setInput('open', false);
    fixture.detectChanges();
    fixture.componentRef.setInput('open', true);
    fixture.detectChanges();
    await answerWalletReads();
    await settle(fixture);
  }

  const payButton = (el: HTMLElement) => el.querySelector<HTMLButtonElement>('button.cta')!;

  it('keeps a payment that is still running when the window is closed and reopened, and never sends a second one', async () => {
    const fixture = await openDialog();
    const el = fixture.nativeElement as HTMLElement;
    payButton(el).click();
    const first = await vi.waitFor(() => http.expectOne({ method: 'POST', url: api('/payments') }));

    await reopen(fixture);

    expect(payButton(el).disabled).toBe(true);
    expect(payButton(el).textContent).toContain('Working');
    payButton(el).click();
    http.expectNone({ method: 'POST', url: api('/payments') });

    first.flush(
      wrapped({ status: 'successful', reference: 'PAY-1', amount: 30_000, date: '2026-11-29' }),
    );
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(el.textContent).toContain('PAY-1');
    });
  });

  it('retries a payment that ended unclearly with the same key and amount, even after reopening', async () => {
    const fixture = await openDialog();
    const el = fixture.nativeElement as HTMLElement;
    payButton(el).click();
    const first = await vi.waitFor(() => http.expectOne({ method: 'POST', url: api('/payments') }));
    const key = first.request.headers.get('Idempotency-Key');
    first.flush(null, { status: 502, statusText: 'Bad Gateway' });
    await fixture.whenStable();

    await reopen(fixture);

    const chips = el.querySelectorAll<HTMLButtonElement>('.chip');
    expect([...chips].every((chip) => chip.disabled)).toBe(true);
    expect(payButton(el).disabled).toBe(false);
    payButton(el).click();
    const retry = await vi.waitFor(() => http.expectOne({ method: 'POST', url: api('/payments') }));
    expect(retry.request.headers.get('Idempotency-Key')).toBe(key);
    expect(retry.request.body).toEqual(first.request.body);
    retry.flush(wrapped({ status: 'successful', reference: 'PAY-2' }));
  });
});
