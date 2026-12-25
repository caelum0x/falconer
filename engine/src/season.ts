// The season: each falcon decides on its own clock, the decision is checked, hashed and put on chain:
// as a flight when the contracts are deployed, else as a signed testnet transaction carrying the hash.
import { createHash } from 'node:crypto';
import { Memo, Operation, TransactionBuilder, BASE_FEE } from '@stellar/stellar-sdk';
import { AI_APART_S, KEYLESS, loadWorld, PASSPHRASE, SYMBOLS, WATCH } from './config.ts';
import { one, run } from './db.ts';
import { publish } from './bus.ts';
import { FALCONS } from './falcons/index.ts';
import type { Mind, Snapshot } from './falcons/types.ts';
import { candles } from './market/candles.ts';
import { quoteOf } from './market/oracles.ts';
import { inTurn, server, submit } from './chain/rpc.ts';
import { ensureFunded, trader } from './keys.ts';
import { fill, getBook, holding, mark, saveBook } from './book.ts';
import { check } from './risk.ts';
import { bookKey, fly, ours } from './flight.ts';
import { log, message, now } from './util.ts';

export const reasonOf = (slug: string, ts: number, market: number, side: string, bps: number, sentence: string) =>
  createHash('sha256').update(JSON.stringify([slug, ts, market, side, bps, sentence])).digest();

async function anchor(slug: string, label: string, reason: Buffer): Promise<string> {
  const key = trader(slug);
  await ensureFunded(key);
  return inTurn(key.publicKey(), async () => {
    const source = await server.getAccount(key.publicKey());
    const tx = new TransactionBuilder(source, { fee: (Number(BASE_FEE) * 100).toString(), networkPassphrase: PASSPHRASE })
      .addOperation(Operation.manageData({ name: 'falconer', value: label.slice(0, 64) }))
      .addMemo(Memo.hash(reason))
      .setTimeout(60)
      .build();
    tx.sign(key);
    return (await submit(tx)).hash;
  });
}

export function snapshot(key: string): Snapshot {
  return {
    markets: SYMBOLS.map((symbol, i) => {
      const price = quoteOf(i)?.price;
      return { symbol, bars: candles(symbol), price: price ? Number(price) / 1e14 : null };
    }),
    holding: holding(getBook(key)),
  };
}

const lastAt = (slug: string) => one<{ ts: number }>('SELECT max(ts) AS ts FROM decisions WHERE slug = ?', slug)?.ts ?? 0;
const ordersToday = (slug: string) =>
  one<{ n: number }>('SELECT count(*) AS n FROM decisions WHERE slug = ? AND tx IS NOT NULL AND ts >= ?', slug, now() - (now() % 86400))!.n;

const busy = new Set<string>();

export async function decide(falcon: Mind) {
  const { slug } = falcon;
  if (WATCH) throw new Error('watch mode does not decide or sign');
  if (busy.has(slug)) throw new Error(`${slug} is deciding already`);
  if (SYMBOLS.some((s) => candles(s).length < 300) || !quoteOf(0)) throw new Error('market data is not loaded yet');
  busy.add(slug);
  try {
    return await decideNow(falcon);
  } finally {
    busy.delete(slug);
  }
}

async function decideNow(falcon: Mind) {
  const { slug } = falcon;
  const world = loadWorld();
  const flying = world && ours(world, slug);
  const key = bookKey(flying ? world : null, slug);
  const ts = now();
  const seen = snapshot(key);
  const decision = await falcon.decide(seen);
  const { order, note: riskNote } = check(decision, holding(getBook(key)), ordersToday(slug));
  const market = decision.hold ? null : decision.market;
  const side = decision.hold ? 'hold' : decision.side;
  const bps = order?.bps ?? (decision.hold ? 0 : decision.bps);
  const oracle = market === null ? null : quoteOf(market)?.price ?? null;
  const reason = reasonOf(slug, ts, market ?? -1, side, bps, decision.sentence);
  const recorded = decision.recorded ? `AI answer recorded ${decision.recorded}, replayed (keyless)` : null;
  const smaller = decision.by ? `answered by ${decision.by.replace('openai/', '')}` : null;
  let note = [riskNote, recorded, smaller, decision.failed].filter(Boolean).join('; ') || null;
  let tx: string | null = null;
  let bookPrice: bigint | null = null;
  let mode = 'none';

  if (order) {
    if (!oracle) {
      note = 'no order: the oracles do not agree on a price';
    } else {
      try {
        if (flying) {
          const sent = await fly(world, slug, order.market, order.side, order.bps, reason);
          tx = sent.hash;
          mode = 'flight';
          if (sent.dropped.length) note = `left out, would break the block: ${sent.dropped.length}`;
          publish('flight', { slug, tx, took: sent.flight?.took, refused: sent.flight?.refused });
        } else {
          tx = await anchor(slug, `${slug} ${order.side} ${SYMBOLS[order.market]} ${order.bps}bps`, reason);
          const filled = fill(getBook(key), order.market, order.side, order.bps, oracle);
          saveBook(key, filled.book);
          bookPrice = filled.price;
          mode = 'paper';
        }
      } catch (error) {
        note = `order not placed: ${message(error)}`;
        log(`${slug}: ${note}`);
      }
    }
  }
  run(`INSERT INTO decisions (slug, ts, market, side, bps, sentence, reason, oracle, book_price, mode, mind, tx, note)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    slug, ts, market, side, bps, decision.sentence, reason.toString('hex'), oracle?.toString() ?? null,
    bookPrice?.toString() ?? null, mode, falcon.mind === 'llm' ? (decision.recorded ? 'recorded-ai' : KEYLESS ? 'no-ai' : 'ai') : 'rules', tx, note);
  mark(key);
  const row = { slug, ts, market, side, bps, sentence: decision.sentence, reason: reason.toString('hex'), mode, tx, note };
  publish('decision', row);
  log(`${slug} ${side}${market === null ? '' : ` ${SYMBOLS[market]} ${bps}bps`}: ${decision.sentence}${note ? ` [${note}]` : ''}${tx ? ` ${tx}` : ''}`);
  return row;
}

/** One falcon at a time, the one that has waited longest beyond its own interval. */
export async function seasonTurn(): Promise<void> {
  const due = FALCONS.map((f) => ({ f, late: now() - lastAt(f.slug) - f.everySeconds }))
    .filter((d) => d.late >= 0)
    .sort((a, b) => b.late - a.late);
  for (const { f } of due) {
    const aiAskedAt = Math.max(...FALCONS.filter((x) => x.mind === 'llm').map((x) => lastAt(x.slug)));
    if (f.mind === 'llm' && now() - aiAskedAt < AI_APART_S) continue;
    await decide(f);
  }
}
