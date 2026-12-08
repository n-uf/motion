/**
 * A toolbar brought to an empty bar, in Outline (the window drawn at rest), with the near guides: the scene a host
 * reported as "the drag hands no marks over". The bar is empty, so its one place is its whole free stretch, one sliding
 * spot (`<bar>/start/^|$@slide`), and every mark of the bar (its box and the box's cut pieces) is that place. The place
 * the pointer holds is drawn as its landing, not also as a guide (`guides`, `src/guide-places.ts`): so the near guides
 * are none here, and that is the rule, not a match that drops too much. Pinned here: which marks leave, and that only
 * they do (the property over every window is clause 5 of `guides-home-once.test.ts`).
 */
import { describe, expect, it } from "vitest";
import type { Point } from "@n-uf/placement";
import { dockDrag, solve, type DockGuideRef } from "../src";
import { placeKeys, placeOf } from "../src/guide-places";
import { modelOver } from "./landing-model";
import { windows } from "./lift-windows";

const BAR = "bar:top";

function scene() {
  const w = windows().find((x) => x.name === "kit: window 1, columns both sides")!;
  const drag = dockDrag(w.state, w.dragged, { ...w.options, previous: solve(w.state) });
  const lane = drag.regions.lanes.find((l) => l.id === BAR)!;
  const own = solve(w.state).items[w.dragged]!.rect;
  return { w, drag, lane, from: { x: own.x + own.width / 2, y: own.y + own.height / 2 } };
}

/** Lifts at `from`, glides to the stage's middle, then to `to` at 8 px a frame, and rests 600 ms; the last frame. */
function bringTo(drag: ReturnType<typeof scene>["drag"], level: "near" | "all", from: Point, mid: Point, to: Point) {
  const m = modelOver(drag, { preview: { mode: "outline", placeGuides: level } });
  let t = 1000;
  let f = m.update(from, t);
  for (const [a, b] of [
    [from, mid],
    [mid, to],
  ] as const) {
    const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 8));
    for (let i = 1; i <= n; i++) f = m.update({ x: a.x + ((b.x - a.x) * i) / n, y: a.y + ((b.y - a.y) * i) / n }, (t += 16));
  }
  for (let i = 0; i < 38; i++) f = m.update(to, (t += 16));
  return f;
}

describe("a toolbar brought to an empty bar, Outline", () => {
  const { w, drag, lane, from } = scene();
  const { width, height } = w.state.stage;
  const mid = { x: width / 2, y: height / 2 };
  const to = { x: lane.rect.x + lane.rect.width * 0.3, y: lane.rect.y + lane.rect.height / 2 };

  it("holds the bar's one place, its whole free stretch: a sliding spot", () => {
    const f = bringTo(drag, "near", from, mid, to);
    expect(f.held?.kind === "spot" ? [f.held.lane, f.held.spot] : f.held).toEqual([BAR, `${BAR}/start/^|$@slide`]);
    expect(lane.spots.map((s) => s.id), "the empty bar has that one spot").toEqual([`${BAR}/start/^|$@slide`]);
  });

  it("near: no guide, as every mark of the bar is the held place's; the marks that leave are exactly those", () => {
    const f = bringTo(drag, "near", from, mid, to);
    expect(f.named.map((g) => g.lane), "near names the bar alone").toEqual([BAR]);
    expect(f.guides, "the near guides").toEqual([]);
    // The same frame with the bar named by home (home keeps every mark): what the held place's rule took away.
    const home = drag.home!;
    const named: DockGuideRef[] = f.named.map((g) => ({ ...g, held: { kind: "spot", spot: home.spot, point: to } }));
    const all = drag.guides({ held: f.held, room: f.room, guides: named });
    expect(all.length, "the bar's marks as drawn, the held place's rule aside").toBeGreaterThan(0);
    const keys = f.held?.kind === "spot" ? placeKeys(f.held.spot, BAR) : [];
    expect(all.filter((m) => !keys.includes(placeOf(m.id, m.lane))).map((m) => m.id), "a mark of another place").toEqual([]);
  });

  it("all: the other lanes' guides stay, and none of them is the held place's", () => {
    const f = bringTo(drag, "all", from, mid, to);
    expect(f.held?.kind === "spot" && f.held.spot).toBe(`${BAR}/start/^|$@slide`);
    expect(f.guides.length, "the other lanes' guides").toBeGreaterThan(0);
    expect(f.guides.filter((g) => g.lane === BAR).map((g) => g.id), "the bar's").toEqual([]);
  });
});
