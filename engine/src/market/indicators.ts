export const mean = (xs: number[]): number => xs.reduce((a, b) => a + b, 0) / xs.length;
export const deviation = (xs: number[]): number => {
  const m = mean(xs);
  return Math.sqrt(mean(xs.map((x) => (x - m) ** 2)));
};
export const ema = (xs: number[], span: number): number => {
  const k = 2 / (span + 1);
  return xs.reduce((prev, x) => prev + k * (x - prev), xs[0]);
};
export const change = (xs: number[], back: number): number => xs[xs.length - 1] / xs[xs.length - 1 - back] - 1;
export const pct = (x: number): string => `${x >= 0 ? '+' : ''}${(x * 100).toFixed(2)}%`;
/** Every n-th close counted from the end, so the last bar is always included. */
export const sample = (xs: number[], n: number): number[] => xs.filter((_, i) => (xs.length - 1 - i) % n === 0);
