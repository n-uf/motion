/**
 * One lane under the pointer beside a drawn rail: where a side's rail is drawn and an open column lies beside it, a
 * pointer in that column is in one lane, the column's, as `targets()` picks there (its gap; the new column's target holds
 * only its line). A new column's lane (`column:<side>:<column>`) is drawn over the box its drop lands at, which lies over
 * the open column as seen, but it is hit only on its line (its `hits`), so the two lanes no longer overlap there, down
 * the column's whole width and height nor at the corner the one-layout sweep samples (`./one-layout-sweep.test.ts`).
 *
 * The window is the sweep's: host scene B at 900, Findings just declared, Pages (the left rail's only tile) held. The
 * lines run down the open column from 2 px past the rail to 2 px short of its inner side. Known failures are pending by
 * name (`PENDING`): the file fails on a failure not listed and on a listed one that passes (take it off the list).
 */
import { describe, expect, it } from "vitest";
import { dockDrag, solve } from "../src";
import { sceneAt } from "./gives-way-last-scenes";

const state = sceneAt("B", 900, { declare: ["findings"] });
const previous = solve(sceneAt("B", 900));
const seen = solve(state, { previous });
const own = seen.items.pages!;
const regions = dockDrag(state, "pages", { endReach: 24, emptyLanes: "real", previous, grab: { x: own.rect.width / 2, y: own.rect.height / 2 } }).regions;
const rail = seen.rails.left!.rect;
const column = seen.edges["left-1"]!.rect;

/** Known failures, by line: `x <x> | lanes <the lanes under every point of it>`. */
const PENDING: readonly string[] = [];

const failures = new Set<string>();
let points = 0;
for (let x = rail.x + rail.width + 2; x < column.x + column.width; x += 20) {
  const seenHere = new Set<string>();
  for (let y = column.y + 1.37; y < column.y + column.height; y += 3) {
    points++;
    // (Under the pointer: inside one of the lane's `hits`, where it is hit; its `rect` is where it is drawn.)
    const over = regions.lanes.filter((l) => l.hits.some((r) => x >= r.x && x <= r.x + r.width && y >= r.y && y <= r.y + r.height));
    if (over.length !== 1) seenHere.add(over.map((l) => l.id).join("+"));
  }
  for (const k of seenHere) failures.add(`x ${x} | lanes ${k}`);
}

describe("one lane under the pointer in an open column beside a drawn rail", () => {
  it("the window is the one meant: a drawn left rail holding the held tile, an open column beside it", () => {
    expect([rail.width > 0, !!own.rail, column.x, seen.edges["left-1"]!.cross > 0]).toEqual([true, true, rail.x + rail.width, true]);
    expect(points).toBeGreaterThan(2000);
  });
  it("no line with two lanes but the pending ones, by name", () => {
    expect([...failures].filter((k) => !PENDING.includes(k))).toEqual([]);
  });
  it("every pending line still has two lanes (one that passes has flipped: take it off the list)", () => {
    expect(PENDING.filter((k) => !failures.has(k))).toEqual([]);
  });
});
