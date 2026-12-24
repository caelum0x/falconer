import {useCallback, useEffect, useRef, useState} from 'react';
import {api} from './client';

export interface Resource<T> {
  data: T | null;
  error: Error | null;
  loading: boolean;
  reload: () => Promise<void>;
}

/** Loads a JSON resource, keeps the last good answer while refreshing, and reloads when the engine says something happened. */
export function useResource<T>(path: string | null, refreshMs = 30_000): Resource<T> {
  const [state, setState] = useState<{data: T | null; error: Error | null; loading: boolean; path: string | null}>(
    {data: null, error: null, loading: path !== null, path},
  );
  const current = useRef(path);
  current.current = path;

  const reload = useCallback(async () => {
    if (!path) return;
    try {
      const data = await api<T>(path);
      if (current.current === path) setState({data, error: null, loading: false, path});
    } catch (error) {
      if (current.current === path)
        setState(s => ({data: s.path === path ? s.data : null, error: error as Error, loading: false, path}));
    }
  }, [path]);

  useEffect(() => {
    void reload();
    const timer = window.setInterval(() => {
      if (!document.hidden) void reload();
    }, refreshMs);
    const off = onEngineEvent(() => void reload());
    return () => {
      window.clearInterval(timer);
      off();
    };
  }, [reload, refreshMs]);

  const fresh = state.path === path;
  return {data: fresh ? state.data : null, error: fresh ? state.error : null, loading: fresh ? state.loading : true, reload};
}

const EVENT_KINDS = ['price', 'decision', 'flight', 'refusal', 'trip'] as const;
const subscribers = new Set<() => void>();
let source: EventSource | null = null;
let pending = 0;

/** One shared SSE connection; bursts are folded into one reload a second. */
function onEngineEvent(fn: () => void) {
  subscribers.add(fn);
  if (!source && typeof EventSource !== 'undefined') {
    source = new EventSource('/api/events');
    const notify = () => {
      if (pending) return;
      pending = window.setTimeout(() => {
        pending = 0;
        for (const s of subscribers) s();
      }, 1000);
    };
    source.onmessage = notify;
    for (const kind of EVENT_KINDS) source.addEventListener(kind, notify);
  }
  return () => {
    subscribers.delete(fn);
    if (subscribers.size === 0 && source) {
      source.close();
      source = null;
    }
  };
}

export function useNow(everyMs = 1000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), everyMs);
    return () => window.clearInterval(timer);
  }, [everyMs]);
  return now;
}
