/**
 * The walks of the property "A refused place never strands a slow pointer" (`refused-entry.test.ts`), shared with its
 * before-and-after recorder (`scripts/refused-entry/record.mjs`), which plays them on the landing model as it was before
 * the rule "Refusal holds no lane shut" reached past a refused place. The model is a parameter, so both play the same
 * walks.
 *
 * A host's outer left column folded into its side rail (its tile, `pages`, at the rail's top), the inner one
 * (`annotations`) open beside it; `pages` is lifted, so the rail is empty and takes nothing. Hosts:
 * - **flush:** the column flush with its rail (the give-way scene B, 820 px);
 * - **blocked gutter:** a gutter between rail and column that takes nothing (scene A, 900 px: 12 px, blocked);
 * - **open gutter:** the same host whose gutter is open space (scene A's drag with the gutter's blocked rect left out, so
 *   the float lands there).
 * Each on the left and mirrored to the right, walked at three heights (15 %, 50 % and 85 % of the column), with steps
 * of 1, 3 and 7 px (slow: 0.125, 0.25 and 0.29 px/ms; fast: 0.5, 0.75 and 0.875 px/ms, under `slideSpeed`, so no fling),
 * half a px off the pixel grid, as a browser's pointer lies.
 *
 * Walks: from the tile down the rail to the height, then
 * - `slow`: slow off the rail 30 px into the column, and rest;
 * - `fast-then-slow`: fast off the rail to 2.5 px inside the column, slow on to 30 px, and rest;
 * - `out-back-out`: slow to 5.5 px inside the column, slow back to the rail's middle, slow out to 30 px, and rest;
 * - `from-inside`: fast to 30 px inside the column, a rest (the still gate enters it), slow back to the rail's middle, and rest;
 * - `fly`: every step fast, down the rail and through to 30 px inside the column, no rest;
 * - `hide`: slow down the rail, the view moves (`hide()`), and the next sample lies 3.5 px inside the column (its step is
 *   unknown, a lift's), then two slow 1 px steps on: the gates started again, so nothing was refused on the way in.
 */
import type { LandingFrame, LandingModel, LandingOptions } from "@n-uf/motion/drag";
import type { Point, Rect } from "@n-uf/placement";
import { dockDrag, solve, type DockAfter, type DockDrag, type DockState } from "../src";
import { sceneAt } from "./gives-way-last-scenes";
import { guided } from "./landing-model";

export type Host = "flush" | "blocked-gutter" | "open-gutter";
export type Side = "left" | "right";
export type Height = "top" | "mid" | "bottom";
export type WalkKind = "slow" | "fast-then-slow" | "out-back-out" | "from-inside" | "fly" | "hide";
export const HOSTS: readonly Host[] = ["flush", "blocked-gutter", "open-gutter"];
export const SIDES: readonly Side[] = ["left", "right"];
export const HEIGHTS: readonly Height[] = ["top", "mid", "bottom"];
export const STEPS = [1, 3, 7] as const;
export const WALKS: readonly WalkKind[] = ["slow", "fast-then-slow", "out-back-out", "from-inside", "fly", "hide"];
const SHARE: Record<Height, number> = { top: 0.15, mid: 0.5, bottom: 0.85 };
/** Per step size, the ms between samples: slow and fast. */
const GAP: Record<(typeof STEPS)[number], { slow: number; fast: number }> = { 1: { slow: 8, fast: 2 }, 3: { slow: 12, fast: 4 }, 7: { slow: 24, fast: 8 } };

export type CreateModel = (options: LandingOptions) => LandingModel;

/** `state` with its sides swapped: the same host, mirrored. */
function mirrored(state: DockState): DockState {
  const sw = (s: string): string => (s === "left" ? "right" : s === "right" ? "left" : s);
  const swapKeys = <T>(o: Partial<Record<string, T>> | undefined): Partial<Record<string, T>> | undefined => (o ? Object.fromEntries(Object.entries(o).map(([k, v]) => [sw(k), v])) : o);
  return {
    ...state,
    edges: state.edges.map((e) => ({ ...e, side: sw(e.side) as typeof e.side })),
    columns: swapKeys(state.columns),
    rails: swapKeys(state.rails),
  };
}

export interface HostScene {
  readonly name: string;
  readonly host: Host;
  readonly side: Side;
  readonly drag: DockDrag;
  /** The drag as the model takes it (the open gutter's regions without its blocked rect). */
  readonly options: LandingOptions;
  /** The empty rail's rect, the open column's rect, and the column's edge facing the rail (x). */
  readonly rail: Rect;
  readonly column: Rect;
  readonly seam: number;
  /** Into the column from the rail: +1 (left) or -1 (right). */
  readonly dir: 1 | -1;
  readonly press: Point;
}

export function hostScene(host: Host, side: Side): HostScene {
  const plain = host === "flush" ? sceneAt("B", 820) : sceneAt("A", 900);
  const state = side === "left" ? plain : mirrored(plain);
  const previous = solve(state);
  const own = previous.items.pages!;
  const column = previous.items.annotations!.rect;
  if (!own.rail || previous.items.annotations!.rail) throw new Error(`${host} ${side}: the tile is not on the rail beside an open column`);
  const press = { x: own.rect.x + own.rect.width / 2, y: own.rect.y + own.rect.height / 2 };
  const drag = dockDrag(state, "pages", { previous, grab: { x: press.x - own.rect.x, y: press.y - own.rect.y } });
  const dir = side === "left" ? 1 : -1;
  const railX = own.rect.x;
  const rail = { x: railX, y: drag.regions.content.y, width: own.rect.width, height: drag.regions.content.height };
  const seam = side === "left" ? column.x : column.x + column.width;
  const railEdge = side === "left" ? railX + own.rect.width : railX;
  const [lo, hi] = [Math.min(railEdge, seam), Math.max(railEdge, seam)];
  // The open gutter: what blocks the strip between rail and column left out, so it is open space (the float lands there).
  const inGutter = (b: Rect): boolean => hi - lo > 1 && b.x >= lo - 0.5 && b.x + b.width <= hi + 0.5;
  const regions = host === "open-gutter" ? { ...drag.regions, blocked: drag.regions.blocked.filter((b) => !inGutter(b)) } : drag.regions;
  if (host !== "flush" && !drag.regions.blocked.some(inGutter)) throw new Error(`${host} ${side}: no blocked gutter between rail and column`);
  return { name: `${host} ${side}`, host, side, drag, options: { ...drag, regions, preview: guided("near") }, rail, column, seam, dir, press };
}

/** One sample of a walk: a point at a time, or the view moving under the pointer (`hide`). */
export type Sample = { readonly t: number; readonly p: Point } | { readonly hide: true };

/** The samples of `kind` on `scene` at `height` with steps of `step` px. */
export function samplesOf(scene: HostScene, kind: WalkKind, height: Height, step: (typeof STEPS)[number]): Sample[] {
  const y = scene.column.y + scene.column.height * SHARE[height] + 0.5;
  const x0 = scene.rail.x + scene.rail.width / 2 + 0.5;
  const into = (d: number): number => scene.seam + scene.dir * d;
  const out: Sample[] = [{ t: 0, p: scene.press }];
  let t = 0;
  let at = scene.press;
  const go = (to: Point, fast: boolean): void => {
    const n = Math.max(1, Math.round(Math.hypot(to.x - at.x, to.y - at.y) / step));
    for (let i = 1; i <= n; i++) out.push({ t: (t += fast ? GAP[step].fast : GAP[step].slow), p: { x: at.x + ((to.x - at.x) * i) / n, y: at.y + ((to.y - at.y) * i) / n } });
    at = to;
  };
  const rest = (ms: number): void => {
    for (let i = 0; i < ms / 8; i++) out.push({ t: (t += 8), p: at });
  };
  const fly = kind === "fly";
  go({ x: x0, y }, fly);
  if (kind === "slow") go({ x: into(30.5), y }, false);
  if (kind === "fast-then-slow") {
    go({ x: into(2.5), y }, true);
    go({ x: into(30.5), y }, false);
  }
  if (kind === "out-back-out") {
    go({ x: into(5.5), y }, false);
    go({ x: x0, y }, false);
    go({ x: into(30.5), y }, false);
  }
  if (kind === "from-inside") {
    go({ x: into(30.5), y }, true);
    rest(120);
    go({ x: x0, y }, false);
  }
  if (fly) go({ x: into(30.5), y }, true);
  if (kind === "hide") {
    out.push({ hide: true });
    out.push({ t: (t += GAP[step].slow), p: { x: into(3.5), y } });
    // Two slow steps on: the gates started again with the view, so nothing was refused on the way in.
    for (const k of [1, 2]) out.push({ t: (t += GAP[step].slow), p: { x: into(3.5 + k), y } });
    return out;
  }
  if (!fly) rest(120);
  return out;
}

/** A frame as compared: every field the host reads, rects to 0.01 px. */
export function frameKey(f: LandingFrame): string {
  const r = (v: Rect | null): string => (v ? [v.x, v.y, v.width, v.height].map((n) => n.toFixed(2)).join(",") : "-");
  const held = (h: LandingFrame["held"]): string => (h ? (h.kind === "spot" ? `${h.lane}/${h.spot}` : "float") : "-");
  return [f.region, f.lane ?? "-", f.spot ?? "-", held(f.held), r(f.landing), f.room ? "room" : "-", f.pending ?? "-", f.shift ? "shift" : "-", f.guides.map((g) => `${g.lane}>${held(g.held)}`).join("+")].join("|");
}

export interface Played {
  readonly scene: HostScene;
  readonly name: string;
  readonly kind: WalkKind;
  /** Each frame with its point, the lanes the pointer is strictly inside (in their hit area), and whether its step was slow (as the gates read it). */
  readonly frames: readonly { readonly f: LandingFrame; readonly p: Point; readonly lanes: readonly string[]; readonly slow: boolean; readonly afterHide: boolean; readonly release: () => DockAfter | null; readonly releaseKind: string }[];
}

const strictlyIn = (r: Rect, p: Point): boolean => p.x >= r.x && p.x <= r.x + r.width && p.y >= r.y && p.y <= r.y + r.height;

/** `kind` played on `scene` with the model `create` makes; each frame's release asked of the model as it stands. */
export function play(create: CreateModel, scene: HostScene, kind: WalkKind, height: Height, step: (typeof STEPS)[number], stepSpeed = 0.375): Played {
  const model = create(scene.options);
  const frames: Played["frames"][number][] = [];
  let moved: { t: number; p: Point } | null = null;
  let afterHide = false;
  for (const s of samplesOf(scene, kind, height, step)) {
    if ("hide" in s) {
      model.hide();
      moved = null;
      afterHide = true;
      continue;
    }
    const f = model.update(s.p, s.t);
    const differs = !moved || moved.p.x !== s.p.x || moved.p.y !== s.p.y;
    const slow = !!moved && differs && Math.hypot(s.p.x - moved.p.x, s.p.y - moved.p.y) / (s.t - moved.t) <= stepSpeed;
    if (differs) moved = { t: s.t, p: s.p };
    const at = s;
    const r = model.release(at.p, at.t);
    frames.push({
      f,
      p: s.p,
      lanes: scene.options.regions.lanes.filter((l) => (l.hits ?? [l.rect]).some((r) => strictlyIn(r, s.p))).map((l) => l.id),
      slow,
      afterHide,
      release: () => (r && !(r.kind === "spot" && r.home) ? scene.drag.after(r) : null),
      releaseKind: r ? (r.kind === "spot" ? `${r.lane}/${r.spot}` : "float") : "-",
    });
  }
  return { scene, name: `${scene.name} | ${kind} | ${height} | ${step} px`, kind, frames };
}

/** Every walk of the sweep, played with `create`. */
export function sweep(create: CreateModel): Played[] {
  const out: Played[] = [];
  for (const host of HOSTS)
    for (const side of SIDES) {
      const scene = hostScene(host, side);
      for (const kind of WALKS) for (const height of HEIGHTS) for (const step of STEPS) out.push(play(create, scene, kind, height, step));
    }
  return out;
}

/** The frames that must equal the code before the rule reached past a refused place, keyed per walk. */
export function compared(w: Played): { all: string; twoLane: string; twoLaneCount: number; afterHide: string } {
  const keys = w.frames.map((x) => frameKey(x.f));
  const two = w.frames.flatMap((x, i) => (x.lanes.length >= 2 ? [`${i}:${keys[i]}`] : []));
  return { all: keys.join("\n"), twoLane: two.join("\n"), twoLaneCount: two.length, afterHide: w.frames.flatMap((x, i) => (x.afterHide ? [keys[i]!] : [])).join("\n") };
}
