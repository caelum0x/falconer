// The keeper: trips a loss stop when somebody has to call it, drops ended hires from the flight list, and
// marks every falcon so a bad stretch cannot hide between flights. A stop acts only when called.
import type { World } from '../config.ts';
import { all, meta, one, run } from '../db.ts';
import { invoke, read, stateName } from '../chain/contracts.ts';
import { ensureFunded, keypair } from '../keys.ts';
import { ours, syncBook } from '../flight.ts';
import { publish } from '../bus.ts';
import { log, message, now } from '../util.ts';

export async function keeperTurn(world: World): Promise<void> {
  const key = keypair('keeper');
  await ensureFunded(key);
  for (const { account } of all<{ account: string }>('SELECT account FROM followers')) {
    try {
      const status: any = await read(account, 'status');
      const glove = status.glove[0];
      if (!glove) continue; // had test money, has not hired yet
      if (glove.flock !== world.flock || stateName(status.state) === 'CalledBack' || Number(glove.until) < now()) {
        run('DELETE FROM followers WHERE account = ?', account);
        continue;
      }
      run('UPDATE followers SET falcon = ? WHERE account = ?', Number(glove.falcon), account);
      const active = stateName(status.state) === 'Active';
      if (active && BigInt(glove.floor) > 0n && status.value != null && BigInt(status.value) < BigInt(glove.floor)) {
        const sent = await invoke(key, account, 'trip', []);
        run('INSERT OR REPLACE INTO events VALUES (?, ?, ?, ?, ?, ?)', `trip:${sent.hash}`, now(), sent.hash, account, 'tripped',
          JSON.stringify({ value: String(status.value), floor: String(glove.floor) }));
        publish('trip', { account, tx: sent.hash });
        log(`keeper: stop of ${account} called ${sent.hash}`);
      }
    } catch (error) {
      log(`keeper ${account.slice(0, 6)}: ${message(error)}`);
    }
  }
  if (now() - Number(meta.get('marked') ?? 0) < 900) return;
  meta.set('marked', now());
  for (const f of world.falcons) {
    if (!ours(world, f.slug) || !one('SELECT 1 FROM decisions WHERE slug = ?', f.slug)) continue;
    try {
      await invoke(key, world.flock, 'mark', [f.id]);
      await syncBook(world, f.slug, f.id);
    } catch (error) {
      log(`keeper mark ${f.slug}: ${message(error)}`);
    }
  }
}
