import {Check, Fingerprint, KeyRound, X} from 'lucide-react';
import {type ReactNode, useEffect, useState} from 'react';
import {api} from '../api/client';
import {useResource} from '../api/hooks';
import {type FalconSummary, type Glove, type GloveStatus, isDeployed} from '../api/types';
import {useWorld} from '../api/world';
import {Action, Problem, Skeleton} from '../components/bits';
import {Fence} from '../components/Fence';
import {mindLabel} from '../lib/falcon';
import {MARKETS} from '../lib/chain';
import {explain} from '../lib/errors';
import {dateText, fromUnits, money, toUnits} from '../lib/format';
import {Link, navigate} from '../lib/router';
import {type Account, useAccount} from '../wallet/account';

type Step = 'account' | 'money' | 'glove';
type StepState = 'wait' | 'now' | 'done' | 'failed';
const STEP_TEXT: Record<Step, string> = {account: 'Your smart account', money: '1,000 fUSD test money', glove: 'Glove written into your account'};
const IDLE: Record<Step, StepState> = {account: 'wait', money: 'wait', glove: 'wait'};

function Slide({label, value, min, max, step, onChange, show, hint}: {label: string; value: number; min: number; max: number; step: number; onChange: (n: number) => void; show: string; hint?: ReactNode}) {
  const id = `f-${label.replace(/\W+/g, '-').toLowerCase()}`;
  return (
    <div className="field">
      <label htmlFor={id}>
        <span>{label}</span>
        <span className="num accent">{show}</span>
      </label>
      <input id={id} type="range" min={min} max={max} step={step} value={value} aria-valuetext={show} onChange={e => onChange(Number(e.target.value))} />
      {hint ? <span className="faint">{hint}</span> : null}
    </div>
  );
}

export function Hire({slug}: {slug: string}) {
  const worldRes = useWorld();
  const world = worldRes.data;
  const falcons = useResource<FalconSummary[]>('/api/falcons', 60_000);
  const falcon = falcons.data?.find(f => f.slug === slug);
  const account = useAccount();

  const [markets, setMarkets] = useState(0b111);
  const [perTrade, setPerTrade] = useState(50);
  const [perDay, setPerDay] = useState(200);
  const [slip, setSlip] = useState(100);
  const [exposure, setExposure] = useState(5000);
  const [floor, setFloor] = useState(900);
  const [days, setDays] = useState(7);
  const [refuse, setRefuse] = useState(false);
  const [steps, setSteps] = useState(IDLE);
  const [busy, setBusy] = useState<'passkey' | 'demo' | 'hire' | null>(null);
  const [failure, setFailure] = useState<string | null>(null);

  // "Try to rob it" arrives here with #try: hire with a demo key in one go. ETH is left out, so that the try
  // with a coin you did not allow can be pressed too.
  const canTry = !!falcon && !!world && isDeployed(world) && world.mode === 'flying';
  useEffect(() => {
    if (!canTry || window.location.hash !== '#try') return;
    window.history.replaceState(null, '', window.location.pathname);
    if (account) navigate('/glove');
    else {
      setMarkets(0b011);
      void run('demo', 0b011);
    }
  }, [canTry]);

  const error = worldRes.error ?? falcons.error;
  if (error && !falcon) return <Problem error={error} what="Hiring" />;
  if (falcons.data && !falcon) return <div className="empty">There is no falcon called {slug}. <Link className="accent" href="/">See all falcons</Link></div>;
  if (!falcon || !world) return <Skeleton height={420} />;
  const ready = isDeployed(world) && world.mode === 'flying';

  const until = Math.floor(Date.now() / 1000) + days * 86_400;
  const badDay = (slip / 10_000) * perDay;
  const mark = (step: Step, state: StepState) => setSteps(s => ({...s, [step]: state}));

  async function run(kind: 'passkey' | 'demo' | 'hire', coins = markets) {
    if (!isDeployed(world) || !falcon) return;
    setBusy(kind);
    setFailure(null);
    setSteps(IDLE);
    let at: Step = 'account';
    try {
      // The signing code is large and only needed from here on.
      const [{createDemoAccount, createPasskeyAccount}, {hire}] = await Promise.all([import('../wallet/signers'), import('../wallet/glove')]);
      mark('account', 'now');
      let who: Account | null = account;
      if (kind !== 'hire') who = kind === 'passkey' ? await createPasskeyAccount(world) : await createDemoAccount(world);
      if (!who) throw new Error('No account in this browser.');
      mark('account', 'done');

      at = 'money';
      mark('money', 'now');
      const status = await api<GloveStatus>(`/api/glove/${who.address}`).catch(() => null);
      if (!toUnits(status?.balances?.[0] ?? status?.value ?? null)) {
        await api(`/api/glove/${who.address}/faucet`, {method: 'POST', body: {}}).catch(e => {
          if (!/had its test money/.test(String(e))) throw e;
        });
      }
      mark('money', 'done');

      at = 'glove';
      mark('glove', 'now');
      const glove: Glove = {
        falcon: falcon.id,
        markets: coins,
        per_trade: String(fromUnits(perTrade)),
        per_day: String(fromUnits(perDay)),
        max_exposure_bps: exposure,
        max_slip_bps: slip,
        floor: String(fromUnits(floor)),
        until,
        oversize: refuse ? 1 : 0,
      };
      await hire(world, who.address, glove);
      mark('glove', 'done');
      navigate('/glove');
    } catch (e) {
      mark(at, 'failed');
      setFailure(explain(e));
    } finally {
      setBusy(null);
    }
  }

  return (
    <>
      <header className="col" style={{gap: 8}}>
        <h1 className="title">Hire {falcon.name}</h1>
        <p className="dim">{mindLabel(falcon, world)} falcon. {falcon.style.replace(/^AI, (.)/, (_, c: string) => c.toUpperCase())}. The limits below are filled in: change any, or just hire.</p>
      </header>

      <div className="split">
        <section className="card col" style={{gap: 24}} aria-label="Your limits">
          <div className="field">
            <span className="flabel">Coins it may trade</span>
            <div className="chips">
              {MARKETS.map((m, i) => (
                <button type="button" key={m} className="chip" aria-pressed={!!(markets & (1 << i))} onClick={() => setMarkets(v => v ^ (1 << i))}>
                  {markets & (1 << i) ? <Check size={15} aria-hidden /> : <X size={15} aria-hidden />}
                  {m}
                </button>
              ))}
            </div>
          </div>
          <Slide label="Per trade" value={perTrade} min={5} max={500} step={5} show={`${money(perTrade, 0)} fUSD`} onChange={v => { setPerTrade(v); if (v > perDay) setPerDay(v); }} />
          <Slide label="Per day, buys and sells" value={perDay} min={10} max={2000} step={10} show={`${money(perDay, 0)} fUSD`} onChange={v => { setPerDay(v); if (v < perTrade) setPerTrade(v); }} />
          <Slide label="Worst price against the oracles" value={slip} min={70} max={500} step={10} show={`${(slip / 100).toFixed(1)}%`} onChange={setSlip} />
          <Slide label="Most that may sit in coins" value={exposure} min={1000} max={10000} step={500} show={`${exposure / 100}%`} onChange={setExposure} />
          <Slide label="Stop if my total falls below" value={floor} min={0} max={990} step={10} show={floor ? `${money(floor, 0)} fUSD` : 'no stop'} onChange={setFloor} hint="The stop acts only when somebody trades or calls it. Prices can fall in between." />
          <Slide label="Hired until" value={days} min={1} max={30} step={1} show={`${dateText(until)} (${days} d)`} onChange={setDays} />
          <div className="field">
            <span className="flabel">If it asks for too much</span>
            <div className="chips">
              <button type="button" className="chip" aria-pressed={!refuse} onClick={() => setRefuse(false)}>Cut it to my limit</button>
              <button type="button" className="chip" aria-pressed={refuse} onClick={() => setRefuse(true)}>Say no</button>
            </div>
          </div>
        </section>

        <aside className="card col sticky hire-side" style={{gap: 12}}>
          <Fence value={1000} spent={0} perDay={perDay} perTrade={perTrade} caption="test money" />
          <div className="note">
            <strong>Your falcon can trade your money. It cannot take it.</strong>
            <br />
            Bad fills can cost you at most {money(badDay)} fUSD a day ({(slip / 100).toFixed(1)}% of your {money(perDay, 0)} a day), if the price
            oracles are right. A stop that fires sells your coins at the same {(slip / 100).toFixed(1)}%. Price moves are on top.
          </div>
          {markets === 0 ? <p className="accent" role="alert">Choose at least one coin.</p> : null}
          {!ready ? <p className="note" role="status">{world.mode === 'watch' ? 'This copy only watches: it signs nothing, so hiring is off.' : 'The contracts are not deployed yet, so there is nothing to hire into.'}</p> : null}
          {account ? (
            <Action kind="primary" block busy={busy === 'hire'} disabled={!!busy || markets === 0 || !ready} onClick={() => run('hire')}>
              Hire {falcon.name} with my account
            </Action>
          ) : null}
          <Action kind={account ? undefined : 'primary'} block busy={busy === 'passkey'} disabled={!!busy || markets === 0 || !ready} onClick={() => run('passkey')}>
            <Fingerprint size={19} aria-hidden />
            {account ? 'Use a new passkey account' : 'Hire with a passkey'}
          </Action>
          <Action block busy={busy === 'demo'} disabled={!!busy || markets === 0 || !ready} onClick={() => run('demo')}>
            <KeyRound size={18} aria-hidden />
            One press: use a demo key
          </Action>
          <p className="faint">No seed phrase and no fees for you: our sponsor pays them. A demo key stays in this browser.</p>
        </aside>
      </div>
      {/* a phone shows one long column: the way to hire stays under the thumb */}
      <div className="hirebar">
        {account ? (
          <Action kind="primary" block busy={busy === 'hire'} disabled={!!busy || markets === 0 || !ready} onClick={() => run('hire')}>
            Hire {falcon.name}
          </Action>
        ) : (
          <>
            <Action kind="primary" block busy={busy === 'passkey'} disabled={!!busy || markets === 0 || !ready} onClick={() => run('passkey')}>
              <Fingerprint size={19} aria-hidden />
              Passkey
            </Action>
            <Action block busy={busy === 'demo'} disabled={!!busy || markets === 0 || !ready} onClick={() => run('demo')}>
              <KeyRound size={18} aria-hidden />
              Demo key
            </Action>
          </>
        )}
      </div>
      {steps !== IDLE || failure ? (
        <div className="hiring card col" role="status">
          <strong>{failure ? 'That did not work' : `Hiring ${falcon.name}. About 20 seconds.`}</strong>
          {steps !== IDLE ? (
            <ol className="progress">
              {(Object.keys(STEP_TEXT) as Step[]).map(step => (
                <li key={step} data-state={steps[step]}>
                  {steps[step] === 'now' ? <span className="spin" aria-hidden /> : steps[step] === 'done' ? <Check size={16} aria-hidden /> : steps[step] === 'failed' ? <X size={16} aria-hidden /> : <span style={{width: 16, textAlign: 'center'}}>·</span>}
                  {STEP_TEXT[step]}
                </li>
              ))}
            </ol>
          ) : null}
          {failure ? <div className="note" role="alert">{failure}</div> : null}
        </div>
      ) : null}
    </>
  );
}
