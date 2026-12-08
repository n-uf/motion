/**
 * What the property "A new column's lane is hit on its line" reads of a drag, for any build of the package (`lib`: this
 * checkout's `../src`, or a base release's in `scripts/new-column-hit/before-after.mjs`) and any build of the landing
 * model (`create`), so the property and its baseline (`fixtures/new-column-hit-base.json`, 26.12.13's) read it the same
 * way:
 * - every lane, named by what it is (a new column's by its targets' ids), with its rect;
 * - every mark (kind and rect) at rest and with each spot held, each lane by what it is (a new lane id is no change of
 *   marks);
 * - each new-column line's landing (its band), lane id, spot id and lane rect;
 * - slow walks onto each new-column line from either side through the landing model wired over `dockDrag`, resting at
 *   each pixel of the line's zone: what each resting frame shows, what a release there commits, and what `targets()`
 *   picks at that point;
 * - the seam walks: across each column a line's zone reaches into, resting every 2 px, from the column's far side;
 * - the probes of the rule over a refused place: a fast move onto a point just inside a lane over a blocked or refused
 *   rect, then still frames.
 */
import { createHash } from "node:crypto";
import { createLandingModel } from "@n-uf/motion/drag";
import type { LandingFrame } from "@n-uf/motion/drag";
import type { Point, Rect } from "@n-uf/placement";
import type * as Src from "../src";
import { referencePick } from "../src/testing/host";
import type { HitWindow } from "./new-column-hit-windows";

/** A build of the package: what the property calls. */
export type Lib = Pick<typeof Src, "dockDrag" | "solve" | "targets" | "refusals" | "refusalTargets">;
/** A build of the landing model. */
export type Create = typeof createLandingModel;
type Drag = ReturnType<Lib["dockDrag"]>;
type Lane = Drag["regions"]["lanes"][number];
type Pressed = { readonly drag: Drag; readonly options: object; readonly press: Point };

const r1 = (v: number): number => Math.round(v * 10) / 10;
export const fmt = (r: Rect | null | undefined): string => (r ? `${r1(r.x)},${r1(r.y)} ${r1(r.width)}x${r1(r.height)}` : "-");
export const digest = (s: string): string => createHash("sha1").update(s).digest("hex").slice(0, 12);
export const inside = (r: Rect, p: Point): boolean => p.x >= r.x && p.x <= r.x + r.width && p.y >= r.y && p.y <= r.y + r.height;
/** A lane's hit rects: its `hits` (this build), else its `rect` (26.12.13's lanes have none). */
export const hitsOf = (l: { readonly rect: Rect; readonly hits?: readonly Rect[] }): readonly Rect[] => l.hits ?? [l.rect];
export const hitIn = (l: { readonly rect: Rect; readonly hits?: readonly Rect[] }, p: Point): boolean => hitsOf(l).some((r) => inside(r, p));

/** A new column's lane: one whose spots' drops make a column. */
export const isNewColumn = (l: Lane): boolean => l.spots.some((s) => s.target.place.kind === "column");
/** A lane by what it is: an edge lane by its id, a new column's by its targets' ids. */
export const nameOf = (l: Lane): string => (isNewColumn(l) ? `new:${l.spots.map((s) => s.target.id).sort().join("+")}` : l.id);

/** The drag of a window, held at the middle of the item, and where it is pressed; null for an item not docked. */
export function dragOf(lib: Lib, w: HitWindow): Pressed | null {
  const own = lib.solve(w.state, { previous: w.previous }).items[w.dragged];
  if (!own || own.inMenu || own.floating || own.rect.width <= 0 || own.rect.height <= 0) return null;
  const grab = { x: own.rect.width / 2, y: own.rect.height / 2 };
  const options = { ...w.options, previous: w.previous, grab };
  return { drag: lib.dockDrag(w.state, w.dragged, options), options, press: { x: own.rect.x + grab.x, y: own.rect.y + grab.y } };
}

/** Every lane's rect, by what the lane is. */
export const rectsOf = (d: Drag): Record<string, string> => Object.fromEntries(d.regions.lanes.map((l) => [nameOf(l), fmt(l.rect)]));

/** Every mark at rest and with each spot held (by its target), each lane by what it is: one digest. */
export function marksOf(d: Drag): string {
  const names = new Map(d.regions.lanes.map((l) => [l.id, nameOf(l)]));
  const key = (ms: readonly { readonly lane: string; readonly kind: string; readonly rect: Rect }[]): string => ms.map((m) => `${names.get(m.lane) ?? m.lane} ${m.kind} ${fmt(m.rect)}`).sort().join("|");
  const frames = [`rest ${key(d.after(null).marks)}`];
  for (const l of d.regions.lanes)
    for (const s of l.spots) frames.push(`${s.target.id} ${key(d.after({ kind: "spot", spot: s.id, point: { x: 0, y: 0 } }).marks)}`);
  return digest(frames.sort().join("\n"));
}

/** Each new-column line's landing (its band), lane id, spot id and lane rect, by its target's id. */
export function linesOf(d: Drag): Record<string, { readonly band: string; readonly lane: string; readonly spot: string; readonly rect: string }> {
  const out: Record<string, { band: string; lane: string; spot: string; rect: string }> = {};
  for (const l of d.regions.lanes.filter(isNewColumn)) for (const s of l.spots) out[s.target.id] = { band: fmt(s.landing), lane: l.id, spot: s.id, rect: fmt(l.rect) };
  return out;
}

/** One resting point of a walk: the pointer's x, what the frame shows, what a release commits, what `targets()` picks. */
export interface Rest {
  readonly x: number;
  readonly shown: string;
  readonly commit: string;
  readonly picks: string;
}

/** What `targets()` picks at `p`: a target's id, `stay` (home, a refusal, nothing) or `float`. */
export function pickerOf(lib: Lib, w: HitWindow, options: object): (p: Point) => string {
  const list = [...lib.targets(w.state, w.dragged, options), ...lib.refusalTargets(lib.refusals(w.state, w.dragged, options))] as never[];
  return (p) => {
    const k = referencePick(list, p) as { id: string; refuse?: true; place?: { kind: string } } | null;
    return !k || k.refuse || k.place?.kind === "home" || k.place?.kind === "none" ? "stay" : k.place?.kind === "float" ? "float" : k.id;
  };
}

/** A walker over one drag: moves at a speed in px/ms in 8 ms steps, rests 200 ms, and reads that resting point. */
function walker(create: Create, d: Pressed, w: HitWindow, pick: (p: Point) => string) {
  const spotTarget = new Map(d.drag.regions.lanes.flatMap((l) => l.spots.map((s) => [s.id, s.target.id] as const)));
  const model = create({ ...d.drag });
  let time = 0;
  let at = d.press;
  model.update(at, time);
  const move = (b: Point, speed: number): void => {
    const a = at;
    const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / speed / 8));
    for (let k = 1; k <= n; k++) model.update((at = { x: a.x + ((b.x - a.x) * k) / n, y: a.y + ((b.y - a.y) * k) / n }), (time += 8));
  };
  const rest = (): Rest => {
    let f = model.update(at, (time += 8));
    for (let r = 1; r < 25; r++) f = model.update(at, (time += 8));
    const rel = model.release(at, time);
    const commit = !rel ? "none" : rel.kind === "float" ? `float ${fmt(d.drag.after(rel).landing)}` : rel.home ? "home" : (spotTarget.get(rel.spot) ?? rel.spot);
    const shown = f.held?.kind === "spot" ? (spotTarget.get(f.held.spot) ?? f.held.spot) : f.held ? "float" : "none";
    return { x: at.x, shown, commit, picks: pick(at) };
  };
  return { move, rest, stage: w.state.stage };
}

/**
 * The walks onto each new-column line `targets()` offers: from either side (`low`: from below its zone's x, `high`:
 * from above), fast to 40 px outside the zone, then a pixel at a time at 0.1 px/ms across it, resting 200 ms at each
 * pixel (the line's middle height). Named `<target id> from <low|high>`.
 */
export function walksOf(lib: Lib, w: HitWindow, d: Pressed, create: Create = createLandingModel): Map<string, Rest[]> {
  const pick = pickerOf(lib, w, d.options);
  const out = new Map<string, Rest[]>();
  for (const t of lib.targets(w.state, w.dragged, d.options).filter((x) => x.place.kind === "column")) {
    const x0 = t.hit.x;
    const x1 = t.hit.x + t.hit.width;
    const y = t.hit.y + t.hit.height / 2;
    const xs: number[] = [];
    for (let x = Math.ceil(x0) + 0.5; x < x1; x += 1) xs.push(x);
    if (xs.length === 0) continue;
    for (const from of ["low", "high"] as const) {
      const k = walker(create, d, w, pick);
      k.move({ x: Math.max(k.stage.x + 1, Math.min(k.stage.x + k.stage.width - 1, from === "low" ? x0 - 40 : x1 + 40)), y }, 0.6);
      const rests: Rest[] = [];
      for (const x of from === "low" ? xs : [...xs].reverse()) {
        k.move({ x, y }, 0.1);
        rests.push(k.rest());
      }
      out.set(`${t.id} from ${from}`, rests);
    }
  }
  return out;
}

/** A resting point of a seam walk, with its distance to the line's zone. */
export type SeamRest = Rest & { readonly fromZone: number };

/**
 * The seam walks: for each new-column line whose zone reaches into a column drawn as seen, across that column at the
 * zone's middle height, from its side away from the zone toward it, fast to 4 px inside, then at 0.1 px/ms, resting
 * 200 ms every 2 px up to the zone. Each resting point carries its distance to the zone. Named `<target id> across
 * <column>`.
 */
export function seamWalksOf(lib: Lib, w: HitWindow, d: Pressed, create: Create = createLandingModel): Map<string, SeamRest[]> {
  const seen = lib.solve(w.state, { previous: w.previous });
  const pick = pickerOf(lib, w, d.options);
  const out = new Map<string, SeamRest[]>();
  for (const t of lib.targets(w.state, w.dragged, d.options).filter((x) => x.place.kind === "column")) {
    const z = t.hit;
    const y = z.y + z.height / 2;
    for (const [id, e] of Object.entries(seen.edges)) {
      const edge = w.state.edges.find((x) => x.id === id);
      if (!edge || (edge.side !== "left" && edge.side !== "right") || e.cross <= 0) continue;
      const c = e.rect;
      const over = Math.min(c.x + c.width, z.x + z.width) - Math.max(c.x, z.x);
      if (over <= 0.5 || y < c.y || y > c.y + c.height) continue;
      // From the column's side away from the zone.
      const zoneLeft = z.x + z.width / 2 < c.x + c.width / 2;
      const start = zoneLeft ? c.x + c.width - 4 : c.x + 4;
      const end = zoneLeft ? Math.max(c.x, z.x + z.width) : Math.min(c.x + c.width, z.x);
      const k = walker(create, d, w, pick);
      k.move({ x: start, y }, 0.6);
      const rests: SeamRest[] = [];
      for (let x = start; zoneLeft ? x > end : x < end; x += zoneLeft ? -2 : 2) {
        k.move({ x, y }, 0.1);
        rests.push({ ...k.rest(), fromZone: zoneLeft ? x - (z.x + z.width) : z.x - x });
      }
      out.set(`${t.id} across ${id}`, rests);
    }
  }
  return out;
}

/** The still frames of a probe (its slow rest after the move there): the frames its digests cover. */
export const STILL = 10;

/** One frame, as what a host draws and lands from it. */
const frameKey = (f: LandingFrame, withPending = true): string =>
  [f.region, f.lane ?? "-", f.spot ?? "-", f.held ? (f.held.kind === "spot" ? f.held.spot : "float") : "-", fmt(f.landing), ...(withPending ? [f.pending ?? "-"] : [])].join("|");

/** A probe of the rule over a refused place: where it lies, the lanes under it (by what they are), and its frames. */
export interface Probe {
  readonly name: string;
  readonly lanes: string;
  readonly frames: string;
  /** The same frames with each frame's pending lane left out (for the allowance "pending past the corner hold"). */
  readonly bare: string;
  /** The probed lane holds the pointer on one of the still frames there. */
  readonly entered: boolean;
}

/**
 * The probes of the rule over a refused place (a lane is entered at once over a place that takes nothing reaching past
 * it): for each edge lane and each blocked or refused rect that overlaps it by more than 6 px each way, a point 3 px
 * inside each of the lane's long sides, at the overlap's middle along the lane, where it lies in the rect; a fast move
 * there from the press point, then 10 still frames. Named `<lane> <low|high> over <rect>`.
 */
export function probesOf(d: Pressed, create: Create = createLandingModel): Probe[] {
  const { lanes, blocked, refused } = d.drag.regions;
  const out: Probe[] = [];
  for (const l of lanes.filter((x) => !isNewColumn(x) && !x.id.includes(":"))) {
    const r = l.rect;
    for (const b of [...blocked, ...refused]) {
      const ix = Math.max(r.x, b.x);
      const iy = Math.max(r.y, b.y);
      const iw = Math.min(r.x + r.width, b.x + b.width) - ix;
      const ih = Math.min(r.y + r.height, b.y + b.height) - iy;
      if (iw <= 6 || ih <= 6) continue;
      const pts: [string, Point][] =
        l.axis === "y"
          ? [
              ["low", { x: r.x + 3, y: iy + ih / 2 }],
              ["high", { x: r.x + r.width - 3, y: iy + ih / 2 }],
            ]
          : [
              ["low", { x: ix + iw / 2, y: r.y + 3 }],
              ["high", { x: ix + iw / 2, y: r.y + r.height - 3 }],
            ];
      for (const [side, p] of pts) {
        if (!inside(b, p)) continue;
        const model = create({ ...d.drag });
        let time = 0;
        let at = d.press;
        model.update(at, time);
        const a = at;
        const n = Math.max(1, Math.ceil(Math.hypot(p.x - a.x, p.y - a.y) / 0.6 / 8));
        for (let k = 1; k <= n; k++) model.update((at = { x: a.x + ((p.x - a.x) * k) / n, y: a.y + ((p.y - a.y) * k) / n }), (time += 8));
        const fs: LandingFrame[] = [];
        for (let k = 0; k < STILL; k++) fs.push(model.update(p, (time += 8)));
        const under = lanes.filter((x) => hitIn(x, p)).map(nameOf).sort().join("+");
        out.push({ name: `${l.id} ${side} over ${fmt(b)}`, lanes: under, frames: digest(fs.map((f) => frameKey(f)).join("\n")), bare: digest(fs.map((f) => frameKey(f, false)).join("\n")), entered: fs.some((f) => f.lane === l.id) });
      }
    }
  }
  return out;
}

/** A release's commit is what `targets()` offers at its point: the picked target, or nothing where it picks to stay. */
export const offers = (r: Rest): boolean => r.commit === r.picks || (r.picks === "stay" && (r.commit === "home" || r.commit === "none"));

/** A run-length form of a list of strings: `value*count` per run, a line each. */
export const runs = (xs: readonly string[]): string => {
  const out: string[] = [];
  for (let i = 0; i < xs.length; ) {
    let j = i;
    while (j < xs.length && xs[j] === xs[i]) j++;
    out.push(`${xs[i]}*${j - i}`);
    i = j;
  }
  return out.join("\n");
};
/** The list a run-length form stands for. */
export const unruns = (s: string): string[] =>
  s === ""
    ? []
    : s.split("\n").flatMap((r) => {
        const k = r.lastIndexOf("*");
        return Array.from({ length: Number(r.slice(k + 1)) }, () => r.slice(0, k));
      });
