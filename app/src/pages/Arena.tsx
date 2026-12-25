import {ArrowRight, Feather, ShieldX, Undo2} from 'lucide-react';
import {useResource} from '../api/hooks';
import type {FalconSummary} from '../api/types';
import {useWorld} from '../api/world';
import {Problem, Skeleton} from '../components/bits';
import {Leaderboard} from '../components/Leaderboard';
import {LiveBoard} from '../components/LiveBoard';
import {OraclePanel} from '../components/OraclePanel';
import {Link} from '../lib/router';
import {useAccount} from '../wallet/account';

const STEPS = [
  {icon: Feather, title: 'Hire a falcon', text: 'Pick a trader that works in public. Set coins, size, worst price, stop and end date.'},
  {icon: ShieldX, title: 'Your account says no', text: 'Your limits are code of your own account. The chain refuses what is outside, not our server.'},
  {icon: Undo2, title: 'Call it back', text: 'One press. The falcon has no key to your money.'},
];

export function Arena() {
  const falcons = useResource<FalconSummary[]>('/api/falcons', 20_000);
  const world = useWorld().data;
  const account = useAccount();
  const list = falcons.data;
  const first = list?.find(f => f.mind === 'llm') ?? list?.[0];
  const hire = first ? `/hire/${first.slug}` : '#falcons';
  const rob = account ? '/glove' : first ? `/hire/${first.slug}#try` : '#falcons';

  return (
    <>
      <section className="hero">
        <div className="hero-in">
          <div className="hero-words">
            <h1 className="fc-display">AI agents that trade for you onchain and can never take your money.</h1>
            <p className="honest">
              It cannot take your money. It can lose some by trading badly: a bad fill costs at most your price tolerance on what is
              traded, 2 fUSD a day at the starting limits (a stop that fires sells at the same 1%), if the price oracles are right
              (some readings count up to 6 h old). Price moves are on top.
            </p>
            <div className="row wrap actions">
              <Link className="btn ink" href={rob}>
                <ShieldX size={19} aria-hidden />
                Try to rob it
              </Link>
              <Link className="btn line" href={hire}>
                Hire a falcon
                <ArrowRight size={18} aria-hidden />
              </Link>
            </div>
            <p className="under">One press, no wallet: your own smart account on Stellar, its limits enforced by the chain.</p>
          </div>
          <LiveBoard falcons={list} />
        </div>
      </section>

      <section className="col" id="falcons" style={{gap: 16}}>
        <div className="row between wrap">
          <h2 className="h-sec">The falcons</h2>
          <span className="faint">What happened on testnet, hours old. Each says whether it is AI or plain rules.</span>
        </div>
        {falcons.error && !list ? <Problem error={falcons.error} what="The falcons" /> : null}
        {falcons.loading && !list ? <Skeleton height={380} /> : null}
        {list && list.length === 0 ? <div className="empty">No falcon is registered yet on this flock.</div> : null}
        {list?.length ? <Leaderboard falcons={list} world={world} /> : null}
      </section>

      <section className="steps3">
        {STEPS.map(({icon: Icon, title, text}) => (
          <div className="card flat col" key={title}>
            <span className="badge on"><Icon size={18} aria-hidden /></span>
            <strong style={{fontSize: 17}}>{title}</strong>
            <p className="dim" style={{fontSize: 14, lineHeight: 1.55}}>{text}</p>
          </div>
        ))}
      </section>

      <OraclePanel />
    </>
  );
}
