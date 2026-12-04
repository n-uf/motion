/**
 * The value shapes (src/shapes.ts) as a property, over seeded values of every shape (a number, a point, a rect, vectors
 * of 0 to 8 components):
 *
 * - **round trip:** a value's components written into a flat list and made back into a value of its layout give the
 *   same value, as a fresh plain one.
 * - **equality is component-wise:** a value equals its copy, and differs from the copy with any one component moved.
 */
import { describe, expect, it } from "vitest";
import { layoutOf, makeValue, shapeEquals, writeComponents, type Animatable } from "../src/shapes";

/** A seeded generator (mulberry32), so every run walks the same paths. */
function seeded(seed: number): () => number {
  let s = seed >>> 0;
  return (): number => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const pick = (next: () => number, n: number): number => Math.floor(next() * n);

/** A value of a shape the seed picks, each component its own number. */
function valueOf(next: () => number): Animatable {
  const n = (): number => Math.round((next() - 0.5) * 2000) / 8;
  switch (pick(next, 4)) {
    case 0:
      return n();
    case 1:
      return { x: n(), y: n() };
    case 2:
      return { x: n(), y: n(), width: n(), height: n() };
    default:
      return Array.from({ length: pick(next, 9) }, n);
  }
}

/** The value's components, flat. */
function componentsOf(value: Animatable): Float64Array {
  const out = new Float64Array(layoutOf(value).size);
  writeComponents(value, out);
  return out;
}

/** `value` with component `k` moved by 1. */
function moved(value: Animatable, k: number): Animatable {
  const c = componentsOf(value);
  c[k] = c[k]! + 1;
  return makeValue(layoutOf(value), c);
}

const SEEDS = 400;

describe("value shapes, as a property", () => {
  it("a value's components made back into its layout give the same value, fresh", () => {
    for (let seed = 1; seed <= SEEDS; seed++) {
      const value = valueOf(seeded(seed));
      const back = makeValue(layoutOf(value), componentsOf(value));
      expect(back, `seed ${seed}: round trip of ${JSON.stringify(value)}`).toEqual(value);
      if (typeof value === "object") expect(back === value, `seed ${seed}: a fresh value`).toBe(false);
    }
  });

  it("a value equals its copy and differs from it with any one component moved", () => {
    for (let seed = 1; seed <= SEEDS; seed++) {
      const value = valueOf(seeded(seed));
      const copy = makeValue(layoutOf(value), componentsOf(value));
      expect(shapeEquals(value, copy), `seed ${seed}: equals its copy ${JSON.stringify(value)}`).toBe(true);
      for (let k = 0; k < layoutOf(value).size; k++) {
        const other = moved(value, k);
        expect(shapeEquals(value, other), `seed ${seed}: differs with component ${k} moved`).toBe(false);
        expect(shapeEquals(other, value), `seed ${seed}: differs with component ${k} moved, either way round`).toBe(false);
      }
    }
  });
});
