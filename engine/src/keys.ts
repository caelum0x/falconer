// Testnet keys made for this run, kept outside the repository (.falconer/keys.json, mode 600).
// scripts/world.ts and the engine share this file; whoever comes first creates what is missing.
import { chmodSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Keypair } from '@stellar/stellar-sdk';
import { FRIENDBOT, STATE_DIR } from './config.ts';
import { server } from './chain/rpc.ts';
import { log, sleep } from './util.ts';

export const SLUGS = ['peregrine', 'kestrel', 'merlin', 'owl', 'harrier'] as const;
export type Slug = (typeof SLUGS)[number];
type KeyFile = {
  deployer: string; maker: string; sponsor: string; keeper: string;
  traders: Record<string, string>; house: string[];
};

const FILE = join(STATE_DIR, 'keys.json');

function loadKeys(): KeyFile {
  const found: Partial<KeyFile> = existsSync(FILE) ? JSON.parse(readFileSync(FILE, 'utf8')) : {};
  const fresh = () => Keypair.random().secret();
  const keys: KeyFile = {
    ...found,
    deployer: found.deployer ?? fresh(),
    maker: found.maker ?? fresh(),
    sponsor: found.sponsor ?? fresh(),
    keeper: found.keeper ?? fresh(),
    traders: { ...Object.fromEntries(SLUGS.map((s) => [s, fresh()])), ...found.traders },
    house: Array.from({ length: 10 }, (_, i) => found.house?.[i] ?? fresh()),
  };
  writeFileSync(FILE, JSON.stringify(keys, null, 2), { mode: 0o600 });
  chmodSync(FILE, 0o600);
  return keys;
}

let cache: KeyFile | null = null;
const file = (): KeyFile => (cache ??= loadKeys());

export const keypair = (role: 'deployer' | 'maker' | 'sponsor' | 'keeper'): Keypair => Keypair.fromSecret(file()[role]);
export const trader = (slug: string): Keypair => Keypair.fromSecret(file().traders[slug]);
export const houseKeys = (): Keypair[] => file().house.map((s) => Keypair.fromSecret(s));

/** Fills the account from the testnet faucet when it does not exist yet. */
export async function ensureFunded(key: Keypair): Promise<void> {
  const address = key.publicKey();
  for (let attempt = 1; attempt <= 4; attempt++) {
    try {
      await server.getAccount(address);
      return;
    } catch {
      const response = await fetch(`${FRIENDBOT}?addr=${address}`, { signal: AbortSignal.timeout(30_000) }).catch(() => null);
      if (response?.ok) return;
      log(`friendbot did not fund ${address.slice(0, 6)} (try ${attempt})`);
      await sleep(3000 * attempt);
    }
  }
  throw new Error(`could not fund ${address}`);
}
