import { accountEnglish } from './account.en';
import { accountHausa } from './account.ha';
import { accountIgbo } from './account.ig';
import { accountYoruba } from './account.yo';

/** Strings that are the same in every language on purpose: the brand and channel names. */
const SAME_EVERYWHERE = new Set([
  'account.app.name',
  'account.payments.channel.ussd',
  'account.help.whatsapp',
  'account.signin.where.email',
  'account.profile.email',
]);

describe.each([
  ['Yoruba', accountYoruba],
  ['Igbo', accountIgbo],
  ['Hausa', accountHausa],
])('%s account dictionary', (_name, dictionary) => {
  it('has every key', () => {
    expect(Object.keys(accountEnglish).filter((key) => !(key in dictionary))).toEqual([]);
  });

  it('has no sentence left in English', () => {
    const left = Object.keys(accountEnglish).filter(
      (key) =>
        accountEnglish[key] === dictionary[key] &&
        accountEnglish[key].length > 3 &&
        !SAME_EVERYWHERE.has(key),
    );
    expect(left).toEqual([]);
  });

  it('keeps every {placeholder} the English text has', () => {
    const holders = (message: string) => (message.match(/\{\w+\}/g) ?? []).sort().join();
    const bad = Object.keys(accountEnglish).filter(
      (key) => holders(accountEnglish[key]) !== holders(dictionary[key] ?? ''),
    );
    expect(bad).toEqual([]);
  });

  it('only uses the "account." prefix, so it never overrides an application string', () => {
    expect(Object.keys(dictionary).filter((key) => !key.startsWith('account.'))).toEqual([]);
  });
});
