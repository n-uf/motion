/**
 * What the property "A new column's lane is hit on its line" reads of a drag, for any build of the package (`lib`: this
 * checkout's `../src`, or a base release's in `scripts/new-column-hit/before-after.mjs`), so the property and its
 * baseline (`fixtures/new-column-hit-base.json`, 26.12.13's) read it the same way:
 * - the lanes that are not a new column's, each with its hit rect;
 * - every mark (kind and rect) at rest and with each spot held, each lane named by what it is (a new column's by its
 *   targets' ids, so a lane's new key is no change of marks);
 * - each new-column line's landing (its band), lane key and spot id;
 * - slow walks onto each new-column line from either side through `@n-uf/motion`'s landing model wired over `dockDrag`,
 *   resting at each pixel of the line's zone: what each resting frame shows, what a release there commits, and what
 *   `targets()` picks at that point.
 */
import { createHash } from "node:crypto";
import { createLandingModel } from "@n-uf/motion/drag";
import type { Point, Rect } from "@n-uf/placement";
import type * as Src from "../src";
import { referencePick } from "../src/testing/host";
import type { HitWindow } from "./new-column-hit-windows";

/** A build of the package: what the property calls. */
export type Lib = Pick<typeof Src, "dockDrag" | "solve" | "targets" | "refusals" | "refusalTargets">;
type Drag = ReturnType<Lib["dockDrag"]>;
type Lane = Drag["regions"]["lanes"][number];

const r1 = (v: number): number => Math.round(v * 10) / 10;
export const fmt = (r: Rect | null | undefined): string => (r ? `${r1(r.x)},${r1(r.y)} ${r1(r.width)}x${r1(r.height)}` : "-");
export const digest = (s: string): string => createHash("sha1").update(s).digest("hex").slice(0, 12);
export const inside = (r: Rect, p: Point): boolean => p.x >= r.x && p.x <= r.x + r.width && p.y >= r.y && p.y <= r.y + r.height;

/** A new column's lane: one whose spots' drops make a column. */
export const isNewColumn = (l: Lane): boolean => l.spots.some((s) => s.target.place.kind === "column");
/** A lane by what it is: an edge lane by its id, a new column's by its targets' ids. */
const nameOf = (l: Lane): string => (isNewColumn(l) ? `new:${l.spots.map((s) => s.target.id).sort().join("+")}` : l.id);

/** The drag of a window, held at the middle of the item, and where it is pressed; null for an item not docked. */
export function dragOf(lib: Lib, w: HitWindow): { readonly drag: Drag; readonly options: object; readonly press: Point } | null {
  const own = lib.solve(w.state, { previous: w.previous }).items[w.dragged];
  if (!own || own.inMenu || own.floating || own.rect.width <= 0 || own.rect.height <= 0) return null;
  const grab = { x: own.rect.width / 2, y: own.rect.height / 2 };
  const options = { ...w.options, previous: w.previous, grab };
  return { drag: lib.dockDrag(w.state, w.dragged, options), options, press: { x: own.rect.x + grab.x, y: own.rect.y + grab.y } };
}

/** The lanes that are not a new column's, each with its hit rect. */
export const otherLanes = (d: Drag): string => d.regions.lanes.filter((l) => !isNewColumn(l)).map((l) => `${l.id} ${fmt(l.rect)}`).sort().join("|");

/** Every mark at rest and with each spot held (by its target), each lane by what it is: one digest. */
export function marksOf(d: Drag): string {
  const names = new Map(d.regions.lanes.map((l) => [l.id, nameOf(l)]));
  const key = (ms: readonly { readonly lane: string; readonly kind: string; readonly rect: Rect }[]): string => ms.map((m) => `${names.get(m.lane) ?? m.lane} ${m.kind} ${fmt(m.rect)}`).sort().join("|");
  const frames = [`rest ${key(d.after(null).marks)}`];
  for (const l of d.regions.lanes)
    for (const s of l.spots) frames.push(`${s.target.id} ${key(d.after({ kind: "spot", spot: s.id, point: { x: 0, y: 0 } }).marks)}`);
  return digest(frames.sort().join("\n"));
}

/** Each new-column line's landing (its band), lane key and spot id, by its target's id. */
export function linesOf(d: Drag): Record<string, { readonly band: string; readonly lane: string; readonly spot: string }> {
  const out: Record<string, { band: string; lane: string; spot: string }> = {};
  for (const l of d.regions.lanes.filter(isNewColumn)) for (const s of l.spots) out[s.target.id] = { band: fmt(s.landing), lane: l.id, spot: s.id };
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

/**
 * The walks onto each new-column line `targets()` offers: from either side (`low`: from below its zone's x, `high`:
 * from above), fast to 40 px outside the zone, then a pixel at a time at 0.1 px/ms across it, resting 200 ms at each
 * pixel (the line's middle height). Named `<target id> from <low|high>`.
 */
export function walksOf(lib: Lib, w: HitWindow, d: { readonly drag: Drag; readonly options: object; readonly press: Point }): Map<string, Rest[]> {
  const spotTarget = new Map(d.drag.regions.lanes.flatMap((l) => l.spots.map((s) => [s.id, s.target.id] as const)));
  const pick = pickerOf(lib, w, d.options);
  const stage = w.state.stage;
  const out = new Map<string, Rest[]>();
  for (const t of lib.targets(w.state, w.dragged, d.options).filter((x) => x.place.kind === "column")) {
    const x0 = t.hit.x;
    const x1 = t.hit.x + t.hit.width;
    const y = t.hit.y + t.hit.height / 2;
    const xs: number[] = [];
    for (let x = Math.ceil(x0) + 0.5; x < x1; x += 1) xs.push(x);
    if (xs.length === 0) continue;
    for (const from of ["low", "high"] as const) {
      const model = createLandingModel({ ...d.drag });
      let time = 0;
      let at = d.press;
      const move = (b: Point, speed: number): void => {
        const a = at;
        const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / speed / 8));
        for (let k = 1; k <= n; k++) model.update((at = { x: a.x + ((b.x - a.x) * k) / n, y: a.y + ((b.y - a.y) * k) / n }), (time += 8));
      };
      model.update(at, time);
      move({ x: Math.max(stage.x + 1, Math.min(stage.x + stage.width - 1, from === "low" ? x0 - 40 : x1 + 40)), y }, 0.6);
      const rests: Rest[] = [];
      for (const x of from === "low" ? xs : [...xs].reverse()) {
        move({ x, y }, 0.1);
        let f = model.update(at, (time += 8));
        for (let r = 1; r < 25; r++) f = model.update(at, (time += 8));
        const rel = model.release(at, time);
        const commit = !rel ? "none" : rel.kind === "float" ? `float ${fmt(d.drag.after(rel).landing)}` : rel.home ? "home" : (spotTarget.get(rel.spot) ?? rel.spot);
        const shown = f.held?.kind === "spot" ? (spotTarget.get(f.held.spot) ?? f.held.spot) : f.held ? "float" : "none";
        rests.push({ x, shown, commit, picks: pick({ x, y }) });
      }
      out.set(`${t.id} from ${from}`, rests);
    }
  }
  return out;
}

/** A release's commit is what `targets()` offers at its point: the picked target, or nothing where it picks to stay. */
export const offers = (r: Rest): boolean => r.commit === r.picks || (r.picks === "stay" && (r.commit === "home" || r.commit === "none"));

/** What a window's walks commit, one digest per walk. */
export const commitsOf = (walks: Map<string, Rest[]>): Record<string, string> => Object.fromEntries([...walks].map(([k, rs]) => [k, digest(rs.map((r) => `${r.x} ${r.commit}`).join("|"))]));
