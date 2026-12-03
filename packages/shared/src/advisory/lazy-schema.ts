/**
 * A zod schema built on first use. The advisory wire schemas are many and the account Worker imports them all, so building them at
 * module load counted against Cloudflare's startup CPU limit (error 10021) for routes that may never run. `lazySchema(build)`
 * returns a stand-in typed as the schema itself: the first property read, method call or reflection builds it once, and every
 * later access goes to that one built schema. Methods are bound to the built schema, so `.nullable()`, `.extend()`, `.pick()` and
 * nesting inside another schema behave exactly as on the eager schema.
 */
export function lazySchema<T extends object>(build: () => T): T {
  let built: T | undefined;
  const real = (): T => {
    built ??= build();
    return built;
  };
  const bound = new Map<PropertyKey, { source: unknown; fn: unknown }>();
  // The stand-in's own target stays empty; a non-configurable property of the built schema is mirrored onto it when reflected,
  // which the Proxy invariants require.
  const shell = {} as T;
  return new Proxy(shell, {
    get(_shell, key) {
      const target = real();
      const value: unknown = Reflect.get(target, key, target);
      if (typeof value !== 'function') return value;
      const cached = bound.get(key);
      if (cached?.source === value) return cached.fn;
      const fn = (value as (...args: unknown[]) => unknown).bind(target);
      bound.set(key, { source: value, fn });
      return fn;
    },
    set: (_shell, key, value) => Reflect.set(real(), key, value),
    has: (_shell, key) => Reflect.has(real(), key),
    ownKeys: (_shell) => Reflect.ownKeys(real()),
    getOwnPropertyDescriptor(_shell, key) {
      const desc = Reflect.getOwnPropertyDescriptor(real(), key);
      if (desc && !desc.configurable && !Reflect.getOwnPropertyDescriptor(shell, key)) {
        Object.defineProperty(shell, key, desc);
      }
      return desc;
    },
    defineProperty(_shell, key, desc) {
      const target = real();
      if (!Reflect.defineProperty(target, key, desc)) return false;
      // A non-configurable definition must exist on the Proxy target too, or the invariant check throws a TypeError.
      const actual = Reflect.getOwnPropertyDescriptor(target, key);
      if (actual && !actual.configurable && !Reflect.getOwnPropertyDescriptor(shell, key)) {
        Object.defineProperty(shell, key, actual);
      }
      return true;
    },
    deleteProperty: (_shell, key) => Reflect.deleteProperty(real(), key),
    getPrototypeOf: (_shell) => Reflect.getPrototypeOf(real()),
  });
}
