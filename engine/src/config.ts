// Paths, testnet constants and run flags. Numbers follow docs/INTERFACES.md.
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
export const STATE_DIR = process.env.FALCONER_DIR ?? join(ROOT, '.falconer');
mkdirSync(STATE_DIR, { recursive: true, mode: 0o700 });

export const RPC_URL = process.env.FALCONER_RPC ?? 'https://soroban-testnet.stellar.org';
export const PASSPHRASE = 'Test SDF Network ; September 2015';
export const FRIENDBOT = 'https://friendbot.stellar.org';
export const PORT = Number(process.env.PORT ?? 8787);

export const ORACLES = {
  reflector: 'CCYOZJCOPG34LLQQ7N24YXBM7LL62R7ONMZ3G6WZAAYPB5OYKOMJRN63',
  redstone: 'CBIHT4HVRIT5OMVLSXZ44J2ZAXYBDDGOSCN3LTN2DOC6SWHDS5IP6BK3',
  chainlink: 'CBUF6IADAWPWIDWRTHJNINKXHG2UTIQ6TU2F2HRAXWAI7OT3KJPKK6O4',
  chainlinkBtc: '01a0b4d920000332000000000000000000000000000000000000000000000000',
} as const;
export const ED25519_VERIFIER = 'CAAVTMCBXEIBPR64EAASKFXERVPYFZA2JYP5A3BG6PESWEFUJX5IHKN4';

export const SYMBOLS = ['XLM', 'BTC', 'ETH'] as const;
export type Sym = (typeof SYMBOLS)[number];
export const ONE = 10_000_000n;
export const PRICE = 100_000_000_000_000n;
export const BOOK_START = 10_000n * ONE;

const args = process.argv.slice(2);
export const COMMAND = args.find((a) => !a.startsWith('--')) ?? 'run';

/** The Groq key, from the environment or from a file named in FALCONER_ENV_FILE. Never printed. */
function readGroqKey(): string | null {
  if (args.includes('--keyless')) return null;
  if (process.env.GROQ_API_KEY) return process.env.GROQ_API_KEY.trim();
  const file = process.env.FALCONER_ENV_FILE;
  if (!file || !existsSync(file)) return null;
  const line = readFileSync(file, 'utf8').split('\n').find((l) => /^\s*(export\s+)?GROQ_API_KEY\s*=/.test(l));
  const value = line?.slice(line.indexOf('=') + 1).trim().replace(/^["']|["']$/g, '');
  return value || null;
}

export const GROQ_KEY = readGroqKey();
export const KEYLESS = GROQ_KEY === null;
export const WATCH = args.includes('--watch');
export const AI_MODEL = 'openai/gpt-oss-120b';
// The model service limits each model on its own: when the first one is out, the smaller one answers.
export const AI_FALLBACK_MODEL = 'openai/gpt-oss-20b';
// The season asks 144 times a day and visitors up to 30: the cap leaves room for both.
export const AI_DAILY_CAP = Math.min(Number(process.env.FALCONER_AI_CAP ?? 200), 300);
export const RULE_EVERY_S = Number(process.env.FALCONER_RULE_EVERY_S ?? 300);
export const AI_EVERY_S = Number(process.env.FALCONER_AI_EVERY_S ?? 1200);
/** Two AI falcons asking in the same minute share one limit of the model service: they take turns. */
export const AI_APART_S = Math.min(240, Math.floor(AI_EVERY_S / 2));

export type World = {
  network: string;
  gauge: string;
  flock: string;
  accountWasm: string;
  quote: string;
  markets: { id: number; symbol: string; base: string; pair: string }[];
  falcons: { id: number; slug: string; trader: string }[];
  season?: { start: number; end: number };
  txs?: Record<string, string>;
};

/** The deployed contracts, if any. Read again each time: the world can appear while the engine runs. */
export function loadWorld(): World | null {
  const own = join(STATE_DIR, 'world.json');
  const published = join(ROOT, 'deployments', 'testnet.json');
  for (const path of WATCH ? [published] : [own, published]) {
    if (!existsSync(path)) continue;
    try {
      const world = JSON.parse(readFileSync(path, 'utf8')) as World;
      if (world.gauge && world.flock) return world;
    } catch (error) {
      console.error(`world file ${path} is not readable: ${(error as Error).message}`);
    }
  }
  return null;
}
