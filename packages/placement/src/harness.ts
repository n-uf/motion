/**
 * What every conformance run shares: seeded numbers and a tally of checks per property. No test runner, no DOM.
 * @internal
 */

/** A property's checks in a run: how many ran, how many failed. */
export interface PropertyCount {
  readonly checked: number;
  readonly failed: number;
}

/** A small seeded generator (the library has no `Math.random`). */
export function seeded(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** One check: a property, whether it held, and why not. */
export type PropertyCheck<P extends string> = (property: P, ok: boolean, why: () => string) => void;

/**
 * A property run's tally: per property how many checks ran and failed, the first `limit` failures in words, and a
 * check for one case, its name leading each failure.
 */
export function propertyTally<P extends string>(properties: readonly P[], limit: number) {
  const counts = Object.fromEntries(properties.map((p) => [p, { checked: 0, failed: 0 }])) as Record<P, { checked: number; failed: number }>;
  const failures: string[] = [];
  const checkFor =
    (name: string): PropertyCheck<P> =>
    (p, ok, why) => {
      counts[p].checked++;
      if (ok) return;
      counts[p].failed++;
      if (failures.length < limit) failures.push(`${p}: ${name}: ${why()}`);
    };
  return { counts, failures, checkFor };
}

/** Structural equality of plain data: primitives, arrays, plain objects, Maps and Sets. */
export function sameData(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a !== "object" || typeof b !== "object" || a === null || b === null) return false;
  if (a instanceof Map || b instanceof Map) {
    if (!(a instanceof Map && b instanceof Map) || a.size !== b.size) return false;
    for (const [k, v] of a) if (!b.has(k) || !sameData(v, b.get(k))) return false;
    return true;
  }
  if (a instanceof Set || b instanceof Set) {
    if (!(a instanceof Set && b instanceof Set) || a.size !== b.size) return false;
    for (const v of a) if (!b.has(v)) return false;
    return true;
  }
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const ka = Object.keys(a).filter((k) => (a as Record<string, unknown>)[k] !== undefined);
  const kb = Object.keys(b).filter((k) => (b as Record<string, unknown>)[k] !== undefined);
  if (ka.length !== kb.length) return false;
  return ka.every((k) => sameData((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k]));
}

/** A deep copy of plain data (arrays, plain objects, Maps, Sets), to prove a drag left what it was given alone. */
export function copy<V>(v: V): V {
  if (typeof v !== "object" || v === null) return v;
  if (v instanceof Map) return new Map([...v].map(([k, x]) => [k, copy(x)])) as V;
  if (v instanceof Set) return new Set([...v].map(copy)) as V;
  if (Array.isArray(v)) return v.map(copy) as V;
  return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, copy(x)])) as V;
}
