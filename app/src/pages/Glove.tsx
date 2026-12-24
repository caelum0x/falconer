import {Check, Home, Plane, ShieldX, Undo2} from 'lucide-react';
import {useState} from 'react';
import {useResource} from '../api/hooks';
import {num, sideOf} from '../api/events';
import {type EventRow, type FalconSummary, type Glove, type GloveStatus, isDeployed} from '../api/types';
import {useWorld} from '../api/world';
import {Action, Problem, Skeleton, Stat, TxLink} from '../components/bits';
import {CheatScene} from '../components/CheatScene';
import {Fence} from '../components/Fence';
import {contractUrl, MARKETS} from '../lib/chain';
import {explain, sentence} from '../lib/errors';
import {ago, amount, dateText, money, short, toUnits} from '../lib/format';
import {Link} from '../lib/router';
import {setAccount, useAccount} from '../wallet/account';

const STATES = ['Active', 'Stopped', 'CalledBack'] as const;
const stateName = (state: number | string) => (typeof state === 'number' ? STATES[state] : state);

const coins = (mask: number) => MARKETS.filter((_, i) => mask & (1 << i)).join(', ');

function limits(glove: Glove, falconName: string): [string, string][] {
  return [
    ['Falcon', falconName],
    ['May trade', coins(glove.markets)],
    ['Per trade', `${amount(glove.per_trade)} fUSD`],
    ['Per day', `${amount(glove.per_day)} fUSD, buys and sells`],
    ['Worst price', `${(glove.max_slip_bps / 100).toFixed(1)}% from the oracles`],
    ['In coins', `at most ${glove.max_exposure_bps / 100}% of the account`],
    ['Stop', toUnits(glove.floor) ? `below ${amount(glove.floor)} fUSD, when somebody trades or calls it` : 'none'],
    ['Ends', dateText(Number(glove.until))],
    ['Too big an order', Number(glove.oversize) === 1 ? 'is refused' : 'is cut to your limit'],
  ];
}

const isRefusal = (e: EventRow) => e.name === 'refused' || e.name === 'tripped' || (e.name === 'drilled' && num(e.data.code) > 0);

function eventLine(e: EventRow): string {
  const d = e.data;
  const coin = MARKETS[num(d.market)];
  const buy = sideOf(d.side) === 'buy';
  switch (e.name) {
    case 'took': return `${buy ? 'Paid' : 'Sold'} ${amount(String(d.amount_in), 4)} ${buy ? `fUSD for ${coin}` : coin}`;
    case 'settled': return `Received ${amount(String(d.received), 4)} ${buy ? coin : 'fUSD'}`;
    case 'share': return `Your share of one flight: ${amount(String(d.amount_in), 4)} in, ${amount(String(d.amount_out), 4)} out`;
    case 'refused': return `Your account said no. ${sentence(num(d.code))}`;
    case 'drilled': return num(d.code) ? `Tried to break your glove. ${sentence(num(d.code))}` : 'Asked for too much and was cut to your limit';
    case 'hired': return 'Falcon hired';
    case 'called_back': return 'You called it back';
    case 'tripped': return 'Your stop acted';
    case 'went_home': return 'Coins sold back to fUSD';
    case 'practised': return `Test flight ordered by you: ${sideOf(d.side) === 'buy' ? 'bought' : 'sold'} ${coin}`;
    default: return e.name;
  }
}

export function GlovePage() {
  const account = useAccount();
  const world = useWorld().data;
  const falcons = useResource<FalconSummary[]>('/api/falcons', 60_000);
  const status = useResource<GloveStatus>(account ? `/api/glove/${account.address}` : null, 10_000);
  const [busy, setBusy] = useState<'flight' | 'back' | 'home' | null>(null);
  const [notice, setNotice] = useState<{text: string; bad?: boolean; tx?: string} | null>(null);

  if (!account) {
    const first = falcons.data?.find(f => f.mind === 'llm') ?? falcons.data?.[0];
    return (
      <div className="invite">
        <ShieldX size={34} aria-hidden />
        <h1 className="h-big">Try to rob your own account</h1>
        <p className="dim">One press makes you an account with 1,000 test fUSD and hires {first?.name ?? 'a falcon'}. Then you attack it with the falcon's own key.</p>
        <Link className="btn primary" href={first ? `/hire/${first.slug}#try` : '/'}>Start, one press</Link>
      </div>
    );
  }
  if (status.error && !status.data) return <Problem error={status.error} what="Your glove" />;
  const s = status.data;
  if (world && !isDeployed(world)) return <div className="empty">The contracts are not deployed yet, so there is no glove to show.</div>;
  if (!s || !isDeployed(world)) return <><Skeleton height={380} /><Skeleton height={240} /></>;

  const glove = s.glove;
  const state = stateName(s.state);
  const falcon = glove ? falcons.data?.find(f => f.id === glove.falcon) : undefined;
  const falconName = falcon?.name ?? (glove ? `Falcon ${glove.falcon}` : '');

  async function act(kind: 'flight' | 'back' | 'home') {
    if (!isDeployed(world) || !account) return;
    setBusy(kind);
    setNotice(null);
    try {
      const calls = await import('../wallet/glove');
      if (kind === 'flight') {
        const market = [0, 1, 2].find(i => glove!.markets & (1 << i)) ?? 0;
        const done = await calls.testFlight(world, account.address, market, 'buy', 200);
        setNotice({text: `Test flight done: ordered by you, not the falcon. Your account bought ${MARKETS[market]} with 2% of its fUSD.`, tx: done.hash});
      } else if (kind === 'back') {
        const done = await calls.callBack(world, account.address);
        setNotice({text: 'Called back. The next flight passes you by.', tx: done.hash});
      } else {
        const done = await calls.goHome(world, account.address, glove?.max_slip_bps ?? 100);
        setNotice({text: 'Your coins are sold back to fUSD.', tx: done.hash});
      }
      await status.reload();
    } catch (e) {
      setNotice({text: explain(e), bad: true});
    } finally {
      setBusy(null);
    }
  }

  const holdsCoins = s.balances.slice(1).some(b => (toUnits(b) ?? 0) > 0);

  return (
    <>
      <header className="row between wrap" style={{gap: 12}}>
        <h1 className="title">My glove</h1>
        {!glove ? <span className="pill">Nobody hired</span> : state === 'Active' ? <span className="pill on"><span className="dot" aria-hidden />{falconName} is flying</span> : <span className="pill on">{state === 'CalledBack' ? 'Called back' : 'Stop has acted'}</span>}
      </header>
      <section className="split glove">
        <div className="col" style={{gap: 24}}>
          {glove ? <CheatScene account={account.address} glove={glove} /> : null}
        </div>
        <div className="col">
          <div className="card col" style={{gap: 16}}>
            <Fence value={toUnits(s.value ?? null)} spent={toUnits(s.spent_today) ?? 0} perDay={toUnits(glove?.per_day ?? '0')!} perTrade={toUnits(glove?.per_trade ?? '0')!} />
            <div className="stats coins">
              <Stat label="fUSD" value={amount(s.balances[0] ?? 0)} />
              {MARKETS.map((m, i) => <Stat key={m} label={m} value={money(toUnits(s.balances[i + 1] ?? 0), 4)} />)}
            </div>
            {s.value === null || s.value === undefined ? <p className="faint">The oracles do not agree on a held coin right now, so there is no total.</p> : null}
            {glove && state === 'Active' ? (
              <>
                <Action kind="primary" block busy={busy === 'back'} disabled={!!busy} onClick={() => act('back')}>
                  <Undo2 size={19} aria-hidden />
                  Call {falconName} back
                </Action>
                <Action block busy={busy === 'flight'} disabled={!!busy} onClick={() => act('flight')}>
                  <Plane size={18} aria-hidden />
                  One test flight
                </Action>
              </>
            ) : (
              <Link className="btn primary block" href={falcon ? `/hire/${falcon.slug}` : '/'}>
                <Check size={18} aria-hidden />
                {glove ? 'Hire again' : 'Choose a falcon'}
              </Link>
            )}
            {holdsCoins ? (
              <Action block busy={busy === 'home'} disabled={!!busy} onClick={() => act('home')}>
                <Home size={18} aria-hidden />
                Sell my coins to fUSD
              </Action>
            ) : null}
            {notice ? (
              <div className={'note'} role="status">
                {notice.text} {notice.tx ? <TxLink hash={notice.tx} label="Proof" /> : null}
              </div>
            ) : null}
          </div>
          {glove ? (
            <div className="card col">
              <span className="label">What your account enforces</span>
              <dl className="kv">
                {limits(glove, falconName).map(([k, v]) => (
                  <div key={k} style={{display: 'contents'}}>
                    <dt>{k}</dt>
                    <dd>{v}</dd>
                  </div>
                ))}
              </dl>
            </div>
          ) : null}
          <p className="faint">
            Your account: <a className="accent mono" href={contractUrl(account.address)} target="_blank" rel="noreferrer">{short(account.address, 6, 6)}</a>, owned by {account.kind === 'demo' ? 'a demo key in this browser' : 'your passkey'}.{' '}
            <button type="button" className="proof" style={{border: 0, background: 'none', cursor: 'pointer', padding: 0, textDecoration: 'underline'}} onClick={() => setAccount(null)}>Forget it here</button>
          </p>
        </div>
      </section>

      <section className="card col">
        <h2 className="h-sec">Everything that happened</h2>
        {s.history?.length ? (
          <ul className="list">
            {s.history.map((e, i) => (
              <li key={`${e.tx}-${e.name}-${i}`}>
                <span className={isRefusal(e) ? 'badge bad' : 'badge'}>{isRefusal(e) ? <ShieldX size={16} aria-hidden /> : <Check size={16} aria-hidden />}</span>
                <span>{eventLine(e)}</span>
                <span className="col" style={{gap: 2, justifyItems: 'end'}}>
                  <span className="faint">{ago(e.ts)}</span>
                  <TxLink hash={e.tx} label="Proof" />
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="faint">Nothing yet. Press "One test flight".</p>
        )}
      </section>
    </>
  );
}
