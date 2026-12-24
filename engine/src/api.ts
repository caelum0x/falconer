import { existsSync, readFileSync, statSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';
import { serve } from '@hono/node-server';
import { Hono } from 'hono';
import { streamSSE } from 'hono/streaming';
import { loadWorld, ONE, PORT, ROOT, SYMBOLS, WATCH } from './config.ts';
import { chartBars, FRAMES, type Frame } from './market/chart.ts';
import { one, run } from './db.ts';
import { bus, type Kind } from './bus.ts';
import { FALCONS } from './falcons/index.ts';
import { decide } from './season.ts';
import { cheat, type CheatKind } from './cheat.ts';
import { relay } from './relay.ts';
import { ensureFunded, keypair } from './keys.ts';
import { mint } from './loops/maker.ts';
import { falconDetail, falconList, flightView, gloveView, marketsView, ordersView, replayView, worldView } from './views.ts';
import { json, log, message } from './util.ts';

const app = new Hono();
const reply = (data: unknown, status = 200, error: string | null = null) =>
  new Response(json({ ok: error === null, data, error }), { status, headers: { 'content-type': 'application/json' } });
const fail = (error: string, status = 400) => reply(null, status, error);
const ORIGINS = (process.env.FALCONER_ORIGINS ?? '').split(',').map((s) => s.trim()).filter(Boolean);
// Every drill and faucet costs fees and moves our own pool: a ceiling for a copy that others can reach.
let costly: number[] = [];
const spend = () => {
  costly = costly.filter((t) => t > Date.now() - 60_000);
  if (costly.length >= 20) throw new Error('too many requests, try again in a minute');
  costly.push(Date.now());
};
const account = (value: string) => {
  if (!/^C[A-Z2-7]{55}$/.test(value)) throw new Error('that is not a contract account address');
  return value;
};
const signing = () => {
  if (WATCH) throw new Error('watch mode does not sign anything');
  const world = loadWorld();
  if (!world) throw new Error('the contracts are not deployed yet');
  return world;
};

app.onError((error) => fail(message(error)));
app.use('*', async (c, next) => {
  // Only our own pages may make the engine sign something: this machine's, or the addresses in FALCONER_ORIGINS.
  const origin = c.req.header('origin');
  const ownPage = !origin || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin) || ORIGINS.includes(origin);
  if (c.req.method !== 'GET' && !ownPage) return fail('foreign origin', 403);
  await next();
});

app.get('/api/world', () => reply(worldView()));
app.get('/api/markets', async () => reply(await marketsView()));
app.get('/api/falcons', () => reply(falconList()));
app.get('/api/falcons/:id', (c) => {
  const detail = falconDetail(c.req.param('id'));
  return detail ? reply(detail) : fail('no such falcon', 404);
});

const asked = new Map<string, number>();
const ASKED_AI_A_DAY = 30;
let askedAi = { day: '', count: 0 };
app.post('/api/falcons/:id/decide', async (c) => {
  const falcon = FALCONS.find((f, i) => f.slug === c.req.param('id') || String(i) === c.req.param('id'));
  if (!falcon) return fail('no such falcon', 404);
  if (Date.now() - (asked.get(falcon.slug) ?? 0) < 60_000) return fail('one decision a minute', 429);
  // The AI falcons have a daily number of model calls: visitors may use a small part of it, the season needs the rest.
  if (falcon.mind === 'llm') {
    const day = new Date().toISOString().slice(0, 10);
    askedAi = askedAi.day === day ? askedAi : { day, count: 0 };
    if (askedAi.count >= ASKED_AI_A_DAY) return fail('this falcon has answered enough visitors today; it still decides on its own every 20 minutes', 429);
    askedAi = { day, count: askedAi.count + 1 };
  }
  asked.set(falcon.slug, Date.now());
  return reply(await decide(falcon));
});

app.get('/api/glove/:account', async (c) => reply(await gloveView(account(c.req.param('account')))));
app.post('/api/glove/:account/faucet', async (c) => {
  const world = signing();
  const who = account(c.req.param('account'));
  if (one('SELECT 1 FROM followers WHERE account = ? AND faucet = 1', who)) return fail('this account had its test money', 429);
  await ensureFunded(keypair('deployer'));
  spend();
  run('INSERT OR IGNORE INTO followers (account, falcon) VALUES (?, -1)', who);
  const sent = await mint(world.quote, who, 1000n * ONE);
  run('UPDATE followers SET faucet = 1 WHERE account = ?', who);
  return reply({ tx: sent.hash, amount: 1000n * ONE });
});
app.post('/api/glove/:account/cheat', async (c) => {
  const world = signing();
  const { kind } = (await c.req.json()) as { kind: CheatKind };
  if (!['oversize', 'market', 'price', 'withdraw'].includes(kind)) return fail('unknown kind');
  spend();
  return reply(await cheat(world, account(c.req.param('account')), kind));
});

app.get('/api/flights/:tx', (c) => {
  const flight = flightView(c.req.param('tx'));
  return flight ? reply(flight) : fail('nothing known about that transaction', 404);
});
app.get('/api/candles', async (c) => {
  const market = SYMBOLS.find((s) => s === c.req.query('market'));
  const frame = c.req.query('frame') ?? '5m';
  if (!market || !(frame in FRAMES)) return fail('market is XLM, BTC or ETH; frame is 5m, 1h, 4h or 1d');
  return reply(await chartBars(market, frame as Frame));
});
app.get('/api/orders', () => reply(ordersView()));
app.get('/api/replay', (c) => reply(replayView(c.req.query('day') ?? new Date().toISOString().slice(0, 10))));

app.get('/api/events', (c) => streamSSE(c, async (stream) => {
  const onEvent = (kind: Kind, data: unknown) => void stream.writeSSE({ event: kind, data: json(data) });
  bus.on('event', onEvent);
  stream.onAbort(() => void bus.off('event', onEvent));
  while (!stream.aborted) {
    await stream.writeSSE({ event: 'ping', data: '' });
    await stream.sleep(20_000);
  }
}));

app.post('/relay', async (c) => {
  if (WATCH) return Response.json({ success: false, error: 'watch mode does not sign anything' });
  try {
    return Response.json(await relay(await c.req.json()));
  } catch (error) {
    return Response.json({ success: false, error: message(error) }, { status: 400 });
  }
});

const DIST = join(ROOT, 'app', 'dist');
const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.wasm': 'application/wasm',
};
app.get('*', (c) => {
  if (c.req.path.startsWith('/api/')) return fail('no such address', 404);
  const wanted = join(DIST, normalize(c.req.path));
  const path = wanted.startsWith(DIST) && existsSync(wanted) && statSync(wanted).isFile() ? wanted : join(DIST, 'index.html');
  if (!existsSync(path)) return c.text('Falconer engine is running. The app is not built yet; the API is under /api/.');
  return new Response(readFileSync(path), { headers: { 'content-type': TYPES[extname(path)] ?? 'application/octet-stream' } });
});

/** Listens on PORT, or on the next free port when something else holds it. */
export function startApi(port = PORT, tries = 10): void {
  const server = serve({ fetch: app.fetch, port, hostname: process.env.FALCONER_HOST ?? '127.0.0.1' },
    (at) => log(`API and app on http://localhost:${at.port}`));
  server.on('error', (error: NodeJS.ErrnoException) => {
    if (error.code !== 'EADDRINUSE' || tries === 0) throw error;
    log(`port ${port} is taken`);
    startApi(port + 1, tries - 1);
  });
}
