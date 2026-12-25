// What the HTTP API answers, built from the database (and, for accounts, from the chain).
import { KEYLESS, loadWorld, SYMBOLS, WATCH, BOOK_START, PRICE, type World } from './config.ts';
import { all, meta, one } from './db.ts';
import { FALCONS } from './falcons/index.ts';
import { aiCallsToday, NO_ANSWER } from './falcons/llm.ts';
import { getBook, returnBps, valueOf } from './book.ts';
import { bookKey, ours } from './flight.ts';
import { lastBacktest } from './backtest.ts';
import { quoteOf } from './market/oracles.ts';
import { read, stateName } from './chain/contracts.ts';
import { now } from './util.ts';
import { reserves } from './loops/maker.ts';

const flyingWorld = (slug: string): World | null => {
  const world = loadWorld();
  if (!world) return null;
  if (WATCH) return world;
  return ours(world, slug) ? world : null;
};

export function worldView() {
  const world = loadWorld();
  return {
    ...(world ?? { network: 'testnet', falcons: [], markets: [] }),
    mode: world ? (WATCH ? 'watch' : 'flying') : 'paper',
    keyless: KEYLESS,
    aiCallsToday: aiCallsToday(),
    // orders older than this are of our published season (another flock), and the app says so beside each
    importedUntil: meta.get('importedUntil'),
    notice: world
      ? 'Test network, test money. The pools and their market maker are ours.'
      : 'Test network. The contracts are not deployed yet: decisions are hashed on chain, and the record is a paper calculation, not fills.',
  };
}

export async function marketsView() {
  const world = loadWorld();
  return Promise.all(SYMBOLS.map(async (symbol, id) => {
    const q = quoteOf(id);
    let spot: bigint | null = null;
    if (world) {
      const r = await reserves(world, id).catch(() => null);
      if (r && r.base > 0n) spot = (r.quote * PRICE) / r.base;
    }
    return { id, symbol, price: q?.price ?? null, ts: q?.ts ?? null, spot, readings: q?.readings ?? [] };
  }));
}

export function falconList() {
  return FALCONS.map((f) => {
    const world = flyingWorld(f.slug);
    const id = world?.falcons.find((x) => x.slug === f.slug)?.id ?? FALCONS.indexOf(f);
    const key = bookKey(world, f.slug);
    const book = getBook(key);
    const value = valueOf(book);
    const chain = JSON.parse(meta.get(`chain:${key}`) ?? 'null');
    const count = one<{ orders: number; refused: number; total: number }>(
      `SELECT count(tx) AS orders, sum(note LIKE 'refused by risk%') AS refused, count(*) AS total FROM decisions WHERE slug = ?`, f.slug)!;
    // the last thing it really said: a call that got no answer is in its record, not on the front page
    const said = one<{ ts: number; sentence: string; side: string; tx: string | null; note: string | null }>(
      'SELECT ts, sentence, side, tx, note FROM decisions WHERE slug = ? AND sentence != ? ORDER BY ts DESC, id DESC LIMIT 1', f.slug, NO_ANSWER);
    const followers = world ? all<{ house: number }>('SELECT house FROM followers WHERE falcon = ?', id) : [];
    return {
      id, slug: f.slug, name: f.name, style: f.style, mind: f.mind, record: world ? 'flights' : 'paper',
      nav: value, returnBps: value === null ? null : returnBps(value), maxDrawdownBps: book.maxDrawdownBps,
      // the chain's own count; a copy that only reads the published season counts the flights it indexed
      flights: chain?.flights ?? (world ? one<{ n: number }>(
        `SELECT count(*) AS n FROM events WHERE name = 'flew' AND contract = ? AND CAST(json_extract(data, '$.id') AS INTEGER) = ?`, world.flock, id)!.n : 0), refused: chain?.refused ?? 0, orders: count.orders, decisions: count.total,
      followers: followers.length, houseFollowers: followers.filter((x) => x.house).length, born: book.born, start: BOOK_START,
      spark: curve(key),
      lastSentence: said?.sentence ?? null,
      lastAt: said?.ts ?? null,
      // an order it wanted that never reached the chain
      lastNotPlaced: said && said.side !== 'hold' && !said.tx ? (said.note ?? '') : null,
    };
  });
}

const eventRows = (where: string, ...params: any[]) =>
  all(`SELECT ts, tx, contract, name, data FROM events WHERE ${where} ORDER BY ts DESC LIMIT 200`, ...params)
    .map((e) => ({ ...e, data: JSON.parse(e.data) }));

export function falconDetail(which: string) {
  const falcon = falconList().find((f) => f.slug === which || String(f.id) === which);
  if (!falcon) return null;
  const decisions = all('SELECT * FROM decisions WHERE slug = ? ORDER BY ts DESC, id DESC LIMIT 200', falcon.slug);
  const key = bookKey(flyingWorld(falcon.slug), falcon.slug);
  const book = getBook(key);
  return {
    ...falcon,
    decisions,
    // only flights of the flock shown: an imported season belongs to another flock with the same falcon numbers
    flights: eventRows(`name = 'flew' AND CAST(json_extract(data, '$.id') AS INTEGER) = ? AND contract = ?`,
      falcon.id, loadWorld()?.flock ?? ''),
    book: { cash: book.cash, base: book.base, peak: book.peak },
    // the last day's prices, one in five minutes
    ticks: all('SELECT ts, market, price FROM ticks WHERE ts >= ? AND price IS NOT NULL GROUP BY ts / 300, market ORDER BY ts',
      now() - 86_400),
    navs: all('SELECT ts, nav FROM navs WHERE slug = ? ORDER BY ts', key),
    backtest: lastBacktest()[falcon.slug] ?? null,
    backtestAt: meta.get('backtestAt'),
  };
}

/** Every order of the flock shown, for the markers on the price chart. */
export function ordersView() {
  return all<{ ts: number; tx: string; data: string }>(
    `SELECT ts, tx, data FROM events WHERE name = 'flew' AND contract = ? ORDER BY ts DESC LIMIT 2000`, loadWorld()?.flock ?? '')
    .map((e) => {
      const d = JSON.parse(e.data);
      return { ts: e.ts, tx: e.tx, falcon: Number(d.id), market: Number(d.market), side: Number(d.side) === 1 ? 'sell' : 'buy' };
    })
    .reverse();
}

/** The whole record of a book in at most `points` values, first and last always kept. */
function curve(key: string, points = 120): string[] {
  const navs = all<{ nav: string }>('SELECT nav FROM navs WHERE slug = ? ORDER BY ts', key).map((r) => r.nav);
  if (navs.length <= points) return navs;
  return Array.from({ length: points }, (_, i) => navs[Math.round((i * (navs.length - 1)) / (points - 1))]);
}

export async function gloveView(account: string) {
  const status: any = await read(account, 'status');
  const world = loadWorld();
  const glove = status.glove[0] ?? null; // a list on chain: empty before the first hire
  if (glove && world && glove.flock === world.flock) {
    const { run } = await import('./db.ts');
    run('INSERT OR IGNORE INTO followers (account, falcon) VALUES (?, ?)', account, Number(glove.falcon));
  }
  return {
    ...status,
    state: stateName(status.state),
    glove,
    history: eventRows(`contract = ? OR json_extract(data, '$.perch') = ?`, account, account),
  };
}

export function flightView(tx: string) {
  const decision = one('SELECT * FROM decisions WHERE tx = ?', tx) ?? null;
  const events = eventRows('tx = ?', tx);
  if (!decision && !events.length) return null;
  const readings = decision
    ? one<{ sources: string }>('SELECT sources FROM ticks WHERE market = ? AND ts <= ? ORDER BY ts DESC LIMIT 1', decision.market, decision.ts)
    : null;
  return {
    tx, decision, sentence: decision?.sentence ?? null, reason: decision?.reason ?? null,
    readings: readings ? JSON.parse(readings.sources) : [],
    shares: events.filter((e) => e.name === 'share'), refusals: events.filter((e) => e.name === 'refused'), events,
  };
}

export function replayView(day: string) {
  const from = Math.floor(Date.parse(`${day}T00:00:00Z`) / 1000);
  if (!Number.isFinite(from)) throw new Error('day must be YYYY-MM-DD');
  const to = from + 86400;
  return {
    day,
    ticks: all('SELECT ts, market, price FROM ticks WHERE ts >= ? AND ts < ? GROUP BY ts / 300, market ORDER BY ts', from, to),
    decisions: all('SELECT * FROM decisions WHERE ts >= ? AND ts < ? ORDER BY ts', from, to),
    flights: eventRows(`name = 'flew' AND ts >= ? AND ts < ? AND contract = ?`, from, to, loadWorld()?.flock ?? ''),
  };
}

