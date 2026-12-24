import {useSyncExternalStore} from 'react';

/** Which smart account this browser holds. A demo key's secret lives here: it can only ever move test money. */
export interface Account {
  address: string;
  kind: 'passkey' | 'demo';
  credentialId?: string;
  secret?: string;
}

const KEY = 'falconer.account';
const listeners = new Set<() => void>();
let cache: {raw: string | null; value: Account | null} = {raw: null, value: null};

export function getAccount(): Account | null {
  const raw = localStorage.getItem(KEY);
  if (raw !== cache.raw) {
    let value: Account | null = null;
    try {
      value = raw ? (JSON.parse(raw) as Account) : null;
    } catch {
      value = null;
    }
    cache = {raw, value};
  }
  return cache.value;
}

export function setAccount(account: Account | null) {
  if (account) localStorage.setItem(KEY, JSON.stringify(account));
  else localStorage.removeItem(KEY);
  for (const fn of listeners) fn();
}

export const useAccount = () =>
  useSyncExternalStore(fn => {
    listeners.add(fn);
    window.addEventListener('storage', fn);
    return () => {
      listeners.delete(fn);
      window.removeEventListener('storage', fn);
    };
  }, getAccount);
