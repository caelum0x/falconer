export const now = (): number => Math.floor(Date.now() / 1000);
export const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
export const json = (value: unknown): string =>
  JSON.stringify(value, (_k, v) =>
    typeof v === 'bigint' ? v.toString() : v instanceof Uint8Array ? Buffer.from(v).toString('hex') : v);
export const message = (error: unknown): string =>
  (error instanceof Error ? error.message : typeof error === 'string' ? error : json(error)).slice(0, 600);
export const log = (...parts: unknown[]): void => console.log(new Date().toISOString(), ...parts);

/** Runs a task again and again, never two at once; an error is logged and the next turn still happens. */
export function every(name: string, seconds: number, task: () => Promise<void>): void {
  const turn = async () => {
    try {
      await task();
    } catch (error) {
      log(`${name}: ${message(error)}`);
    }
    setTimeout(turn, seconds * 1000);
  };
  void turn();
}

export async function fetchJson(url: string, init?: RequestInit): Promise<any> {
  const response = await fetch(url, { ...init, signal: AbortSignal.timeout(20_000) });
  if (!response.ok) throw new Error(`${new URL(url).host} answered ${response.status}`);
  return response.json();
}
