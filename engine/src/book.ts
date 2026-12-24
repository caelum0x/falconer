// The record of a falcon, with the same arithmetic as the flock contract: starts at 10,000 fUSD, buys and
// sells a share of it, filled 30 bps worse than the oracle. Era "paper" is the season before the contracts
// are deployed (and in keyless worlds): a calculation, not fills.
import { BOOK_START, PRICE, SYMBOLS } from './config.ts';
import { one, run } from './db.ts';
import { quoteOf } from './market/oracles.ts';
import { now } from './util.ts';
import type { Holding } from './falcons/types.ts';

export type Book = { cash: bigint; base: bigint[]; peak: bigint; maxDrawdownBps: number; born: number };

export function getBook(slug: string): Book {
  const row = one('SELECT * FROM books WHERE slug = ?', slug);
  if (!row) return { cash: BOOK_START, base: SYMBOLS.map(() => 0n), peak: BOOK_START, maxDrawdownBps: 0, born: now() };
  return { cash: BigInt(row.cash), base: (JSON.parse(row.base) as string[]).map(BigInt), peak: BigInt(row.peak), maxDrawdownBps: row.max_dd, born: row.born };
}

export const saveBook = (slug: string, b: Book) =>
  run('INSERT OR REPLACE INTO books VALUES (?, ?, ?, ?, ?, ?)', slug, b.cash.toString(),
    JSON.stringify(b.base.map(String)), b.peak.toString(), b.maxDrawdownBps, b.born);

/** Value at oracle prices; null when a held coin has no agreed price. */
export function valueOf(book: Book): bigint | null {
  let total = book.cash;
  for (const [i, amount] of book.base.entries()) {
    if (amount === 0n) continue;
    const price = quoteOf(i)?.price;
    if (!price) return null;
    total += (amount * price) / PRICE;
  }
  return total;
}

export function fill(book: Book, market: number, side: 'buy' | 'sell', bps: number, oracle: bigint): { book: Book; price: bigint } {
  const price = (oracle * (side === 'buy' ? 10_030n : 9_970n)) / 10_000n;
  const base = [...book.base];
  let cash = book.cash;
  if (side === 'buy') {
    const spend = (cash * BigInt(bps)) / 10_000n;
    cash -= spend;
    base[market] += (spend * PRICE) / price;
  } else {
    const sold = (base[market] * BigInt(bps)) / 10_000n;
    base[market] -= sold;
    cash += (sold * price) / PRICE;
  }
  return { book: { ...book, cash, base }, price };
}

/** Records the value now and moves peak and worst fall. */
export function mark(slug: string): void {
  const book = getBook(slug);
  const value = valueOf(book);
  if (value === null) return;
  const peak = value > book.peak ? value : book.peak;
  const fall = Number(((peak - value) * 10_000n) / peak);
  saveBook(slug, { ...book, peak, maxDrawdownBps: Math.max(book.maxDrawdownBps, fall) });
  run('INSERT OR REPLACE INTO navs VALUES (?, ?, ?)', slug, now(), value.toString());
}

export function holding(book: Book): Holding {
  const value = valueOf(book) ?? book.peak;
  const share = (x: bigint) => (value === 0n ? 0 : Number((x * 10_000n) / value) / 10_000);
  return {
    cashShare: share(book.cash),
    shares: book.base.map((amount, i) => share((amount * (quoteOf(i)?.price ?? 0n)) / PRICE)),
    returnPct: Number(((value - BOOK_START) * 10_000n) / BOOK_START) / 100,
    drawdownPct: book.maxDrawdownBps / 100,
  };
}

export const returnBps = (value: bigint) => Number(((value - BOOK_START) * 10_000n) / BOOK_START);
