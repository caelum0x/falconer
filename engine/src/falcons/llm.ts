// The two AI falcons. With a key: Groq, a strict JSON answer, cached, counted, recorded to a file.
// Without a key: the recorded answer whose market looked most like now, always marked as recorded.
import { createHash } from 'node:crypto';
import { appendFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { AI_DAILY_CAP, AI_FALLBACK_MODEL, AI_MODEL, GROQ_KEY, ROOT, SYMBOLS } from '../config.ts';
import { meta, one, run } from '../db.ts';
import { change, mean, pct, deviation } from '../market/indicators.ts';
import { log, message, sleep } from '../util.ts';
import type { Decision, Snapshot } from './types.ts';

const DIR = join(ROOT, 'engine', 'recordings');
const FILE = join(DIR, 'ai-answers.jsonl');
type Recording = { slug: string; ts: string; model: string; features: number[]; answer: unknown };

const features = (s: Snapshot): number[] =>
  s.markets.flatMap((m, i) => {
    const c = m.bars.map((b) => b.c);
    return c.length < 300 ? [0, 0, 0] : [change(c, 12), change(c, 288), s.holding.shares[i]];
  });

function table(s: Snapshot): string {
  return s.markets.map((m) => {
    const c = m.bars.map((b) => b.c);
    if (c.length < 300) return `${m.symbol}: no data`;
    const window = c.slice(-48);
    const vol = m.bars.slice(-12).reduce((a, b) => a + b.v, 0) / (mean(m.bars.slice(-288).map((b) => b.v)) * 12);
    return `${m.symbol}: last ${c[c.length - 1]}; 15m ${pct(change(c, 3))}, 1h ${pct(change(c, 12))}, 4h ${pct(change(c, 48))}, ` +
      `24h ${pct(change(c, 288))}; z-score vs 4h average ${((c[c.length - 1] - mean(window)) / (deviation(window) || 1)).toFixed(2)}; ` +
      `last hour volume ${vol.toFixed(1)}x normal; you hold ${(s.holding.shares[SYMBOLS.indexOf(m.symbol)] * 100).toFixed(0)}% of your book in it`;
  }).join('\n');
}

function prompt(persona: string, s: Snapshot): string {
  return `${persona}
You trade XLM, BTC and ETH against a dollar token with test money. No leverage, no shorting. Every trade loses about 0.3% to fees and slippage.
Your book: ${(s.holding.cashShare * 100).toFixed(0)}% cash, return so far ${s.holding.returnPct.toFixed(2)}%, worst fall ${s.holding.drawdownPct.toFixed(2)}%.
${table(s)}
Answer with one JSON object and nothing else:
{"action":"buy"|"sell"|"hold","market":"XLM"|"BTC"|"ETH","percent":1-20,"sentence":"one plain sentence in first person, at most 130 characters, saying what you do and why, using only numbers shown above"}
percent is the share of your cash (buy) or of your holding of that coin (sell). Holding is a good answer when nothing is clear.`;
}

/** Anything that does not parse or does not fit is a hold. */
export function validate(raw: unknown): Decision {
  const a = raw as { action?: string; market?: string; percent?: number; sentence?: string };
  const sentence = typeof a?.sentence === 'string' ? a.sentence.replace(/\s+/g, ' ').trim().slice(0, 140) : '';
  if (!sentence) return { hold: true, sentence: 'The model gave no usable answer, so I hold.' };
  if (a.action !== 'buy' && a.action !== 'sell') return { hold: true, sentence };
  const market = SYMBOLS.indexOf(a.market as never);
  const percent = Number(a.percent);
  if (market < 0 || !(percent > 0)) return { hold: true, sentence: 'The model gave no usable order, so I hold.' };
  return { market, side: a.action, bps: Math.round(Math.min(percent, 20) * 100), sentence };
}

export const aiCallsToday = () => Number(meta.get(`ai:${new Date().toISOString().slice(0, 10)}`) ?? 0);

class Refused extends Error {
  retryAfterS: number;
  constructor(status: number, retryAfterS: number) {
    super(`the model service answered ${status}`);
    this.retryAfterS = retryAfterS;
  }
}

async function complete(model: string, text: string): Promise<unknown> {
  const response = await fetch('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST',
    headers: { authorization: `Bearer ${GROQ_KEY}`, 'content-type': 'application/json' },
    body: JSON.stringify({
      model, messages: [{ role: 'user', content: text }], temperature: 0.4,
      reasoning_effort: 'low', max_completion_tokens: 900, response_format: { type: 'json_object' },
    }),
    signal: AbortSignal.timeout(45_000),
  });
  if (!response.ok) throw new Refused(response.status, Number(response.headers.get('retry-after') ?? 0));
  const body: any = await response.json();
  return JSON.parse(body.choices[0].message.content);
}

/** The first model that answers. A short wait the service asks for is waited out once. */
export async function answerOf(text: string, wait = sleep): Promise<{ answer: unknown; model: string }> {
  let failure: unknown;
  for (const model of [AI_MODEL, AI_FALLBACK_MODEL]) {
    try {
      return { answer: await complete(model, text), model };
    } catch (error) {
      failure = error;
      log(`${model}: ${message(error)}`);
    }
  }
  const seconds = failure instanceof Refused ? failure.retryAfterS : 0;
  if (!(seconds > 0 && seconds <= 20)) throw failure;
  await wait(seconds * 1000);
  return { answer: await complete(AI_FALLBACK_MODEL, text), model: AI_FALLBACK_MODEL };
}

async function ask(text: string): Promise<{ answer: unknown; model: string }> {
  const hash = createHash('sha256').update(text).digest('hex');
  const cached = one<{ answer: string }>('SELECT answer FROM llm_cache WHERE hash = ?', hash);
  if (cached) return { answer: JSON.parse(cached.answer), model: AI_MODEL };
  if (aiCallsToday() >= AI_DAILY_CAP) throw new Error(`daily limit of ${AI_DAILY_CAP} AI calls reached`);
  meta.set(`ai:${new Date().toISOString().slice(0, 10)}`, aiCallsToday() + 1);
  const got = await answerOf(text);
  run('INSERT OR REPLACE INTO llm_cache VALUES (?, ?)', hash, JSON.stringify(got.answer));
  return got;
}

export const recordings = (): Recording[] =>
  existsSync(FILE) ? readFileSync(FILE, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) : [];

function replay(slug: string, now: number[]): Decision {
  const far = (r: Recording) => r.features.reduce((sum, v, i) => sum + (v - now[i]) ** 2, 0);
  const [closest] = recordings().filter((r) => r.slug === slug).sort((a, b) => far(a) - far(b));
  if (!closest) return { hold: true, sentence: 'No AI key and nothing recorded yet, so I hold.', recorded: 'none' };
  return { ...validate(closest.answer), recorded: closest.ts };
}

export const NO_ANSWER = 'The model did not answer this time, so I hold.';

export async function aiDecision(slug: string, persona: string, s: Snapshot): Promise<Decision> {
  if (!GROQ_KEY) return replay(slug, features(s));
  try {
    const { answer, model } = await ask(prompt(persona, s));
    mkdirSync(DIR, { recursive: true });
    const record: Recording = { slug, ts: new Date().toISOString(), model, features: features(s), answer };
    appendFileSync(FILE, `${JSON.stringify(record)}\n`);
    return { ...validate(answer), ...(model === AI_MODEL ? {} : { by: model }) };
  } catch (error) {
    log(`${slug}: ${message(error)}`);
    return { hold: true, sentence: NO_ANSWER, failed: message(error).slice(0, 120) };
  }
}
