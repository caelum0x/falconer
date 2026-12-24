/** Amounts are integers with 7 decimals, prices are fUSD per base scaled by 1e14 (docs/INTERFACES.md §1). */
export const ONE = 10_000_000;
export const PRICE_SCALE = 1e14;

export type Raw = string | number | bigint | null | undefined;

export const toUnits = (raw: Raw): number | null => (raw === null || raw === undefined ? null : Number(raw) / ONE);
export const toPrice = (raw: Raw): number | null => (raw === null || raw === undefined ? null : Number(raw) / PRICE_SCALE);
export const fromUnits = (n: number): bigint => BigInt(Math.round(n * ONE));

const DASH = '–';

export function money(n: number | null | undefined, digits = 2): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return DASH;
  return n.toLocaleString('en-US', {minimumFractionDigits: digits, maximumFractionDigits: digits});
}
export const amount = (raw: Raw, digits = 2) => money(toUnits(raw), digits);

export function priceText(n: number | null | undefined): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return DASH;
  const digits = n >= 1000 ? 0 : n >= 10 ? 2 : 5;
  return money(n, digits);
}

export function pct(bps: number | null | undefined, signed = true): string {
  if (bps === null || bps === undefined || !Number.isFinite(bps)) return DASH;
  const v = bps / 100;
  const sign = signed && v > 0 ? '+' : v < 0 ? '−' : '';
  return `${sign}${Math.abs(v).toFixed(2)}%`;
}

/** Accepts ledger seconds or milliseconds. */
export const toMs = (t: number) => (t > 1e12 ? t : t * 1000);

export function ago(t: number | null | undefined, now = Date.now()): string {
  if (!t) return DASH;
  const s = Math.max(0, Math.round((now - toMs(t)) / 1000));
  if (s < 60) return `${s}s ago`;
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86_400) return `${Math.floor(s / 3600)} h ago`;
  return `${Math.floor(s / 86_400)} d ago`;
}

export const clock = (t: number) =>
  new Date(toMs(t)).toLocaleTimeString('en-GB', {hour: '2-digit', minute: '2-digit', second: '2-digit'});
export const dateText = (t: number) =>
  new Date(toMs(t)).toLocaleDateString('en-GB', {day: 'numeric', month: 'short', year: 'numeric'});

export const short = (s: string, head = 4, tail = 4) => (s.length <= head + tail + 1 ? s : `${s.slice(0, head)}…${s.slice(-tail)}`);
