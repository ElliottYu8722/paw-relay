import { emptyHub, normalizeHub, type HubState } from "./engine.ts";

export interface HubStore {
  transact<T extends { state: HubState }>(fn: (state: HubState) => T | Promise<T>): Promise<T>;
}

export function memoryStore(seed?: HubState, persist?: (state: HubState) => void): HubStore {
  let state = normalizeHub(seed);
  let tail: Promise<void> = Promise.resolve();
  return {
    transact<T extends { state: HubState }>(fn: (current: HubState) => T | Promise<T>) {
      const run = tail.then(async () => {
        const result = await fn(structuredClone(state));
        state = normalizeHub(result.state);
        persist?.(state);
        return result;
      });
      tail = run.then(
        () => undefined,
        () => undefined
      );
      return run;
    },
  };
}

export function emptyStore(): HubStore {
  return memoryStore(emptyHub());
}
