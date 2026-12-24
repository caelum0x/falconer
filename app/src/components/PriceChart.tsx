/**
 * The price chart: real candles and volume of the coin (Coinbase), with the falcons' testnet orders on them.
 * Drawn by TradingView Lightweight Charts (Apache-2.0). Loaded only where a chart is shown, see LazyChart.
 */
import {
  CandlestickSeries,
  CrosshairMode,
  createChart,
  createSeriesMarkers,
  HistogramSeries,
  type IChartApi,
  type ISeriesApi,
  type ISeriesMarkersPluginApi,
  type SeriesMarker,
  type Time,
  type UTCTimestamp,
} from 'lightweight-charts';
import {useEffect, useMemo, useRef, useState} from 'react';
import {useResource} from '../api/hooks';
import type {Bar, Order} from '../api/types';
import {MARKETS} from '../lib/chain';
import {priceText, toMs} from '../lib/format';
import {Link} from '../lib/router';

export const FRAMES = ['5m', '1h', '4h', '1d'] as const;
export type Frame = (typeof FRAMES)[number];
const SECONDS: Record<Frame, number> = {'5m': 300, '1h': 3600, '4h': 14_400, '1d': 86_400};

export interface PriceChartProps {
  market: number;
  onMarket?: (market: number) => void;
  /** orders to mark; those of other markets are left out */
  orders: Order[];
  nameOf: (falcon: number) => string;
  /** open on this moment instead of on the newest bar */
  around?: number;
  height?: 'card' | 'page';
}

/** The library writes times as UTC; the rest of the app writes them as local time, so intraday bars are shifted. */
const shift = (frame: Frame) => (frame === '1d' ? 0 : -new Date().getTimezoneOffset() * 60);

function when(bar: number, frame: Frame) {
  const d = new Date(toMs(bar));
  const day = d.toLocaleDateString('en-GB', {day: 'numeric', month: 'short', ...(frame === '1d' ? {timeZone: 'UTC'} : {})});
  return frame === '1d' ? day : `${day} ${d.toLocaleTimeString('en-GB', {hour: '2-digit', minute: '2-digit'})}`;
}

const compact = new Intl.NumberFormat('en-US', {notation: 'compact', maximumFractionDigits: 1});

function colours(el: HTMLElement) {
  const css = getComputedStyle(el);
  const v = (name: string) => css.getPropertyValue(name).trim();
  return {
    text: v('--ink-3'), line: v('--line'), edge: v('--line-2'), buy: v('--fc-amber'), sell: v('--ink'),
    up: v('--candle-up'), down: v('--candle-down'), volume: v('--candle-volume'), label: v('--sunk'),
  };
}

export default function PriceChart({market, onMarket, orders, nameOf, around, height = 'page'}: PriceChartProps) {
  const symbol = MARKETS[market] ?? 'XLM';
  const [frame, setFrame] = useState<Frame>('5m');
  const candles = useResource<Bar[]>(`/api/candles?market=${symbol}&frame=${frame}`, 30_000);
  const bars = candles.data;
  const holder = useRef<HTMLDivElement>(null);
  const parts = useRef<{chart: IChartApi; price: ISeriesApi<'Candlestick'>; volume: ISeriesApi<'Histogram'>; marks: ISeriesMarkersPluginApi<Time>} | null>(null);
  const [pointed, setPointed] = useState<number | null>(null);
  const [pinned, setPinned] = useState<number | null>(null);
  const [skin, setSkin] = useState(0);
  const framed = useRef('');

  /** orders of this market by the bar they fell in */
  const byBar = useMemo(() => {
    const out = new Map<number, Order[]>();
    if (!bars?.length) return out;
    const step = SECONDS[frame];
    for (const o of orders) {
      if (o.market !== market) continue;
      const start = o.ts - (o.ts % step);
      if (start < bars[0][0]) continue;
      const bar = Math.min(start, bars[bars.length - 1][0]);
      out.set(bar, [...(out.get(bar) ?? []), o]);
    }
    return out;
  }, [orders, bars, market, frame]);

  useEffect(() => {
    const el = holder.current;
    if (!el) return;
    const chart = createChart(el, {
      autoSize: true,
      layout: {background: {color: 'transparent'}, fontFamily: getComputedStyle(el).fontFamily, fontSize: 11, attributionLogo: true},
      crosshair: {mode: CrosshairMode.Normal},
      // the wheel and a vertical swipe scroll the page; drag and pinch move the chart
      handleScroll: {mouseWheel: false, vertTouchDrag: false},
      handleScale: {mouseWheel: false},
      rightPriceScale: {borderVisible: false, scaleMargins: {top: 0.12, bottom: 0.27}},
      timeScale: {borderVisible: false, timeVisible: true, secondsVisible: false, rightOffset: 3},
    });
    const price = chart.addSeries(CandlestickSeries, {priceLineStyle: 2});
    const volume = chart.addSeries(HistogramSeries, {priceScaleId: 'volume', priceFormat: {type: 'volume'}, lastValueVisible: false, priceLineVisible: false});
    chart.priceScale('volume').applyOptions({scaleMargins: {top: 0.82, bottom: 0}});
    parts.current = {chart, price, volume, marks: createSeriesMarkers(price, [])};
    framed.current = '';
    const repaint = () => setSkin(n => n + 1);
    window.addEventListener('falconer:theme', repaint);
    return () => {
      window.removeEventListener('falconer:theme', repaint);
      parts.current = null;
      chart.remove();
    };
  }, []);

  useEffect(() => {
    const p = parts.current;
    if (!p) return;
    const offset = shift(frame);
    const read = (time: Time | undefined) => (typeof time === 'number' ? time - offset : null);
    const move = (param: {time?: Time}) => setPointed(read(param.time));
    const click = (param: {time?: Time}) => setPinned(read(param.time));
    p.chart.subscribeCrosshairMove(move);
    p.chart.subscribeClick(click);
    setPinned(null);
    return () => {
      // the chart may already be gone: the effect above cleans up first
      if (!parts.current) return;
      p.chart.unsubscribeCrosshairMove(move);
      p.chart.unsubscribeClick(click);
    };
  }, [frame, market]);

  useEffect(() => {
    const p = parts.current;
    const el = holder.current;
    if (!p || !el) return;
    // one frame later, so a change of colours is already in the styles
    const id = requestAnimationFrame(() => {
      const c = colours(el);
      p.chart.applyOptions({
        layout: {textColor: c.text},
        grid: {vertLines: {color: c.line}, horzLines: {color: c.line}},
        crosshair: {vertLine: {color: c.text, labelBackgroundColor: c.label}, horzLine: {color: c.text, labelBackgroundColor: c.label}},
      });
      p.price.applyOptions({upColor: 'rgba(0,0,0,0)', borderUpColor: c.up, wickUpColor: c.up, downColor: c.down, borderDownColor: c.down, wickDownColor: c.down});
      if (!bars?.length) {
        p.price.setData([]);
        p.volume.setData([]);
        p.marks.setMarkers([]);
        return;
      }
      const offset = shift(frame);
      const at = (t: number) => (t + offset) as UTCTimestamp;
      const last = bars[bars.length - 1][4];
      const precision = last >= 1000 ? 0 : last >= 10 ? 2 : 5;
      p.price.applyOptions({priceFormat: {type: 'price', precision, minMove: 1 / 10 ** precision}});
      p.price.setData(bars.map(([t, open, high, low, close]) => ({time: at(t), open, high, low, close})));
      p.volume.setData(bars.map(b => ({time: at(b[0]), value: b[5], color: c.volume})));
      const marks: SeriesMarker<Time>[] = [];
      for (const [bar, list] of [...byBar].sort((a, b) => a[0] - b[0])) {
        for (const side of ['buy', 'sell'] as const) {
          const n = list.filter(o => o.side === side).length;
          if (!n) continue;
          marks.push({
            time: at(bar),
            position: side === 'buy' ? 'belowBar' : 'aboveBar',
            shape: side === 'buy' ? 'arrowUp' : 'arrowDown',
            color: side === 'buy' ? c.buy : c.sell,
            text: n > 1 ? String(n) : undefined,
            size: 1.4,
          });
        }
      }
      p.marks.setMarkers(marks);
      // choose the window once per market and frame; after that the reader's own panning stays
      const key = `${market}:${frame}:${around ?? ''}`;
      if (framed.current !== key) {
        framed.current = key;
        const shown = Math.min(bars.length, el.clientWidth < 480 ? 48 : height === 'card' ? 72 : 120);
        let to = bars.length + 3;
        if (around) {
          const i = bars.findIndex(b => b[0] + SECONDS[frame] > around);
          if (i >= 0) to = Math.min(to, i + Math.round(shown / 2));
        }
        p.chart.timeScale().setVisibleLogicalRange({from: to - shown, to});
      }
    });
    return () => cancelAnimationFrame(id);
  }, [bars, byBar, frame, market, around, height, skin]);

  const index = useMemo(() => new Map((bars ?? []).map(b => [b[0], b])), [bars]);
  const chosen = pointed ?? pinned;
  const bar = (chosen !== null ? index.get(chosen) : undefined) ?? bars?.[bars.length - 1];
  const listed = byBar.get((pinned ?? pointed) ?? -1) ?? [];
  const last = bars?.[bars.length - 1];
  // 24 h is only said where the candles are short enough to measure it
  const dayAgo = last && bars && SECONDS[frame] <= 3600 ? bars.find(b => b[0] > last[0] - 86_400) : undefined;
  const change = last && dayAgo ? (last[4] / dayAgo[1] - 1) * 100 : null;
  const sides = [...byBar.values()].flat();
  const buys = sides.filter(o => o.side === 'buy').length;

  return (
    <div className="pc">
      <div className="pc-top">
        <div className="pc-price">
          {onMarket ? (
            <div className="seg" role="group" aria-label="Coin">
              {MARKETS.map((m, i) => (
                <button type="button" key={m} aria-pressed={i === market} onClick={() => onMarket(i)}>{m}</button>
              ))}
            </div>
          ) : <strong>{symbol}</strong>}
          <b className="num">{priceText(last?.[4])}</b>
          {change === null ? null : (
            <span className="num pc-change">{change >= 0 ? '+' : '−'}{Math.abs(change).toFixed(2)}% <em>24 h</em></span>
          )}
        </div>
        <div className="seg" role="group" aria-label="Candle length">
          {FRAMES.map(f => (
            <button type="button" key={f} aria-pressed={f === frame} onClick={() => setFrame(f)}>{f}</button>
          ))}
        </div>
      </div>
      <div className="pc-legend num" aria-hidden>
        {bar ? (
          <>
            <span>{when(bar[0], frame)}</span>
            <span>O <b>{priceText(bar[1])}</b></span>
            <span>H <b>{priceText(bar[2])}</b></span>
            <span>L <b>{priceText(bar[3])}</b></span>
            <span>C <b>{priceText(bar[4])}</b></span>
            <span>Vol <b>{compact.format(bar[5])} {symbol}</b></span>
          </>
        ) : <span>{candles.error ? 'The market\'s candles cannot be read right now.' : 'Reading the market…'}</span>}
      </div>
      <div ref={holder} className={`pc-plot pc-${height}`} role="img" aria-label={`${symbol} candles of ${frame} with ${sides.length} orders of the falcons marked`} />
      <div className="pc-key">
        <span><i className="up" aria-hidden />{buys} bought</span>
        <span><i className="down" aria-hidden />{sides.length - buys} sold</span>
        {listed.length ? (
          <span className="pc-orders">
            {listed.slice(0, 4).map(o => (
              <Link key={o.tx} className="proof" href={`/proof/${o.tx}`}>{nameOf(o.falcon)} {o.side === 'buy' ? 'bought' : 'sold'}, proof</Link>
            ))}
            {listed.length > 4 ? <span>and {listed.length - 4} more</span> : null}
          </span>
        ) : <span>{sides.length ? 'Press a marked candle for the proof.' : 'No order in this window.'}</span>}
      </div>
      <p className="pc-source">Candles: {symbol}-USD on Coinbase, the real market. Orders: ours, on Stellar testnet.</p>
    </div>
  );
}
