/**
 * The aim order's own rules (`aimOrder`, `byLanding`), on hand-made places: the one row `targets()` tiles and `lanes()`
 * stretches its spots by. That the two give one order for every pointer of real windows is `./aim-order-one.test.ts`.
 */
import { describe, expect, it } from "vitest";
import { rect } from "@n-uf/placement";
import { aimOrder, byLanding, type AimPlace } from "../src/aim";

/** A place landing the item at `at`, `width` long; a range to `to` when given. */
const place = (at: number, width: number, more: Partial<AimPlace> & { to?: number } = {}): AimPlace => {
  const { to, ...rest } = more;
  return { first: rect(at, 0, width, 30), last: rect(to ?? at, 0, width, 30), home: false, beside: false, ...rest };
};
const middle = (p: AimPlace): number => p.first.width / 2;
const edge = { axis: "x" as const, band: [0, 1000] as const, slack: 20 };

describe("aimOrder", () => {
  it("cuts halfway across the gap between two facing landings, a range's facing its neighbors by its ends", () => {
    expect(aimOrder([place(0, 100), place(300, 100)], edge, middle)).toEqual([200]);
    expect(aimOrder([place(0, 100, { to: 200 }), place(500, 100)], edge, middle)).toEqual([400]);
    expect(aimOrder([place(0, 100)], edge, middle)).toEqual([]);
    expect(aimOrder([], edge, middle)).toEqual([]);
  });

  it("cuts two overlapping landings where the item is held, within the slack of their overlap", () => {
    const two = [place(100, 100), place(140, 100)];
    expect(aimOrder(two, edge, middle)).toEqual([170]);
    expect(aimOrder(two, edge, () => 0)).toEqual([120]);
    expect(aimOrder(two, { ...edge, slack: 0 }, () => 0)).toEqual([140]);
    // Which end of a place faces: the one before is held in its last landing, the one after in its first.
    const asked: string[] = [];
    aimOrder(two, edge, (p, end) => (asked.push(`${two.indexOf(p)} ${end}`), 50));
    expect([...new Set(asked)]).toEqual(["0 last", "1 first"]);
  });

  it("leaves a place nearer no pointer out of the cutting, so it has no stretch and moves no other cut; never the item's own", () => {
    // The middle one lies over both its neighbors' landings, held so that its cut after it (175) lies before the one
    // before it (275): its neighbors cut between themselves (200).
    const row = (home: boolean): AimPlace[] => [place(0, 300), place(50, 400, { home }), place(100, 300)];
    const held = (p: AimPlace, end: "first" | "last"): number => (p.first.width === 400 ? (end === "first" ? 400 : 0) : middle(p));
    expect(aimOrder([place(0, 300), place(100, 300)], edge, middle)).toEqual([200]);
    expect(aimOrder(row(false), edge, held)).toEqual([200, 200]);
    // Home stays in: its cuts are its own, kept in order.
    expect(aimOrder(row(true), edge, held)).toEqual([275, 275]);
  });

  it("keeps the cuts in order and inside the edge's band", () => {
    const cuts = aimOrder([place(-400, 100), place(-100, 100), place(1200, 100), place(1500, 100)], edge, middle);
    expect(cuts).toEqual([0, 600, 1000]);
  });

  it("cuts by the shared neighbor's middle on an edge cut by halves, whatever the grab", () => {
    const shared = () => rect(100, 0, 300, 30);
    const never = (): number => {
      throw new Error("the grab is not read by halves");
    };
    expect(aimOrder([place(0, 100), place(120, 100)], { ...edge, shared }, never)).toEqual([250]);
    // With no neighbor between them, by their landings, the item held by its middle.
    expect(aimOrder([place(0, 100), place(300, 100)], { ...edge, shared: () => undefined }, never)).toEqual([200]);
  });
});

describe("byLanding", () => {
  it("orders by the first landing's middle; at one landing home first, then the dock beside its own zone's neighbor", () => {
    const [far, plain, beside, home] = [place(50, 100), place(10, 100), place(10, 100, { beside: true }), place(10, 100, { home: true })];
    expect([far, plain, beside, home].sort((a, b) => byLanding("x", a, b))).toEqual([home, beside, plain, far]);
    expect(byLanding("x", home, home)).toBe(0);
  });
});
