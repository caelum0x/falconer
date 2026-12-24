// Falconer engine. `node src/main.ts [--keyless] [--watch]`, or `export`, `backtest`, `once`.
import { AI_MODEL, COMMAND, KEYLESS, loadWorld, WATCH } from './config.ts';
import { startApi } from './api.ts';
import { every, log, message, sleep } from './util.ts';
import { backfillPrices, refreshPrices, quotes } from './market/oracles.ts';
import { refreshCandles } from './market/candles.ts';
import { decide, seasonTurn } from './season.ts';
import { FALCONS } from './falcons/index.ts';
import { makerTurn } from './loops/maker.ts';
import { keeperTurn } from './loops/keeper.ts';
import { indexerTurn } from './loops/indexer.ts';
import { ensureHouse } from './house.ts';
import { backtestAll } from './backtest.ts';
import { exportSeason, importSeason } from './snapshot.ts';

async function load() {
  for (let attempt = 1; ; attempt++) {
    try {
      await refreshPrices();
      await refreshCandles();
      return;
    } catch (error) {
      log(`market data: ${message(error)}`);
      if (attempt >= 5) throw error;
      await sleep(5000 * attempt);
    }
  }
}

if (COMMAND === 'export') {
  exportSeason();
} else if (COMMAND === 'backtest') {
  console.table(await backtestAll());
} else if (COMMAND === 'once') {
  await load();
  console.table(quotes().map((q) => ({ market: q.symbol, price: Number(q.price ?? 0n) / 1e14, sources: q.readings.filter((r) => r.used).length })));
  for (const falcon of FALCONS) await decide(falcon).catch((error) => log(`${falcon.slug}: ${message(error)}`));
} else {
  importSeason();
  startApi();
  log(`Falconer engine (testnet, test money). ${WATCH ? 'Watch mode: nothing is signed.' : KEYLESS ? 'No AI key: the AI falcons replay recorded answers, marked as recorded.' : `AI falcons use ${AI_MODEL}.`}`);
  await load();
  await backfillPrices().catch((error) => log(`price history: ${message(error)}`));
  // our own long run keeps the season file in the repository current
  if (process.env.FALCONER_AUTO_EXPORT) every('export', 600, async () => exportSeason());
  every('prices', 30, refreshPrices);
  every('candles', 60, refreshCandles);
  every('backtest', 6 * 3600, async () => void (await backtestAll()));
  every('indexer', 15, async () => {
    const world = loadWorld();
    if (world) await indexerTurn(world);
  });
  if (!WATCH) {
    // the first flights wait for our own accounts, so that a new world's first order already carries them
    let houseReady = false;
    every('season', 30, async () => {
      if (houseReady || !loadWorld()) await seasonTurn();
    });
    every('maker', 30, async () => {
      const world = loadWorld();
      if (world) await makerTurn(world);
    });
    every('keeper', 30, async () => {
      const world = loadWorld();
      if (world) await keeperTurn(world);
    });
    every('house', 600, async () => {
      const world = loadWorld();
      try {
        if (world) await ensureHouse(world);
      } finally {
        houseReady = true;
      }
    });
  }
}
