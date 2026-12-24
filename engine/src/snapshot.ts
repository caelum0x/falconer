// The season written to a file in the repository, so a fresh clone shows the history that happened.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { loadWorld, ROOT } from './config.ts';
import { all, db, meta, one } from './db.ts';
import { log } from './util.ts';

export const SNAPSHOT = join(ROOT, 'deployments', 'season-snapshot.json');
const TABLES = ['decisions', 'books', 'navs', 'events', 'followers'];

export function exportSeason(): void {
  const data = Object.fromEntries(TABLES.map((t) => [t, all(`SELECT * FROM ${t}`)]));
  mkdirSync(dirname(SNAPSHOT), { recursive: true });
  writeFileSync(SNAPSHOT, `${JSON.stringify({ exportedAt: new Date().toISOString(), network: 'testnet', flock: loadWorld()?.flock ?? null, ...data })}\n`);
  log(`season written to ${SNAPSHOT}: ${data.decisions.length} decisions, ${data.events.length} events`);
}

/** Only into an empty database. */
export function importSeason(): void {
  if (!existsSync(SNAPSHOT) || one('SELECT 1 FROM decisions')) return;
  const data = JSON.parse(readFileSync(SNAPSHOT, 'utf8'));
  db.exec('BEGIN');
  // followers belong to one flock: another flock's accounts do not fly these falcons
  const sameFlock = data.flock !== null && data.flock === loadWorld()?.flock;
  for (const table of TABLES.filter((t) => t !== 'followers' || sameFlock)) {
    const columns = (all<{ name: string }>(`PRAGMA table_info(${table})`)).map((c) => c.name);
    const insert = db.prepare(`INSERT OR IGNORE INTO ${table} (${columns.join(',')}) VALUES (${columns.map(() => '?').join(',')})`);
    for (const row of data[table] ?? []) insert.run(...columns.map((c) => row[c] ?? null));
  }
  // only history of another flock needs saying so: our own season on our own world is just the record
  if (!sameFlock) meta.set('importedUntil', data.exportedAt);
  db.exec('COMMIT');
  log(`season history loaded from the snapshot of ${data.exportedAt}`);
}
