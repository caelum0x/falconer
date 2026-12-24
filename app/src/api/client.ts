export class ApiError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}
/** Engine down (not started, or a static copy of the app) is told apart from an answer that is an error. */
export const isOffline = (e: unknown) => e instanceof ApiError && (e.status === 0 || e.status >= 500);

export async function api<T>(path: string, init?: {method?: 'POST'; body?: unknown}): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, {
      method: init?.method ?? 'GET',
      headers: init?.body ? {'content-type': 'application/json'} : undefined,
      body: init?.body ? JSON.stringify(init.body) : undefined,
    });
  } catch {
    throw new ApiError('The engine is not answering.', 0);
  }
  const json = (await response.json().catch(() => null)) as {ok?: boolean; data?: T; error?: unknown} | null;
  // Anything without the envelope is not our engine (another program on its port, a static host).
  if (typeof json?.ok !== 'boolean') throw new ApiError('The engine is not answering.', 0);
  if (!json.ok) {
    const error = json.error as {message?: string} | string | undefined;
    throw new ApiError((typeof error === 'string' ? error : error?.message) ?? 'The engine refused.', response.status);
  }
  return json.data as T;
}
