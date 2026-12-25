/**
 * The engine's HTTP answers, as engine/src/views.ts builds them.
 * Amounts are decimal strings in 7-decimal units, prices are scaled 1e14, times are ledger seconds.
 */
export interface World {
  network: string;
  gauge?: string;
  flock?: string;
  accountWasm?: string;
  quote?: string;
  markets: {id: number; symbol: string; base: string; pair: string}[];
  falcons: {id: number; slug: string; trader: string}[];
  season?: {start: number; end: number};
  txs?: Record<string, string>;
  /** flying = contracts deployed and signing; watch = reading only; paper = contracts not deployed yet. */
  mode: 'flying' | 'watch' | 'paper';
  keyless: boolean;
  /** Set when the history before it came with the repository and belongs to our flock, not this copy's. */
  importedUntil?: string | null;
  notice?: string;
}
/** A world whose contracts exist, so an owner can act on it. */
export type Deployed = World & {gauge: string; flock: string; accountWasm: string; quote: string};
export const isDeployed = (w: World | null | undefined): w is Deployed => !!w?.flock && !!w.accountWasm && !!w.gauge;

export interface Reading { source: string; price: string; ts: number; used: boolean }

export type Mind = 'rules' | 'llm';
export interface FalconSummary {
  id: number;
  slug: string;
  name: string;
  style: string;
  mind: Mind;
  /** flights = the record is the chain's; paper = a calculation made before the contracts were deployed. */
  record: 'flights' | 'paper';
  nav: string | null;
  returnBps: number | null;
  maxDrawdownBps: number;
  flights: number;
  refused: number;
  orders: number;
  decisions: number;
  followers: number;
  houseFollowers: number;
  born: number;
  /** what the book held at birth */
  start?: string;
  spark: string[];
  lastSentence: string | null;
  lastAt?: number | null;
  lastNotPlaced?: string | null;
}

export interface Decision {
  slug: string;
  ts: number;
  market: number | null;
  side: 'buy' | 'sell' | 'hold';
  bps: number;
  sentence: string;
  reason: string;
  mode: 'flight' | 'paper' | 'none';
  mind?: string;
  tx: string | null;
  note: string | null;
}

export interface EventRow {
  ts: number;
  tx: string;
  contract: string;
  name: string;
  data: Record<string, unknown>;
}

export interface Backtest { days: number; returnBps: number; maxDrawdownBps: number; trades: number; holdBtcReturnBps: number; costBps: number }

export interface FalconDetail extends Omit<FalconSummary, 'decisions' | 'flights'> {
  decisions: Decision[];
  flights: EventRow[];
  navs: {ts: number; nav: string}[];
  /** the last day's oracle prices */
  ticks: {ts: number; market: number; price: string}[];
  backtest: Backtest | null;
}

export interface Glove {
  falcon: number;
  markets: number;
  per_trade: string;
  per_day: string;
  max_exposure_bps: number;
  max_slip_bps: number;
  floor: string;
  until: number | string;
  /** enum Oversize { Shrink = 0, Refuse = 1 } */
  oversize: number;
}
export interface GloveStatus {
  glove: Glove | null;
  /** enum State { Active = 0, Stopped = 1, CalledBack = 2 } */
  state: number | string;
  value?: string | null;
  spent_today: string;
  balances: string[];
  history: EventRow[];
}

export type CheatKind = 'oversize' | 'market' | 'price' | 'withdraw';
export interface CheatResult {
  code: number;
  message: string;
  tx?: string;
  note?: string;
  simulation?: string;
}

export interface FlightProof {
  tx: string;
  decision: Decision | null;
  sentence: string | null;
  reason: string | null;
  /** [source, price, time, counted] as stored with each price tick. */
  readings: [string, string, number, boolean][];
  shares: EventRow[];
  refusals: EventRow[];
  events: EventRow[];
}

/** [start in seconds, open, high, low, close, volume in the coin] from Coinbase. */
export type Bar = [number, number, number, number, number, number];
export interface Order {
  ts: number;
  tx: string;
  falcon: number;
  market: number;
  side: 'buy' | 'sell';
}

export interface Replay {
  day: string;
  ticks: {ts: number; market: number; price: string | null}[];
  decisions: Decision[];
  flights: EventRow[];
}
