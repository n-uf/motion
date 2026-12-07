/**
 * What the property "An empty side docks as in 26.12.13" (`./empty-side.test.ts`) reads of a drag, for any build of the
 * package (`lib`: this checkout's `../src`, or 26.12.13's in `scripts/empty-side/record.mjs`) and the landing model, so
 * the property and its baseline (`fixtures/empty-side-base.json`) read it the same way.
 *
 * - The windows: every window of "A new column's lane is hit on its line" (`./new-column-hit-windows`) and host-shaped
 *   windows where a side shows no column (its column's panels all closed, with and without the rail showing them; no
 *   column at all; the held panel floated out of its side), each kept where a side shows no column.
 * - An empty side's box: where a side's one line (`column:<side>:$`, no column seen beside it) is drawn, its lane's
 *   `rect` in this checkout, joined with the side's rail rect where the rail lies across it. The probe points and the
 *   box come from this checkout on both sides, so both sides probe the same points.
 * - A release at each probe point: a fast move there from the press point, a rest of 200 ms, then the release.
 * - The rail passes: a slow rest on the middle of the rail, and a slow pass across it from the box's inner side.
 */
import type { Point, Rect } from "@n-uf/placement";
import * as here from "../src";
import { columnLineOf } from "../src/targets/virtual";
import { FLUSH, INSET, kitState, type KitShape } from "./kit-window";
import { hitWindows, type HitWindow } from "./new-column-hit-windows";
import { fmt, type Create, type Lib } from "./new-column-hit-measure";
import type { DockState } from "../src";

type Drag = ReturnType<Lib["dockDrag"]>;
type Pressed = { readonly drag: Drag; readonly options: object; readonly press: Point };

/** An empty side of a window: its stage side, its box, the rail rect across it (if any), and the line's target id. */
export interface EmptySide {
  readonly side: "left" | "right";
  readonly line: string;
  readonly box: Rect;
  readonly rail: Rect | null;
}

/**
 * The host-shaped windows where a side shows no column: flush and inset, 1000 and 1280 px wide, with and without a rail
 * drop strip, each panel of the left column held: the right column's one panel closed (with and without
 * `railShowsClosed`, which shows it as a column drawn as a rail: no empty side then), no right column, the right column
 * folded into its rail by hand (its panel a tile there, or closed); and the held panel floated, its side's column empty
 * or holding a closed panel.
 */
export function emptySideHostWindows(): HitWindow[] {
  const out: HitWindow[] = [];
  const closed = (s: DockState, id: string): DockState => ({ ...s, items: { ...s.items, [id]: { ...s.items[id]!, closed: true } } });
  for (const [shape, k] of [
    ["flush", FLUSH],
    ["inset", INSET],
  ] as [string, KitShape][])
    for (const W of [1000, 1280]) {
      const at = `${shape} host at ${W}`;
      for (const strip of [false, true]) {
        const kit = (o: Parameters<typeof kitState>[1]): DockState => ({ ...kitState(k, { W, H: 800, ...o }), ...(strip ? { railDrop: { panel: { railStripWidth: 32 } } } : {}) });
        const add = (name: string, state: DockState, dragged: string): void =>
          void out.push({ group: "host", name: `${at}${strip ? ", rail strip" : ""}, ${name}, ${dragged}`, state, dragged, options: {}, previous: here.solve(state) });
        for (const shows of [false, true]) {
          const s = closed(kit({}), "findings");
          const state = shows ? { ...s, edges: s.edges.map((e) => (e.id === "right-0" ? { ...e, railShowsClosed: true } : e)) } : s;
          for (const p of ["pages", "notes"]) add(`right column closed${shows ? ", rail shows it" : ""}`, state, p);
        }
        for (const p of ["pages", "notes"]) add("no right column", kit({ right: [] }), p);
        // The right column folded into its rail by hand: its panel a tile there (a drawn rail), or closed (a rail with no tile).
        const folded = (s: DockState): DockState => ({ ...s, items: { ...s.items, findings: { ...s.items.findings!, from: 2 } } });
        for (const p of ["pages", "notes"]) add("right column folded", folded(kit({})), p);
        for (const p of ["pages", "notes"]) add("right column folded, closed", closed(folded(kit({})), "findings"), p);
        const float = (s: DockState): DockState => ({ ...s, floats: [{ id: "pages", rect: { x: W / 2 - 150, y: 200, width: 300, height: 440 } }] });
        add("held panel floated, its side empty", float(kit({ left: [] })), "pages");
        add("held panel floated, its side's panel closed", float(closed(kit({ left: [["notes"]] }), "notes")), "pages");
      }
    }
  return out;
}

/** The press: the item's middle, as placed (docked or floating); null for an item not drawn. */
export function pressOf(lib: Lib, w: HitWindow): Pressed | null {
  const own = lib.solve(w.state, { previous: w.previous }).items[w.dragged];
  if (!own || own.inMenu || own.rect.width <= 0 || own.rect.height <= 0) return null;
  const grab = { x: own.rect.width / 2, y: own.rect.height / 2 };
  const options = { ...w.options, previous: w.previous, grab };
  return { drag: lib.dockDrag(w.state, w.dragged, options), options, press: { x: own.rect.x + grab.x, y: own.rect.y + grab.y } };
}

/** The empty sides of a window, read in this checkout: where a side's one line is offered. */
export function emptySidesOf(w: HitWindow): EmptySide[] {
  const d = pressOf(here, w);
  if (!d) return [];
  const seen = here.solve(w.state, { previous: w.previous });
  const out: EmptySide[] = [];
  for (const l of d.drag.regions.lanes) {
    const s = l.spots.find((x) => x.target.place.kind === "column" && columnLineOf(x.target.place)?.column === null);
    if (!s) continue;
    const side = (s.target.place as { side: "left" | "right" }).side;
    // The rail: where it is drawn, else where it would lie (`railPlaces`: where a drop into it lands).
    const r = seen.rails[side]?.rect ?? seen.railPlaces[side];
    const across = r && r.width > 0.5 && r.height > 0.5 && r.y < l.rect.y + l.rect.height && l.rect.y < r.y + r.height ? r : null;
    const box = across ? hull(l.rect, { x: across.x, y: l.rect.y, width: across.width, height: l.rect.height }) : l.rect;
    out.push({ side, line: s.target.id, box, rail: across });
  }
  return out;
}

/** Every window of the property: the new-column windows and the host-shaped ones, kept where a side shows no column. */
export function emptySideWindows(): { readonly w: HitWindow; readonly sides: readonly EmptySide[] }[] {
  return [...hitWindows(), ...emptySideHostWindows()].flatMap((w) => {
    const sides = emptySidesOf(w);
    return sides.length > 0 ? [{ w, sides }] : [];
  });
}

/** The probe points of a box: every 24 px across (and its far edge), five heights down, half a pixel in. */
export function probePoints(box: Rect): Point[] {
  const xs: number[] = [];
  for (let x = box.x + 0.5; x < box.x + box.width; x += 24) xs.push(x);
  xs.push(box.x + box.width - 0.5);
  const ys = [0.1, 0.3, 0.5, 0.7, 0.9].map((f) => box.y + box.height * f);
  return xs.flatMap((x) => ys.map((y) => ({ x, y })));
}

/** The probe points on a rail rect: every 2 px across it, at three of the box's heights. */
export function railPoints(rail: Rect, box: Rect): Point[] {
  const out: Point[] = [];
  for (let x = rail.x + 0.5; x < rail.x + rail.width; x += 2) for (const f of [0.1, 0.5, 0.9]) out.push({ x, y: box.y + box.height * f });
  return out;
}

/** What a release at `p` commits: a target's id, `home`, `float <landing>` or `none`. */
function commitOf(d: Pressed, rel: ReturnType<ReturnType<Create>["release"]>): string {
  const spotTarget = new Map(d.drag.regions.lanes.flatMap((l) => l.spots.map((s) => [s.id, s.target.id] as const)));
  return !rel ? "none" : rel.kind === "float" ? `float ${fmt(d.drag.after(rel).landing)}` : rel.home ? "home" : (spotTarget.get(rel.spot) ?? rel.spot);
}

/** A pointer over one drag's landing model: moves in 8 ms steps at a speed in px/ms, and rests. */
function pointer(create: Create, d: Pressed) {
  const model = create({ ...d.drag });
  let time = 0;
  let at = d.press;
  model.update(at, time);
  const shown: string[] = [];
  const spotTarget = new Map(d.drag.regions.lanes.flatMap((l) => l.spots.map((s) => [s.id, s.target.id] as const)));
  const frame = (p: Point): void => {
    const f = model.update((at = p), (time += 8));
    shown.push(f.held?.kind === "spot" ? (spotTarget.get(f.held.spot) ?? f.held.spot) : f.held ? "float" : "none");
  };
  return {
    move(b: Point, speed: number): void {
      const a = at;
      const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / speed / 8));
      for (let k = 1; k <= n; k++) frame({ x: a.x + ((b.x - a.x) * k) / n, y: a.y + ((b.y - a.y) * k) / n });
    },
    rest(): void {
      for (let r = 0; r < 25; r++) frame(at);
    },
    release: (): string => commitOf(d, model.release(at, time)),
    shown,
  };
}

/** A release at each point: a fast move there from the press point (1.5 px/ms), a rest of 200 ms, the release. */
export function releasesAt(create: Create, d: Pressed, points: readonly Point[]): string[] {
  return points.map((p) => {
    const k = pointer(create, d);
    k.move(p, 1.5);
    k.rest();
    return k.release();
  });
}

/**
 * The rail passes of an empty side: a slow rest on the rail's middle (fast to 40 px inside the box's inner side, then
 * 0.1 px/ms onto the rail, a rest of 200 ms, the release); and a slow pass across it (fast to 6 px inside the box's inner
 * side of the rail, then 0.1 px/ms across to its outer edge, released there): what each commits, and what the pass
 * showed on its last frame on the rail.
 */
export function railPasses(create: Create, d: Pressed, s: EmptySide): { rest: string; pass: string; passShown: string } | null {
  if (!s.rail) return null;
  const y = s.box.y + s.box.height / 2;
  const inner = s.side === "left" ? s.rail.x + s.rail.width : s.rail.x;
  const outer = s.side === "left" ? s.rail.x + 0.5 : s.rail.x + s.rail.width - 0.5;
  const into = s.side === "left" ? 1 : -1;
  const a = pointer(create, d);
  a.move({ x: inner + into * 40, y }, 1.5);
  a.move({ x: s.rail.x + s.rail.width / 2, y }, 0.1);
  a.rest();
  const rest = a.release();
  const b = pointer(create, d);
  b.move({ x: inner + into * 6, y }, 1.5);
  b.move({ x: outer, y }, 0.1);
  return { rest, pass: b.release(), passShown: b.shown[b.shown.length - 1] ?? "none" };
}

/** The outline of two rects. */
function hull(a: Rect, b: Rect): Rect {
  const x = Math.min(a.x, b.x);
  const y = Math.min(a.y, b.y);
  return { x, y, width: Math.max(a.x + a.width, b.x + b.width) - x, height: Math.max(a.y + a.height, b.y + b.height) - y };
}
