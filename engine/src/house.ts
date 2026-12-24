// Our own follower accounts, so a flight is visibly one order for several accounts. Marked as ours
// everywhere they are shown. Real glove accounts, funded with test fUSD, with ed25519 owner keys.
import { Address, Operation, scValToNative, xdr } from '@stellar/stellar-sdk';
import { ONE, type World } from './config.ts';
import { one, run } from './db.ts';
import { encode } from './chain/contracts.ts';
import { send } from './chain/rpc.ts';
import { externalSigner, invocation, sendForAccount } from './chain/account.ts';
import { ensureFunded, houseKeys, keypair } from './keys.ts';
import { mint } from './loops/maker.ts';
import { ours } from './flight.ts';
import { log, message, now } from './util.ts';

const glove = (world: World, falcon: number, careful: boolean) => ({
  flock: world.flock, gauge: world.gauge, falcon, markets: 7,
  per_trade: (careful ? 100n : 300n) * ONE, per_day: (careful ? 500n : 2000n) * ONE,
  max_exposure_bps: careful ? 4000 : 6000, max_slip_bps: 100, floor: 900n * ONE,
  until: BigInt(world.season?.end || now() + 30 * 86400), oversize: 0, // Shrink
});

/** Creates the missing house accounts, two for each falcon we fly. */
export async function ensureHouse(world: World): Promise<void> {
  const keys = houseKeys();
  const payer = keypair('sponsor');
  await ensureFunded(payer);
  await ensureFunded(keypair('deployer'));
  let index = 0;
  for (const { slug } of world.falcons) {
    for (const careful of [false, true]) {
      const owner = keys[index++];
      const falcon = ours(world, slug);
      if (!owner || !falcon) continue;
      const label = `house:${world.flock.slice(0, 8)}:${owner.publicKey()}`;
      const known = one<{ value: string }>('SELECT value FROM meta WHERE key = ?', label);
      if (known) {
        // The event index may have found it first: it is still ours and is shown as ours.
        run(`INSERT INTO followers (account, falcon, house) VALUES (?, ?, 1)
             ON CONFLICT(account) DO UPDATE SET house = 1`, known.value, falcon.id);
        continue;
      }
      try {
        const created = await send(payer, Operation.createCustomContract({
          address: new Address(payer.publicKey()),
          wasmHash: Buffer.from(world.accountWasm, 'hex'),
          constructorArgs: [xdr.ScVal.scvVec([externalSigner(owner)]), xdr.ScVal.scvMap([])],
        }));
        const account = scValToNative(created.retval!) as string;
        await mint(world.quote, account, 1000n * ONE);
        const args = await encode(account, 'hire', [glove(world, falcon.id, careful)]);
        await sendForAccount(payer, invocation(account, 'hire', args), account, owner);
        run('INSERT OR REPLACE INTO followers (account, falcon, house) VALUES (?, ?, 1)', account, falcon.id);
        run('INSERT OR REPLACE INTO meta VALUES (?, ?)', label, account);
        log(`house account ${account} flies ${slug}`);
      } catch (error) {
        log(`house account for ${slug}: ${message(error)}`);
        return;
      }
    }
  }
}
