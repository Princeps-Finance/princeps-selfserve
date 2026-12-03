import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { apiOrigin } from '../../core/api-origin';
import { CalculatorComponent } from './calculator/calculator.component';
import { HttpAccountApi } from './data-access/http-account-api';

const account = (path: string) => `${apiOrigin()}/api/account${path}`;
const v2 = (path: string) => `${apiOrigin()}/api/v2${path}`;
const wrapped = (data: unknown) => ({ statusCode: 200, status: 'success', code: 'SUCCESS', data });

/** The calculator's own steps, reached the way its buttons reach them. */
interface CalculatorSteps {
  choose(work: string): void;
  toSalary(): void;
  chooseChannel(channel: string): void;
  check(): Promise<void>;
  form: { patchValue(value: Record<string, string>): void };
  employerOptions(): { value: string }[];
}

describe('loan calculator: what it sends to POST /api/account/eligibility', () => {
  let http: HttpTestingController;

  beforeEach(() => {
    try {
      localStorage.clear();
    } catch {
      /* reference lists are cached there */
    }
    TestBed.configureTestingModule({
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    });
    http = TestBed.inject(HttpTestingController);
  });

  async function startCalculator(work: string) {
    const fixture = TestBed.createComponent(CalculatorComponent);
    fixture.detectChanges();
    (await vi.waitFor(() => http.expectOne(account('/banks')))).flush(
      wrapped({ banks: [{ code: '058', name: 'GTBank' }] }),
    );
    (await vi.waitFor(() => http.expectOne(account('/profile')))).flush(null, {
      status: 503,
      statusText: 'Unavailable',
    });
    const calc = fixture.componentInstance as unknown as CalculatorSteps;
    calc.choose(work);
    calc.toSalary();
    return calc;
  }

  async function answerMdas() {
    (await vi.waitFor(() => http.expectOne(v2('/mdas')))).flush(
      wrapped([
        { code: 'ADSUBEB', name: 'State Universal Basic Education Board', state: 'Adamawa' },
      ]),
    );
  }

  async function answerDeduktEmployers() {
    (await vi.waitFor(() => http.expectOne(v2('/paramilitary/employers')))).flush(
      wrapped([
        { id: 'emp-nscdc', name: 'NSCDC' },
        { id: 'other', name: 'Other (manual review)' },
      ]),
    );
  }

  async function fillSalaryAndCheck(calc: CalculatorSteps, fields: Record<string, string> = {}) {
    calc.form.patchValue({ bankCode: '058', accountNumber: '0123456789', ...fields });
    // Changing the bank and the account number each start a name lookup; only the latest counts.
    const lookups = await vi.waitFor(() => {
      const found = http.match(account('/resolve-account'));
      expect(found.length).toBeGreaterThan(0);
      return found;
    });
    for (const lookup of lookups) lookup.flush(wrapped({ status: 'ok', accountName: 'ADA OBI' }));
    await new Promise((resolve) => setTimeout(resolve));
    const checking = calc.check();
    const request = await vi.waitFor(() =>
      http.expectOne({ method: 'POST', url: account('/eligibility') }),
    );
    request.flush(wrapped({ status: 'not-found' }));
    await checking;
    http.expectNone(v2('/mdas'));
    http.expectNone(v2('/paramilitary/employers'));
    return request.request.body;
  }

  const salary = { bankCode: '058', accountNumber: '0123456789' };

  it('federal on IPPIS: the IPPIS number, no employer', async () => {
    const calc = await startCalculator('federal');
    const body = await fillSalaryAndCheck(calc, { ippisNumber: ' 778812 ' });
    expect(body).toEqual({
      employmentType: 'government',
      governmentLevel: 'federal',
      channel: 'ippis',
      ...salary,
      ippisNumber: '778812',
    });
  });

  it('federal on Dedukt: the Dedukt employer id and the staff number, never "Other"', async () => {
    const calc = await startCalculator('federal');
    calc.chooseChannel('dedukt');
    await answerDeduktEmployers();
    await vi.waitFor(() =>
      expect(calc.employerOptions().map((o) => o.value)).toEqual(['emp-nscdc']),
    );
    const body = await fillSalaryAndCheck(calc, { employer: 'emp-nscdc', ippisNumber: 'FG-31' });
    expect(body).toMatchObject({ channel: 'dedukt', employer: 'emp-nscdc', ippisNumber: 'FG-31' });
  });

  it('state on Remita (the usual way): neither employer nor staff number', async () => {
    const calc = await startCalculator('state');
    const body = await fillSalaryAndCheck(calc, { ippisNumber: 'left over' });
    expect(body).toEqual({
      employmentType: 'government',
      governmentLevel: 'state',
      channel: 'remita',
      ...salary,
    });
  });

  it('state on Dedukt: the MDA code as the employer, with the staff number', async () => {
    const calc = await startCalculator('state');
    calc.chooseChannel('dedukt');
    await answerMdas();
    const body = await fillSalaryAndCheck(calc, { employer: 'ADSUBEB', ippisNumber: ' AD-4471 ' });
    expect(body).toEqual({
      employmentType: 'government',
      governmentLevel: 'state',
      channel: 'dedukt',
      ...salary,
      ippisNumber: 'AD-4471',
      employer: 'ADSUBEB',
    });
  });

  it('paramilitary: always Dedukt, with the employer id and the staff number', async () => {
    const calc = await startCalculator('paramilitary');
    await answerDeduktEmployers();
    const body = await fillSalaryAndCheck(calc, { employer: 'emp-nscdc', ippisNumber: '778812' });
    expect(body).toMatchObject({ channel: 'dedukt', employer: 'emp-nscdc', ippisNumber: '778812' });
  });

  it('corper: Remita with the months left, and no staff number', async () => {
    const calc = await startCalculator('corper');
    const body = await fillSalaryAndCheck(calc);
    expect(body).toEqual({
      employmentType: 'corper',
      nyscMonthsRemaining: 6,
      channel: 'remita',
      ...salary,
    });
  });
});

describe('adding a passkey', () => {
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    http = TestBed.inject(HttpTestingController);
    vi.stubGlobal('PublicKeyCredential', function PublicKeyCredential() {});
    Object.defineProperty(navigator, 'credentials', {
      configurable: true,
      value: {
        create: vi.fn().mockResolvedValue({
          rawId: new Uint8Array([1, 2]).buffer,
          response: {
            clientDataJSON: new Uint8Array([3]).buffer,
            attestationObject: new Uint8Array([4]).buffer,
          },
        }),
      },
    });
  });

  afterEach(() => vi.unstubAllGlobals());

  it('sends the step-up proof with the new passkey', async () => {
    const client = TestBed.inject(HttpAccountApi);
    const result = client.addPasskey('This phone', '123456');
    (await vi.waitFor(() => http.expectOne(account('/passkeys/options')))).flush(
      wrapped({
        challengeId: 'ch-1',
        challenge: 'AQID',
        userId: 'dXNlcg',
        userName: 'ada',
        displayName: 'Ada',
      }),
    );
    const save = await vi.waitFor(() =>
      http.expectOne({ method: 'POST', url: account('/passkeys') }),
    );
    expect(save.request.body).toMatchObject({
      challengeId: 'ch-1',
      name: 'This phone',
      code: '123456',
    });
    save.flush(
      wrapped({
        passkey: { id: 'pk-1', name: 'This phone', createdAt: '2026-12-02', lastUsedAt: null },
      }),
    );
    await expect(result).resolves.toMatchObject({ status: 'ok' });
  });
});
