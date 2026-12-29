/** Holds the live GameState. Only actions mutate it; they call touch() afterwards. */
export function createStore(state) {
  const subs = new Set();
  return {
    get: () => state,
    subscribe(fn) { subs.add(fn); return () => subs.delete(fn); },
    touch() {
      for (const fn of [...subs]) {
        try { fn(state); } catch (err) { console.error('store subscriber failed', err); }
      }
    },
  };
}
