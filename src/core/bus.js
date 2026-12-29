/** Tiny synchronous event bus. Listening to '*' receives (name, payload) for every event. */
export function createBus() {
  /** @type {Map<string, Set<Function>>} */
  const handlers = new Map();
  const on = (name, fn) => {
    if (!handlers.has(name)) handlers.set(name, new Set());
    handlers.get(name).add(fn);
    return () => handlers.get(name).delete(fn);
  };
  const once = (name, fn) => {
    const off = on(name, (payload) => { off(); fn(payload); });
    return off;
  };
  const call = (fn, args, name) => {
    // One broken listener must not stop the others or abort a game action half way.
    try { fn(...args); } catch (err) { console.error(`listener for "${name}" failed`, err); }
  };
  const emit = (name, payload = {}) => {
    for (const fn of [...(handlers.get(name) ?? [])]) call(fn, [payload], name);
    for (const fn of [...(handlers.get('*') ?? [])]) call(fn, [name, payload], name);
  };
  return { on, once, emit };
}
