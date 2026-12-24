/** GloveError codes 101.. in the order of docs/INTERFACES.md §4, and the sentences of docs/PRODUCT.md. */
export const GLOVE_ERRORS = [
  'NotHired', 'CalledBack', 'Stopped', 'Expired', 'NotYourFalcon', 'MarketNotAllowed', 'TooSoon', 'NoPrice',
  'BadPrice', 'BelowFloor', 'Nothing', 'TooBig', 'DayLimit', 'Exposure', 'Busy', 'Short', 'BadGlove',
] as const;
export type GloveErrorName = (typeof GLOVE_ERRORS)[number];

const SENTENCES: Record<GloveErrorName, string> = {
  NotHired: 'You have not hired a falcon.',
  CalledBack: 'You called it back.',
  Stopped: 'Your stop has acted.',
  Expired: 'The hire has ended.',
  NotYourFalcon: 'You did not hire this falcon.',
  MarketNotAllowed: 'That coin is not on your glove.',
  TooSoon: 'Too soon after the last trade.',
  NoPrice: 'The oracles do not agree, so nothing trades.',
  BadPrice: 'That price is far from the oracles.',
  BelowFloor: 'Your stop has acted.',
  Nothing: 'Nothing to trade.',
  TooBig: 'Over your limit per trade.',
  DayLimit: "Today's limit is used up.",
  Exposure: 'You would hold more coins than you allowed.',
  Busy: 'An order is already in flight.',
  Short: 'The pool gave back too little, so the whole trade was undone.',
  BadGlove: 'Those limits are not valid.',
};

export function errorName(code: number): GloveErrorName | null {
  return GLOVE_ERRORS[code - 101] ?? null;
}
export function sentence(code: number): string {
  const name = errorName(code);
  return name ? SENTENCES[name] : `The contract refused (code ${code}).`;
}

/** Turns a raw simulation or submit error into one plain line. */
export function explain(error: unknown): string {
  const text = error instanceof Error ? error.message : String(error);
  const match = text.match(/Error\(Contract, #(\d+)\)/);
  if (match) return sentence(Number(match[1]));
  if (/NotAllowedError|not allowed|timed out/i.test(text)) return 'The passkey prompt was closed.';
  if (/Failed to fetch|NetworkError|HTTP 502|HTTP 504/i.test(text)) return 'The engine is not answering.';
  return text.length > 180 ? `${text.slice(0, 180)}…` : text;
}
