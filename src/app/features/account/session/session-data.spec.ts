import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { apiOrigin } from '../../../core/api-origin';
import { LoanBookService } from '../loans/loan-book.service';
import { WalletService } from '../wallet/wallet.service';
import { SessionService } from './session.service';

const api = (path: string) => `${apiOrigin()}/api/account${path}`;
const wrapped = (data: unknown) => ({ statusCode: 200, status: 'success', code: 'SUCCESS', data });
const ada = { firstName: 'Ada', fullName: 'Ada Obi' };
const bola = { firstName: 'Bola', fullName: 'Bola Ade' };

const adaLoan = {
  id: 'ln-ada',
  reference: 'PRN-ADA',
  kind: 'salary-backed',
  productName: "Ada's loan",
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

describe('account data across a change of customer', () => {
  let http: HttpTestingController;
  let session: SessionService;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    http = TestBed.inject(HttpTestingController);
    session = TestBed.inject(SessionService);
  });

  async function signOutThenIn(next: typeof bola) {
    const out = session.signOut();
    (await vi.waitFor(() => http.expectOne(api('/sign-out')))).flush(wrapped({}));
    await out;
    session.start(next);
  }

  it('throws away loans that arrive after their customer signed out, and loads the next customer afresh', async () => {
    const book = TestBed.inject(LoanBookService);
    session.start(ada);
    const adaLoad = book.loadLoans();
    const adaRequest = await vi.waitFor(() => http.expectOne(api('/loans')));

    await signOutThenIn(bola);
    expect(book.loans()).toEqual([]);
    expect(book.loansState()).toBe('idle');

    adaRequest.flush(wrapped({ loans: [adaLoan] }));
    await adaLoad;
    expect(book.loans()).toEqual([]);
    expect(book.loansState()).toBe('idle');

    const bolaLoad = book.loadLoans();
    (await vi.waitFor(() => http.expectOne(api('/loans')))).flush(wrapped({ loans: [] }));
    await bolaLoad;
    expect(book.loansState()).toBe('ready');
    expect(book.loans()).toEqual([]);
  });

  it('clears cached data at the moment of sign-out, not later', async () => {
    const book = TestBed.inject(LoanBookService);
    session.start(ada);
    const load = book.loadLoans();
    (await vi.waitFor(() => http.expectOne(api('/loans')))).flush(wrapped({ loans: [adaLoan] }));
    await load;
    expect(book.loans().length).toBe(1);

    void session.signOut();
    expect(book.loans()).toEqual([]);
    http.match(api('/sign-out')).forEach((r) => r.flush(wrapped({})));
  });

  it('does the same for the wallet', async () => {
    const wallet = TestBed.inject(WalletService);
    session.start(ada);
    const adaLoad = wallet.loadWallet();
    const adaRequest = await vi.waitFor(() => http.expectOne(api('/wallet')));

    await signOutThenIn(bola);
    adaRequest.flush(
      wrapped({
        wallet: {
          balance: 50_000,
          pending: 0,
          virtualAccount: { bankName: 'Wema', accountNumber: '0123456789', accountName: 'Ada Obi' },
        },
      }),
    );
    await adaLoad;
    expect(wallet.wallet()).toBeNull();
    expect(wallet.walletState()).toBe('idle');
  });
});
