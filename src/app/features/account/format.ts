import { formatNaira } from '../apply/money';

export { formatNaira };

/** "12 Dec 2026" from a plain day ("YYYY-MM-DD") or an ISO time, shown in Nigeria's calendar. */
export function formatDay(value: string | null): string {
  if (!value) return '';
  const [y, m, d] = value.slice(0, 10).split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('en-NG', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

/** Whole days from today to a plain day: 0 is today, 1 tomorrow, negative is in the past. */
export function daysUntil(value: string): number {
  const [y, m, d] = value.slice(0, 10).split('-').map(Number);
  const target = new Date(y, m - 1, d).getTime();
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  return Math.round((target - today) / 86_400_000);
}
