"use client";

import { useCallback, useEffect, useRef, useState } from "react";

export function useCloudPoll<T>(enabled: boolean, depsKey: string, load: () => Promise<T>) {
  const loadRef = useRef(load);
  loadRef.current = load;
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const refresh = useCallback(async () => {
    if (!enabled) return;
    setLoading(true);
    try {
      const next = await loadRef.current();
      setData(next);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "雲端暫時連不上");
    } finally {
      setLoading(false);
    }
  }, [enabled]);

  useEffect(() => {
    setData(null);
    setError(null);
    if (!enabled) return;
    let stop = false;
    const tick = () => {
      if (typeof document !== "undefined" && document.hidden) return;
      void loadRef.current()
        .then((next) => {
          if (!stop) {
            setData(next);
            setError(null);
          }
        })
        .catch((err: unknown) => {
          if (!stop) setError(err instanceof Error ? err.message : "雲端暫時連不上");
        });
    };
    const onVisibility = () => {
      if (typeof document !== "undefined" && !document.hidden) tick();
    };
    tick();
    const timer = setInterval(tick, 8000);
    if (typeof document !== "undefined") {
      document.addEventListener("visibilitychange", onVisibility);
    }
    return () => {
      stop = true;
      clearInterval(timer);
      if (typeof document !== "undefined") {
        document.removeEventListener("visibilitychange", onVisibility);
      }
    };
  }, [enabled, depsKey]);

  return { data, error, loading, refresh };
}
