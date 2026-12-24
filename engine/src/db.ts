// One SQLite file holds the history. The chain is the proof; this is the index of it.
import { DatabaseSync } from 'node:sqlite';
import { join } from 'node:path';
import { STATE_DIR } from './config.ts';
import { json } from './util.ts';

export const db = new DatabaseSync(join(STATE_DIR, 'engine.db'));
db.exec(`
  PRAGMA journal_mode = WAL;
  CREATE TABLE IF NOT EXISTS ticks (ts INTEGER, market INTEGER, price TEXT, sources TEXT, PRIMARY KEY (ts, market));
  CREATE TABLE IF NOT EXISTS decisions (id INTEGER PRIMARY KEY, slug TEXT, ts INTEGER, market INTEGER, side TEXT,
    bps INTEGER, sentence TEXT, reason TEXT, oracle TEXT, book_price TEXT, mode TEXT, mind TEXT, tx TEXT, note TEXT);
  CREATE TABLE IF NOT EXISTS books (slug TEXT PRIMARY KEY, cash TEXT, base TEXT, peak TEXT, max_dd INTEGER, born INTEGER);
  CREATE TABLE IF NOT EXISTS navs (slug TEXT, ts INTEGER, nav TEXT, PRIMARY KEY (slug, ts));
  CREATE TABLE IF NOT EXISTS events (id TEXT PRIMARY KEY, ts INTEGER, tx TEXT, contract TEXT, name TEXT, data TEXT);
  CREATE TABLE IF NOT EXISTS followers (account TEXT PRIMARY KEY, falcon INTEGER, house INTEGER DEFAULT 0, faucet INTEGER DEFAULT 0);
  CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT);
  CREATE TABLE IF NOT EXISTS llm_cache (hash TEXT PRIMARY KEY, answer TEXT);
`);

export const all = <T = any>(sql: string, ...params: any[]): T[] => db.prepare(sql).all(...params) as T[];
export const one = <T = any>(sql: string, ...params: any[]): T | undefined => db.prepare(sql).get(...params) as T | undefined;
export const run = (sql: string, ...params: any[]) => db.prepare(sql).run(...params);

export const meta = {
  get: (key: string): string | null => one<{ value: string }>('SELECT value FROM meta WHERE key = ?', key)?.value ?? null,
  set: (key: string, value: unknown) =>
    run('INSERT OR REPLACE INTO meta VALUES (?, ?)', key, typeof value === 'string' ? value : json(value)),
};
