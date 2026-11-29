/** The names the screens use for icons, and which filled (Iconly Bold) icon each one draws. One place, so the rail, the phone bar and the buttons match. */
export const ICON_SOURCE = {
  home: { own: 'home' },
  loans: { own: 'card' },
  payments: { own: 'time' },
  wallet: { generated: 'bold-wallet' },
  calculator: { own: 'calculate' },
  profile: { own: 'profile' },
  search: { own: 'search-line' },
  logout: { own: 'logout' },
  help: { generated: 'bold-help' },
  copy: { own: 'copy' },
  card: { own: 'card' },
  doc: { own: 'document' },
  arrow: { generated: 'outline-arrow-right' },
  close: { generated: 'bold-close' },
  check: { generated: 'bold-success' },
} as const;

export type NavIconName = keyof typeof ICON_SOURCE;
