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
  check(): Promise<void>;
  form: { patchValue(value: Record<string, string>): void };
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

  async function startCalculator() {
    const fixture = TestBed.createComponent(CalculatorComponent);
    fixture.detectChanges();
    (await vi.waitFor(() => http.expectOne(account('/banks')))).flush(
      wrapped({ banks: [{ code: '058', name: 'GTBank' }] }),
    );
    (await vi.waitFor(() => http.expectOne(account('/profile')))).flush(null, {
      status: 503,
      statusText: 'Unavailable',
    });
    return fixture.componentInstance as unknown as CalculatorSteps;
  }

  async function fillSalaryAndCheck(calc: CalculatorSteps, employer: string, staffNumber: string) {
    calc.form.patchValue({
      employer,
      bankCode: '058',
      accountNumber: '0123456789',
      ippisNumber: ` ${staffNumber} `,
    });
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
    return request.request.body;
  }

  it('sends the MDA code as the employer for state staff, with the staff number', async () => {
    const calc = await startCalculator();
    calc.choose('state');
    calc.toSalary();
    (await vi.waitFor(() => http.expectOne(v2('/mdas')))).flush(
      wrapped([
        { code: 'ADSUBEB', name: 'State Universal Basic Education Board', state: 'Adamawa' },
      ]),
    );
    const body = await fillSalaryAndCheck(calc, 'ADSUBEB', 'AD-4471');
    expect(body).toEqual({
      employmentType: 'government',
      governmentLevel: 'state',
      channel: 'remita',
      bankCode: '058',
      accountNumber: '0123456789',
      ippisNumber: 'AD-4471',
      employer: 'ADSUBEB',
    });
  });

  it('sends the Dedukt employer id for paramilitary staff, with the staff number', async () => {
    const calc = await startCalculator();
    calc.choose('paramilitary');
    calc.toSalary();
    (await vi.waitFor(() => http.expectOne(v2('/paramilitary/employers')))).flush(
      wrapped([{ id: 'emp-nscdc', name: 'NSCDC' }]),
    );
    const body = await fillSalaryAndCheck(calc, 'emp-nscdc', '778812');
    expect(body).toMatchObject({ channel: 'dedukt', employer: 'emp-nscdc', ippisNumber: '778812' });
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
