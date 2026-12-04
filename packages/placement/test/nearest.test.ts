/** Root geometry: a point's distance to a rect and the nearest rect within a reach. */
import { describe, expect, it } from "vitest";
import { EPS, contains, distance, nearestWithin, type Point, type Rect } from "../index";
import { seeded } from "./stack-fixture";

const r = (x: number, y: number, width: number, height: number): Rect => ({ x, y, width, height });
const at = (x: number, y: number): Point => ({ x, y });

/** The distance written out per axis, independent of `clamp`: the gap past each side, 0 inside. */
const oracleDistance = (q: Rect, p: Point): number => {
  const w = Math.max(0, q.width);
  const h = Math.max(0, q.height);
  return Math.hypot(Math.max(q.x - p.x, 0, p.x - q.x - w), Math.max(q.y - p.y, 0, p.y - q.y - h));
};

/** A brute-force pick over a list: the least distance, then the first within EPS of it, null past the reach. */
const oracleNearest = <K>(entries: readonly (readonly [K, Rect])[], p: Point, reach: number): K | null => {
  const limit = reach > 0 ? reach : 0;
  const ds = entries.map(([k, q]) => [k, oracleDistance(q, p)] as const);
  const least = Math.min(...ds.map(([, d]) => d).filter((d) => !Number.isNaN(d)));
  if (!(least <= limit + EPS)) return null;
  return ds.find(([, d]) => d <= least + EPS)?.[0] ?? null;
};

/** A seeded Fisher-Yates shuffle. */
const shuffle = <T>(xs: readonly T[], rand: () => number): T[] => {
  const out = [...xs];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
};

/** Rects on a coarse grid (so touching edges and equal distances happen), some thin, a few with a negative side. */
const randomRects = (rand: () => number, n: number): [string, Rect][] =>
  Array.from({ length: n }, (_, i) => {
    const thin = rand() < 0.3;
    const width = thin ? 14 : Math.round(rand() * 8) * 10;
    const height = thin ? Math.round(rand() * 6) * 10 : Math.round(rand() * 8) * 10;
    const flip = rand() < 0.05 ? -1 : 1;
    return [`k${i}`, r(Math.round(rand() * 40) * 10, Math.round(rand() * 40) * 10, flip * width, height)];
  });

const randomPoint = (rand: () => number): Point => at(Math.round(rand() * 900) / 2 - 20, Math.round(rand() * 900) / 2 - 20);
const randomReach = (rand: () => number): number => [-5, 0, 7.5, 15, 40, Number.POSITIVE_INFINITY][Math.floor(rand() * 6)]!;

describe("distance", () => {
  it("is 0 inside and on the edge, the straight line outside", () => {
    const q = r(10, 20, 30, 40);
    expect(distance(q, at(25, 30))).toBe(0);
    expect(distance(q, at(10, 60))).toBe(0);
    expect(distance(q, at(0, 30))).toBe(10);
    expect(distance(q, at(43, 64))).toBe(5);
  });

  it("keeps the top-left corner of a negative size, and gives NaN for a NaN", () => {
    expect(distance(r(10, 10, -4, 10), at(10, 15))).toBe(0);
    expect(distance(r(10, 10, -4, 10), at(6, 15))).toBe(4);
    expect(distance(r(10, 10, 0, 10), at(13, 15))).toBe(3);
    expect(distance(r(Number.NaN, 0, 10, 10), at(1, 1))).toBeNaN();
    expect(distance(r(0, 0, 10, 10), at(1, Number.NaN))).toBeNaN();
  });

  it("matches the per-axis oracle, is never negative, and no point of the rect is nearer", () => {
    const rand = seeded(1);
    for (let i = 0; i < 2000; i++) {
      const [, q] = randomRects(rand, 1)[0]!;
      const p = randomPoint(rand);
      const d = distance(q!, p);
      expect(d).toBeGreaterThanOrEqual(0);
      expect(Math.abs(d - oracleDistance(q!, p))).toBeLessThanOrEqual(1e-9);
      if (i % 20 === 0) {
        const w = Math.max(0, q!.width);
        const h = Math.max(0, q!.height);
        for (let a = 0; a <= 8; a++)
          for (let b = 0; b <= 8; b++) expect(Math.hypot(p.x - (q!.x + (w * a) / 8), p.y - (q!.y + (h * b) / 8))).toBeGreaterThanOrEqual(d - 1e-9);
      }
    }
  });

  it("agrees with contains up to its tolerance, for non-negative sizes", () => {
    // `contains` grants EPS per axis and `distance` is a straight line, so near a corner they part by up to sqrt 2:
    // within EPS of the rect is always contained, and a contained point is within EPS * sqrt 2.
    const rand = seeded(7);
    const offsets = [-2 * EPS, -EPS, -0.7 * EPS, -0.5 * EPS, 0, 0.5 * EPS, 0.7 * EPS, EPS, 2 * EPS, 0.5, 3];
    const pickOffset = (): number => offsets[Math.floor(rand() * offsets.length)]!;
    let near = 0;
    for (let i = 0; i < 4000; i++) {
      const q = r(Math.round(rand() * 20), Math.round(rand() * 20), Math.round(rand() * 10), Math.round(rand() * 10));
      const ax = rand() < 0.5 ? q.x : q.x + q.width;
      const ay = rand() < 0.5 ? q.y : q.y + q.height;
      const p = at(rand() < 0.3 ? q.x + rand() * q.width : ax + (ax === q.x ? -1 : 1) * pickOffset(), rand() < 0.3 ? q.y + rand() * q.height : ay + (ay === q.y ? -1 : 1) * pickOffset());
      const d = distance(q, p);
      if (d > 0 && d <= 2 * EPS) near++;
      if (d <= EPS) expect(contains(q, p)).toBe(true);
      if (contains(q, p)) expect(d).toBeLessThanOrEqual(EPS * Math.SQRT2 + 1e-12);
    }
    expect(near).toBeGreaterThan(100);
    expect(contains(r(0, 0, 10, 10), at(-EPS, -EPS))).toBe(true);
    expect(distance(r(0, 0, 10, 10), at(-EPS, -EPS))).toBeCloseTo(EPS * Math.SQRT2, 12);
  });
});

describe("nearestWithin", () => {
  const rail = new Map<string, Rect>([
    ["a", r(0, 0, 14, 100)],
    ["b", r(0, 100, 14, 100)],
  ]);

  it("counts edges and the exact reach in, and a hair past it out", () => {
    expect(nearestWithin(rail, at(14, 50), 0)).toBe("a");
    expect(nearestWithin(rail, at(29, 50), 15)).toBe("a");
    expect(nearestWithin(rail, at(29.01, 50), 15)).toBeNull();
    expect(nearestWithin(rail, at(7, 215), 15)).toBe("b");
    expect(nearestWithin(rail, at(7, -15), 15)).toBe("a");
  });

  it("gives a tie between touching segments to the first in the map's order", () => {
    expect(nearestWithin(rail, at(20, 100), 15)).toBe("a");
    expect(nearestWithin(new Map([["b", rail.get("b")!], ["a", rail.get("a")!]]), at(20, 100), 15)).toBe("b");
  });

  it("finds the least first, so a chain of near-equal distances does not walk past it", () => {
    // 1.2e-6, 0.6e-6 and 0 away: a running "nearer by more than EPS" would end on "near"; the rule gives "mid".
    const chain = new Map<string, Rect>([
      ["far", r(10 + 1.2e-6, 0, 10, 10)],
      ["mid", r(10 + 0.6e-6, 0, 10, 10)],
      ["near", r(10, 0, 10, 10)],
    ]);
    expect(nearestWithin(chain, at(10, 5), 0)).toBe("mid");
  });

  it("handles empty input, odd reaches and non-finite input", () => {
    expect(nearestWithin(new Map<string, Rect>(), at(0, 0), 100)).toBeNull();
    expect(nearestWithin(rail, at(20, 50), -5)).toBeNull();
    expect(nearestWithin(rail, at(7, 50), -5)).toBe("a");
    expect(nearestWithin(rail, at(20, 50), Number.NaN)).toBeNull();
    expect(nearestWithin(rail, at(7, 150), Number.NaN)).toBe("b");
    expect(nearestWithin(rail, at(5000, 190), Number.POSITIVE_INFINITY)).toBe("b");
    expect(nearestWithin(rail, at(Number.POSITIVE_INFINITY, 50), Number.POSITIVE_INFINITY)).toBeNull();
    expect(nearestWithin(rail, at(Number.NEGATIVE_INFINITY, 50), 15)).toBeNull();
    expect(nearestWithin(rail, at(Number.NaN, 50), 15)).toBeNull();
    const withNaN = new Map<string, Rect>([["bad", r(Number.NaN, 0, 14, 100)], ...rail]);
    expect(nearestWithin(withNaN, at(7, 50), 15)).toBe("a");
    expect(nearestWithin(new Map([["bad", r(0, Number.NaN, 1, 1)]]), at(0, 0), Number.POSITIVE_INFINITY)).toBeNull();
  });

  it("picks a zero-width rail and a negative width at its x", () => {
    expect(nearestWithin(new Map([["line", r(50, 0, 0, 100)]]), at(60, 40), 15)).toBe("line");
    expect(nearestWithin(new Map([["flip", r(50, 0, -20, 100)]]), at(40, 40), 15)).toBe("flip");
    expect(nearestWithin(new Map([["flip", r(50, 0, -20, 100)]]), at(34, 40), 15)).toBeNull();
  });

  it("agrees with a brute-force nearest, stays within the reach, and leaves nothing closer", () => {
    const rand = seeded(2);
    for (let i = 0; i < 1500; i++) {
      const entries = randomRects(rand, 1 + Math.floor(rand() * 8));
      const rects = new Map(entries);
      const p = randomPoint(rand);
      const reach = randomReach(rand);
      const got = nearestWithin(rects, p, reach);
      expect(got).toBe(oracleNearest(entries, p, reach));
      if (got === null) {
        for (const [, q] of entries) expect(distance(q, p)).toBeGreaterThan(Math.max(reach, 0) + EPS);
      } else {
        const d = distance(rects.get(got)!, p);
        expect(d).toBeLessThanOrEqual(Math.max(reach, 0) + EPS);
        for (const [, q] of entries) expect(distance(q, p)).toBeGreaterThanOrEqual(d - EPS);
      }
    }
  });

  it("gives a point strictly inside a rect a rect that holds it, whatever the reach", () => {
    const rand = seeded(3);
    for (let i = 0; i < 1500; i++) {
      const entries = randomRects(rand, 1 + Math.floor(rand() * 8));
      const holders = entries.filter(([, q]) => q.width > 2 && q.height > 2);
      if (holders.length === 0) continue;
      const [, q] = holders[Math.floor(rand() * holders.length)]!;
      const p = at(q.x + 1 + rand() * (q.width - 2), q.y + 1 + rand() * (q.height - 2));
      const got = nearestWithin(new Map(entries), p, randomReach(rand));
      expect(got).not.toBeNull();
      const hit = new Map(entries).get(got!)!;
      expect(distance(hit, p)).toBe(0);
      expect(contains(hit, p)).toBe(true);
    }
  });

  it("gives the same distance in any order, and the first at the least distance in the given order", () => {
    const rand = seeded(4);
    for (let i = 0; i < 1000; i++) {
      const entries = randomRects(rand, 2 + Math.floor(rand() * 7));
      const p = randomPoint(rand);
      const reach = randomReach(rand);
      const base = nearestWithin(new Map(entries), p, reach);
      const shuffled = shuffle(entries, rand);
      const map = new Map(shuffled);
      const got = nearestWithin(map, p, reach);
      if (base === null) {
        expect(got).toBeNull();
        continue;
      }
      const d = distance(map.get(got!)!, p);
      expect(Math.abs(d - distance(new Map(entries).get(base)!, p))).toBeLessThanOrEqual(EPS);
      const least = Math.min(...shuffled.map(([, q]) => distance(q, p)));
      expect(got).toBe(shuffled.find(([, q]) => distance(q, p) <= least + EPS)![0]);
    }
  });

  it("only gains as the reach grows", () => {
    const rand = seeded(5);
    for (let i = 0; i < 1500; i++) {
      const rects = new Map(randomRects(rand, 1 + Math.floor(rand() * 8)));
      const p = randomPoint(rand);
      const r1 = rand() * 40 - 5;
      const r2 = r1 + rand() * 40;
      const small = nearestWithin(rects, p, r1);
      if (small === null) continue;
      const large = nearestWithin(rects, p, r2);
      expect(large).not.toBeNull();
      expect(distance(rects.get(large!)!, p)).toBeLessThanOrEqual(distance(rects.get(small)!, p));
    }
  });
});
