// Fee sponsor for passkey accounts (the request shape of Smart Account Kit's relayer). The sponsor pays and is
// the transaction source, so it must never lend its own authority: only three kinds of call are accepted.
import { Address, Operation, rpc, xdr } from '@stellar/stellar-sdk';
import { loadWorld, type World } from './config.ts';
import { build, inTurn, server, submit } from './chain/rpc.ts';
import { ensureFunded, keypair } from './keys.ts';

const MAX_RESOURCE_FEE = 50_000_000n; // 5 test XLM
let recent: number[] = [];

async function wasmOf(contract: string): Promise<string | null> {
  try {
    const instance: any = await server.getContractInstance(contract);
    return Buffer.from(instance.executable.wasmHash?.value ?? []).toString('hex') || null;
  } catch {
    return null;
  }
}

async function allowed(world: World, func: any): Promise<boolean> {
  if (func.type === 'hostFunctionTypeCreateContractV2' || func.type === 'hostFunctionTypeCreateContract') {
    const create = func.createContractV2 ?? func.createContract;
    const hash = create.executable.wasmHash?.value;
    return hash !== undefined && Buffer.from(hash).toString('hex') === world.accountWasm;
  }
  if (func.type !== 'hostFunctionTypeInvokeContract') return false;
  const target = Address.fromScAddress(func.invokeContract.contractAddress).toString();
  if (target === world.flock) return func.invokeContract.functionName.toString() === 'practice';
  return (await wasmOf(target)) === world.accountWasm;
}

export async function relay(body: { func?: string; auth?: string[] }): Promise<{ success: boolean; hash?: string; status?: string; error?: string }> {
  const world = loadWorld();
  if (!world) return { success: false, error: 'no contracts are deployed yet' };
  recent = recent.filter((t) => t > Date.now() - 60_000);
  if (recent.length >= 30) return { success: false, error: 'too many requests, try again in a minute' };
  recent.push(Date.now());
  if (typeof body.func !== 'string' || !Array.isArray(body.auth) || body.auth.length > 8) return { success: false, error: 'func and auth are required' };
  const func = xdr.HostFunction.fromXdr(body.func, 'base64');
  const auth = body.auth.map((a) => xdr.SorobanAuthorizationEntry.fromXdr(a, 'base64'));
  const sponsor = keypair('sponsor');
  const lends = auth.some((a: any) => {
    if (a.credentials.type === 'sorobanCredentialsSourceAccount') return true;
    const c = a.credentials.address ?? a.credentials.addressV2 ?? a.credentials.addressWithDelegates?.addressCredentials;
    return Address.fromScAddress(c.address).toString() === sponsor.publicKey();
  });
  if (lends || !(await allowed(world, func))) return { success: false, error: 'the sponsor does not pay for this kind of call' };
  await ensureFunded(sponsor);
  return inTurn(sponsor.publicKey(), async () => {
    const source = await server.getAccount(sponsor.publicKey());
    const tx = build(source, Operation.invokeHostFunction({ func, auth }), '1000000').build();
    const sim = await server.simulateTransaction(tx);
    if (rpc.Api.isSimulationError(sim)) return { success: false, error: sim.error };
    if (BigInt(sim.minResourceFee) > MAX_RESOURCE_FEE) return { success: false, error: 'this call is too expensive to sponsor' };
    const ready = rpc.assembleTransaction(tx, sim).build();
    ready.sign(sponsor);
    const sent = await submit(ready);
    return { success: true, hash: sent.hash, status: 'SUCCESS' };
  });
}
