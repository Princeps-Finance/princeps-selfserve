import type { Dictionary } from './dictionaries/dictionary';

export type Lang = 'en' | 'yo' | 'ig' | 'ha';

export const LANGUAGES: readonly { code: Lang; endonym: string; english: string; hello: string }[] =
  [
    { code: 'en', endonym: 'English', english: 'English', hello: 'Hello' },
    { code: 'yo', endonym: 'Yorùbá', english: 'Yoruba', hello: 'Ẹ nlẹ́ o' },
    { code: 'ig', endonym: 'Igbo', english: 'Igbo', hello: 'Nnọọ' },
    { code: 'ha', endonym: 'Hausa', english: 'Hausa', hello: 'Sannu' },
  ] as const;

export const loadTranslation: Record<Exclude<Lang, 'en'>, () => Promise<Dictionary>> = {
  // The customer account's screens (/account) come with their own dictionary, merged in under the "account." prefix.
  yo: () =>
    Promise.all([import('./dictionaries/yo'), import('./dictionaries/account.yo')]).then(
      ([{ yoruba }, { accountYoruba }]) => ({ ...yoruba, ...accountYoruba }),
    ),
  ig: () =>
    Promise.all([import('./dictionaries/ig'), import('./dictionaries/account.ig')]).then(
      ([{ igbo }, { accountIgbo }]) => ({ ...igbo, ...accountIgbo }),
    ),
  ha: () =>
    Promise.all([import('./dictionaries/ha'), import('./dictionaries/account.ha')]).then(
      ([{ hausa }, { accountHausa }]) => ({ ...hausa, ...accountHausa }),
    ),
};
