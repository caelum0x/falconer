import { AI_EVERY_S, RULE_EVERY_S } from '../config.ts';
import { aiDecision } from './llm.ts';
import { kestrel, merlin, peregrine } from './rules.ts';
import type { Mind, Snapshot } from './types.ts';

const rule = (slug: string, name: string, style: string, fn: (s: Snapshot) => ReturnType<typeof peregrine>): Mind =>
  ({ slug, name, style, mind: 'rules', everySeconds: RULE_EVERY_S, decide: async (s) => fn(s) });

const ai = (slug: string, name: string, style: string, persona: string): Mind =>
  ({ slug, name, style, mind: 'llm', everySeconds: AI_EVERY_S, decide: (s) => aiDecision(slug, persona, s) });

export const FALCONS: Mind[] = [
  rule('peregrine', 'Peregrine', 'Breakout: buys new two-hour highs, leaves on a one-hour low', peregrine),
  rule('kestrel', 'Kestrel', 'Mean reversion: buys sharp dips, sells the bounce', kestrel),
  rule('merlin', 'Merlin', 'Slow trend: builds in steps while the hourly trend is up', merlin),
  ai('owl', 'Owl', 'AI, careful: trades rarely and only when several things agree',
    'You are Owl, a careful trader. Protecting the money matters more than catching every move. You act only when at least two of the facts agree, and you take small sizes.'),
  ai('harrier', 'Harrier', 'AI, contrarian: leans against crowded moves',
    'You are Harrier, a contrarian trader. You look for moves that went too far too fast, buy what was thrown away and sell what everybody chases, but you do not catch a fall that is still speeding up.'),
];
