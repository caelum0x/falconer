import {ArrowUpRight, PlugZap} from 'lucide-react';
import type {ButtonHTMLAttributes, ReactNode} from 'react';
import {isOffline} from '../api/client';
import {txUrl} from '../lib/chain';
import {short} from '../lib/format';

export function Stat({label, value, note}: {label: string; value: ReactNode; note?: ReactNode}) {
  return (
    <div className="stat">
      <span className="label">{label}</span>
      <b className="num">{value}</b>
      {note ? <span className="faint">{note}</span> : null}
    </div>
  );
}

export function TxLink({hash, label}: {hash: string; label?: string}) {
  return (
    <a className="proof mono" href={txUrl(hash)} target="_blank" rel="noreferrer" title="Open on stellar.expert">
      {label ?? short(hash)}
      <ArrowUpRight size={13} aria-hidden />
    </a>
  );
}

export function Action({
  busy,
  kind,
  small,
  block,
  children,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & {busy?: boolean; kind?: 'primary'; small?: boolean; block?: boolean}) {
  const cls = ['btn', kind, small && 'small', block && 'block'].filter(Boolean).join(' ');
  return (
    <button type="button" {...rest} className={cls} disabled={rest.disabled || busy} aria-busy={busy || undefined}>
      {busy ? <span className="spin" aria-hidden /> : null}
      {children}
    </button>
  );
}

export function Skeleton({height = 120}: {height?: number}) {
  return <div className="sk" style={{height}} aria-hidden />;
}

/** Says plainly why there is nothing to show. Never fills the hole with made-up figures. */
export function Problem({error, what}: {error: Error; what: string}) {
  const offline = isOffline(error);
  return (
    <div className="empty" role="status">
      <PlugZap size={22} aria-hidden />
      <strong>{offline ? 'The engine is not running' : `${what} could not be loaded`}</strong>
      {offline ? (
        <span>
          {what} comes from the engine. Start it in the project folder with <code className="cmd">./start.sh</code>. Oracle prices on this
          page come straight from testnet and work without it.
        </span>
      ) : (
        <span>{error.message}</span>
      )}
    </div>
  );
}
