// Signing for a follower's smart account with an ed25519 key (OpenZeppelin stellar-accounts 0.8):
// the signer signs sha256(xdr{account, context_rule_ids, signature_payload}).
import {
  Account, Address, Keypair, Operation, buildAuthorizationEntryPreimage, hash, rpc, xdr,
} from '@stellar/stellar-sdk';
import { ED25519_VERIFIER, PASSPHRASE } from '../config.ts';
import { build, inTurn, server, submit } from './rpc.ts';

const sym = (s: string) => xdr.ScVal.scvSymbol(s);
const entry = (key: string, val: xdr.ScVal) => new xdr.ScMapEntry({ key: sym(key), val });

export const externalSigner = (key: Keypair) =>
  xdr.ScVal.scvVec([sym('External'), new Address(ED25519_VERIFIER).toScVal(), xdr.ScVal.scvBytes(key.rawPublicKey())]);

function addressCredentials(c: any) {
  if (c.type === 'sorobanCredentialsAddress') return c.address;
  if (c.type === 'sorobanCredentialsAddressV2') return c.addressV2;
  return c.addressWithDelegates.addressCredentials;
}

/** Fills the account's signature into one recorded auth entry. Context rule 0 is the owner's rule. */
export function signEntry(auth: any, account: string, key: Keypair, expiresAt: number): any {
  const old = addressCredentials(auth.credentials);
  const creds = (signature: xdr.ScVal) => {
    const next = new xdr.SorobanAddressCredentials({
      address: old.address, nonce: old.nonce, signatureExpirationLedger: expiresAt, signature,
    });
    return auth.credentials.type === 'sorobanCredentialsAddressV2'
      ? xdr.SorobanCredentials.sorobanCredentialsAddressV2(next)
      : xdr.SorobanCredentials.sorobanCredentialsAddress(next);
  };
  const unsigned = new xdr.SorobanAuthorizationEntry({ credentials: creds(xdr.ScVal.scvVoid()), rootInvocation: auth.rootInvocation });
  const payload = hash(buildAuthorizationEntryPreimage(unsigned, expiresAt, PASSPHRASE).toXdr());
  const contexts = (node: any): number => 1 + node.subInvocations.reduce((n: number, child: any) => n + contexts(child), 0);
  const ruleIds = xdr.ScVal.scvVec(Array.from({ length: contexts(auth.rootInvocation) }, () => xdr.ScVal.scvU32(0)));
  const digest = hash(xdr.ScVal.scvMap([
    entry('account', new Address(account).toScVal()),
    entry('context_rule_ids', ruleIds),
    entry('signature_payload', xdr.ScVal.scvBytes(payload)),
  ]).toXdr());
  const signature = xdr.ScVal.scvMap([
    entry('context_rule_ids', ruleIds),
    entry('signers', xdr.ScVal.scvMap([new xdr.ScMapEntry({ key: externalSigner(key), val: xdr.ScVal.scvBytes(key.sign(digest)) })])),
  ]);
  return new xdr.SorobanAuthorizationEntry({ credentials: creds(signature), rootInvocation: auth.rootInvocation });
}

/** Simulates a call, signs what the account has to approve with `key`, and returns the signed transaction. */
export async function prepareForAccount(payer: Keypair, func: any, account: string, key: Keypair) {
  const load = async () => {
    const a = await server.getAccount(payer.publicKey());
    return new Account(a.accountId(), a.sequenceNumber());
  };
  const probe = build(await load(), Operation.invokeHostFunction({ func, auth: [] }), '1000000').build();
  const sim = await server.simulateTransaction(probe);
  if (rpc.Api.isSimulationError(sim)) throw new Error(sim.error);
  const expires = sim.latestLedger + 120;
  const auth = (sim.result?.auth ?? []).map((a: any) =>
    a.credentials.type === 'sorobanCredentialsSourceAccount' ? a : signEntry(a, account, key, expires));
  const tx = build(await load(), Operation.invokeHostFunction({ func, auth }), '1000000').build();
  const checked = await server.simulateTransaction(tx);
  if (rpc.Api.isSimulationError(checked)) throw new Error(checked.error);
  return rpc.assembleTransaction(tx, checked).build();
}

export function sendForAccount(payer: Keypair, func: any, account: string, key: Keypair) {
  return inTurn(payer.publicKey(), async () => {
    const tx = await prepareForAccount(payer, func, account, key);
    tx.sign(payer);
    return submit(tx);
  });
}

export const invocation = (contract: string, fn: string, args: xdr.ScVal[]) =>
  xdr.HostFunction.hostFunctionTypeInvokeContract(
    new xdr.InvokeContractArgs({ contractAddress: new Address(contract).toScAddress(), functionName: fn, args }));
