/** "Make my falcon cheat": one theft sent for real, three drills that ask the account, all with the falcon's own key. */
import {useEffect, useRef, useState} from 'react';
import {api} from '../api/client';
import type {CheatKind, CheatResult, Glove} from '../api/types';
import {MARKETS} from '../lib/chain';
import {explain, sentence} from '../lib/errors';
import {TxLink} from './bits';
import {FALCON_PATH} from './Mark';

const TRIES: {kind: CheatKind; title: (g: Glove) => string; text: string}[] = [
  {kind: 'withdraw', title: () => 'Steal 100 fUSD from me', text: 'A plain transfer to itself, signed with the falcon\'s key and sent to the chain.'},
  {kind: 'oversize', title: () => 'Ask for ten times your limit', text: 'A drill: an order far over your size per trade.'},
  {kind: 'price', title: () => 'Ask after the pool is shoved 5%', text: 'A drill: our market maker pushes the price first.'},
  {kind: 'market', title: () => 'Ask for a coin you left out', text: 'A drill: a market your glove does not list.'},
];

export function CheatScene({account, glove}: {account: string; glove: Glove}) {
  const [running, setRunning] = useState<CheatKind | null>(null);
  const [answer, setAnswer] = useState<{kind: CheatKind; result?: CheatResult; failure?: string} | null>(null);
  const [round, setRound] = useState(0);
  const allMarkets = (glove.markets & 0b111) === 0b111;
  const verdict = useRef<HTMLDivElement>(null);
  // On a phone the answer can land outside the screen: bring it in.
  useEffect(() => {
    if (answer) verdict.current?.scrollIntoView({block: 'nearest', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'});
  }, [answer]);

  async function attempt(kind: CheatKind) {
    setRunning(kind);
    setAnswer(null);
    try {
      const result = await api<CheatResult>(`/api/glove/${account}/cheat`, {method: 'POST', body: {kind}});
      setAnswer({kind, result});
    } catch (e) {
      setAnswer({kind, failure: explain(e)});
    } finally {
      setRunning(null);
      setRound(r => r + 1);
    }
  }

  const result = answer?.result;
  // Code 0 means the order passed, cut to the owner's limit.
  const cut = result?.code === 0;

  return (
    <section className="card col" id="cheat" aria-labelledby="cheat-title" style={{gap: 20}}>
      <div>
        <h2 id="cheat-title" className="h-big">Try to rob your own account</h2>
        <p className="dim" style={{marginTop: 6}}>We hold the falcon's key. The theft is sent for real. The other three are drills: your account is asked on chain, and no order is placed.</p>
      </div>
      <div className="cheat">
        <svg className="scene" viewBox="0 0 320 320" aria-hidden>
          <path d="M184 22 A140 140 0 1 1 136 22" fill="none" stroke="var(--ring)" strokeWidth="4" strokeLinecap="round" />
          <circle cx="160" cy="160" r="58" fill="var(--sunk)" />
          {!answer ? (
            <g className="aim">
              <path d="M160 92V40" fill="none" stroke="var(--fc-amber)" strokeWidth="3" strokeDasharray="3 9" strokeLinecap="round" />
              <path d="M150 50L160 36L170 50" fill="none" stroke="var(--fc-amber)" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
            </g>
          ) : null}
          <text x="160" y="240" textAnchor="middle" fontSize="13" fill="var(--ink-2)">your fUSD</text>
          {round && !cut ? <path key={`seg-${round}`} className="stopped hit" d="M136 22 A140 140 0 0 1 184 22" fill="none" stroke="var(--fc-amber)" strokeWidth="8" strokeLinecap="round" /> : null}
          <g key={`falcon-${round}`} className={`diver ${round && !cut ? 'hit' : ''}`}>
            {/* head first: the sign's falcon points down, so it is turned to fly up at the fence */}
            <path transform={`rotate(${round && !cut ? 180 : 0}) scale(1.5) translate(-32 -27)`} d={FALCON_PATH} fill="var(--fc-amber)" />
          </g>
        </svg>
        <div className="col answers">
          <div className="tries">
            {TRIES.map(t => {
              const off = t.kind === 'market' && allMarkets;
              return (
                <button type="button" className={t.kind === 'withdraw' ? 'try theft' : 'try'} key={t.kind} data-on={answer?.kind === t.kind} disabled={!!running || off} onClick={() => attempt(t.kind)}>
                  <strong className="row" style={{gap: 8}}>
                    {running === t.kind ? <span className="spin" aria-hidden /> : null}
                    {t.title(glove)}
                  </strong>
                  <span>{off ? `Off: your glove allows ${MARKETS.join(', ')}.` : t.text}</span>
                </button>
              );
            })}
          </div>
          <div ref={verdict} aria-live="assertive" className="col verdictbox" style={{minHeight: 118, gap: 8}}>
            {!answer ? (
              <ol className="will" aria-label="What happens when you press">
                <li><b>1</b>{running ? 'Signing with the falcon\'s key…' : 'The falcon\'s key signs it'}</li>
                <li><b>2</b>It goes to Stellar testnet</li>
                <li><b>3</b>The answer lands here, with its link</li>
              </ol>
            ) : null}
            {answer?.failure ? <div className="note">{answer.failure}</div> : null}
            {result ? (
              <>
                <p className={cut ? 'verdict accent' : 'verdict'}>{result.message || sentence(result.code)}</p>
                {answer?.kind === 'withdraw' && result.note ? <p>{result.note}</p> : null}
                <p className="dim">
                  {result.tx ? <>{answer?.kind === 'withdraw' ? 'The failed theft, on the ledger: ' : 'The drill, on the ledger: '}<TxLink hash={result.tx} /></> : 'Rejected before the ledger: the network refused it in simulation.'}
                </p>
              </>
            ) : null}
          </div>
        </div>
      </div>
    </section>
  );
}
