/** Two kinds of owner: a passkey (Smart Account Kit) or a demo ed25519 key kept in this browser. */
import {Address, Keypair, Operation, authorizeEntry, hash, xdr} from '@stellar/stellar-sdk';
import {Ed25519Signer, IndexedDBStorage, SmartAccountKit, signAuthEntryWithSigners} from 'smart-account-kit';
import type {Deployed as World} from '../api/types';
import {ED25519_VERIFIER, PASSPHRASE, RPC_URL, WEBAUTHN_VERIFIER} from '../lib/chain';
import {type Account, getAccount, setAccount} from './account';
import {type SignEntry, submit} from './submit';

let kit: {hash: string; value: SmartAccountKit} | null = null;
function passkeyKit(world: World) {
  if (kit?.hash !== world.accountWasm) {
    kit = {
      hash: world.accountWasm,
      value: new SmartAccountKit({
        rpcUrl: RPC_URL,
        networkPassphrase: PASSPHRASE,
        accountWasmHash: world.accountWasm,
        authDigestSchemes: {[world.accountWasm]: 'preimage-v1'},
        webauthnVerifierAddress: WEBAUTHN_VERIFIER,
        ed25519VerifierAddress: ED25519_VERIFIER,
        relayerUrl: `${window.location.origin}/relay`,
        rpId: window.location.hostname,
        rpName: 'Falconer',
        storage: new IndexedDBStorage(),
        indexerUrl: false,
      }),
    };
  }
  return kit.value;
}

export async function createPasskeyAccount(world: World): Promise<Account> {
  const made = await passkeyKit(world).createWallet('Falconer', 'Falconer owner', {autoSubmit: true});
  const result = (made as {submitResult?: {success: boolean; error?: {message: string}}}).submitResult;
  if (result && !result.success) throw new Error(result.error?.message ?? 'The account could not be deployed.');
  const account: Account = {address: made.contractId, kind: 'passkey', credentialId: made.credentialId};
  setAccount(account);
  return account;
}

/** Deploys an account whose only owner is a fresh ed25519 key, the way Smart Account Kit deploys passkey accounts. */
export async function createDemoAccount(world: World): Promise<Account> {
  const owner = Keypair.random();
  // The kit's shared, sign-only deployer: it salts the address and holds no rights over the account.
  const deployer = Keypair.fromRawEd25519Seed(hash(new TextEncoder().encode('openzeppelin-smart-account-kit')));
  const signer = xdr.ScVal.scvVec([
    xdr.ScVal.scvSymbol('External'),
    new Address(ED25519_VERIFIER).toScVal(),
    xdr.ScVal.scvBytes(owner.rawPublicKey()),
  ]);
  const op = Operation.createCustomContract({
    address: new Address(deployer.publicKey()),
    wasmHash: Uint8Array.from(world.accountWasm.match(/../g)!.map(h => parseInt(h, 16))),
    salt: hash(owner.rawPublicKey()),
    constructorArgs: [xdr.ScVal.scvVec([signer]), xdr.ScVal.scvMap([])],
  });
  const done = await submit(op, (entry, validUntil) => authorizeEntry(entry, deployer, validUntil, PASSPHRASE));
  const account: Account = {address: String(done.result), kind: 'demo', secret: owner.secret()};
  setAccount(account);
  return account;
}

/** The signer for calls the account itself must authorise. Context rule 0 is the owner's default rule. */
export function ownerSigner(world: World): SignEntry {
  const account = getAccount();
  if (!account) throw new Error('No account in this browser.');
  if (account.kind === 'demo') {
    const signer = new Ed25519Signer(Keypair.fromSecret(account.secret!), ED25519_VERIFIER);
    return (entry, validUntil) =>
      signAuthEntryWithSigners(entry, [signer], {
        networkPassphrase: PASSPHRASE,
        authDigestScheme: 'preimage-v1',
        contextRuleIds: [0],
        expiration: validUntil,
      });
  }
  const passkeys = passkeyKit(world);
  return async (entry, validUntil) => {
    if (passkeys.contractId !== account.address) {
      await passkeys.connectWallet({contractId: account.address, credentialId: account.credentialId});
    }
    return passkeys.signAuthEntry(entry, {contextRuleIds: [0], expiration: validUntil, credentialId: account.credentialId});
  };
}
