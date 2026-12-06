/**
 * One lane under the pointer beside a drawn rail: where a side's rail is drawn and an open column lies beside it, a
 * pointer in that column is in one lane, the column's, as `targets()` picks there (its gap; the new column's target holds
 * only its line). Today a new column's lane (`column:<side>:<column>`) is the hull of its line and the box its drop lands
 * at, and that box lies over the open column as seen, so the two lanes overlap down the column's whole width and height,
 * not only at the corner the one-layout sweep samples (`./one-layout-sweep.test.ts`, its pending runs at x 34 and 38).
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
const PENDING: readonly string[] = [
  "x 34 | lanes left-1+column:left:left-1",
  "x 54 | lanes left-1+column:left:left-1",
  "x 74 | lanes left-1+column:left:left-1",
  "x 94 | lanes left-1+column:left:left-1",
  "x 114 | lanes left-1+column:left:left-1",
  "x 134 | lanes left-1+column:left:left-1",
  "x 154 | lanes left-1+column:left:left-1",
  "x 174 | lanes left-1+column:left:left-1",
  "x 194 | lanes left-1+column:left:left-1",
  "x 214 | lanes left-1+column:left:left-1",
  "x 234 | lanes left-1+column:left:left-1",
];

const failures = new Set<string>();
let points = 0;
for (let x = rail.x + rail.width + 2; x < column.x + column.width; x += 20) {
  const seenHere = new Set<string>();
  for (let y = column.y + 1.37; y < column.y + column.height; y += 3) {
    points++;
    const over = regions.lanes.filter((l) => x >= l.rect.x && x <= l.rect.x + l.rect.width && y >= l.rect.y && y <= l.rect.y + l.rect.height);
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
