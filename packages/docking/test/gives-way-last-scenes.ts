/**
 * The give-way scenes of `givesWayLast`: two host scenes with two left columns (Pages outer, Annotations inner) and one
 * right column (Findings), values A (a 12 px inset and gutter) and B (flush), from `fixtures/give-way-host-scenes.json`,
 * and the check of the property "The declared give last" on any state and layout.
 *
 * The window is a viewport: the stage is the viewport less the host's frame (A 26 px, B 24 px).
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { markUsed, solve, type DockEdge, type DockLayout, type DockState } from "../src";

const here = dirname(fileURLToPath(import.meta.url));
const raw = JSON.parse(readFileSync(join(here, "fixtures", "give-way-host-scenes.json"), "utf8")) as Record<"a" | "b", DockState>;

export type Scene = "A" | "B";
export const SCENES: readonly Scene[] = ["A", "B"];
export const PANELS = ["pages", "annotations", "findings"] as const;
export type Panel = (typeof PANELS)[number];
const FRAME: Record<Scene, number> = { A: 26, B: 24 };
/** The host widths the measure reads. */
export const HOST_WIDTHS = [1440, 1280, 1024, 900, 700] as const;

/** Use orders: the panels pressed (made newest) in this order before the walk; Pages is the oldest by default. */
export const USES: Record<string, readonly Panel[]> = {
  "pages-oldest": [],
  "annotations-recent": ["annotations"],
  "pages-recent": ["pages"],
  "findings-oldest": ["pages", "annotations"],
};

export interface SceneOptions {
  readonly declare?: readonly string[];
  readonly kept?: readonly string[];
  readonly uses?: readonly string[];
}

/** Scene `s` in a window `viewport` px wide, with its panels pressed in `uses`, `kept` kept and `declare` declared. */
export function sceneAt(s: Scene, viewport: number, o: SceneOptions = {}): DockState {
  const base = raw[s === "A" ? "a" : "b"];
  let st: DockState = { ...base, stage: { ...base.stage, width: viewport - FRAME[s] } };
  for (const id of o.uses ?? []) st = markUsed(st, id);
  if (o.kept?.length) st = { ...st, items: Object.fromEntries(Object.entries(st.items).map(([id, it]) => [id, o.kept!.includes(id) ? { ...it, kept: true } : it])) };
  return o.declare ? { ...st, givesWayLast: o.declare } : st;
}

/** `state` in a stage `width` px wide (its other values as they are). */
export const atWidth = (state: DockState, width: number): DockState => ({ ...state, stage: { ...state.stage, width } });

/** Each panel's drawn width in the scenes, or "rail". */
export function widthsOf(l: DockLayout): Record<Panel, number | "rail"> {
  const folded = new Set(l.notes.flatMap((n) => (n.code === "column-folded" || n.code === "kept-folded" ? [n.edge] : [])));
  return Object.fromEntries(PANELS.map((id) => [id, folded.has(l.items[id]!.edge ?? "") ? "rail" : Math.round(l.items[id]!.rect.width * 100) / 100])) as Record<Panel, number | "rail">;
}
export const cell = (w: Record<Panel, number | "rail">): string => PANELS.map((p) => (w[p] === "rail" ? "rail" : String(Math.round(w[p])))).join("/");

/** What a layout draws, for comparing two: every item's rect and form, every edge's width and fold, the content. */
export function drawnKey(l: DockLayout): string {
  const r = (v: number): number => Math.round(v * 10) / 10;
  const items = Object.entries(l.items)
    .map(([id, it]) => `${id}:${r(it.rect.x)},${r(it.rect.y)},${r(it.rect.width)},${r(it.rect.height)}:${it.form}${it.rail ? ":rail" : ""}`)
    .sort();
  const edges = Object.entries(l.edges)
    .map(([id, e]) => `${id}:${r(e.cross)}${e.folded ? ":folded" : ""}`)
    .sort();
  return [...items, ...edges, `content:${r(l.content.x)},${r(l.content.width)}`].join("|");
}

// --- the property ---------------------------------------------------------------------------------------------------

const isLR = (e: DockEdge): boolean => e.side === "left" || e.side === "right";

/** The columns of `state` that can give way: dynamic (a column, or a static edge with `giveWay`, on a side with a rail), showing an item, not folded whole by hand. */
export function givers(state: DockState): DockEdge[] {
  return state.edges.filter((e) => {
    if (!isLR(e) || !(e.column === true || e.giveWay === true) || state.rails?.[e.side as "left" | "right"] === undefined) return false;
    const shown = e.items.filter((id) => state.items[id] && !state.items[id]!.closed);
    return shown.length > 0 && !shown.every((id) => (state.items[id]!.from ?? 0) > 0);
  });
}
/** Whether `e` holds a declared panel: one it shows is declared. */
export const declaredIn = (state: DockState, e: DockEdge): boolean => e.items.some((id) => state.items[id] && !state.items[id]!.closed && (state.givesWayLast ?? []).includes(id));
/** The edges `l` folded by give-way. */
export const foldedBy = (l: DockLayout): Set<string> => new Set(l.notes.flatMap((n) => (n.code === "column-folded" || n.code === "kept-folded" ? [n.edge] : [])));
/** What `state` draws with room to spare: solved fresh in a stage wide enough that nothing gives way. */
export const roomy = (state: DockState): DockLayout => solve(atWidth(state, 20000));

/**
 * Clause 1 of "The declared give last": if an open declared column is narrower than it draws with room to spare, or a
 * declared column has been folded by give-way, every undeclared column that can give way is folded. Gives the reason,
 * or null when it holds. `spare` is `roomy(state)`, passed in so a walk solves it once.
 */
export function clause1(state: DockState, l: DockLayout, spare: DockLayout = roomy(state)): string | null {
  const cols = givers(state);
  const folded = foldedBy(l);
  const gave = cols.filter((e) => declaredIn(state, e) && (folded.has(e.id) || (l.edges[e.id]?.cross ?? 0) < (spare.edges[e.id]?.cross ?? 0) - 0.5));
  if (gave.length === 0) return null;
  const open = cols.filter((e) => !declaredIn(state, e) && !folded.has(e.id));
  return open.length === 0 ? null : `declared ${gave.map((e) => `${e.id} ${folded.has(e.id) ? "folded" : (l.edges[e.id]?.cross ?? 0).toFixed(1)}`).join(", ")} while undeclared ${open.map((e) => e.id).join(", ")} open`;
}

/** A column's minimum as give-way reads it: its edge's `cross.min` and the widest open setter's. */
export function minOf(state: DockState, e: DockEdge): number {
  const shown = e.items.filter((id) => state.items[id] && !state.items[id]!.closed);
  const set = shown.map((id) => state.items[id]!.forms.column?.[0]?.cross.min ?? 0);
  return Math.max(e.cross.min ?? 0, ...set);
}

/**
 * Clause 2, on one step of a walk down from `before` (one step wider) to `l`: a declared column that folds here was
 * within one step of its minimum before. `step` is the walk's step, px.
 */
export function clause2(state: DockState, before: DockLayout, l: DockLayout, step = 1): string | null {
  const now = foldedBy(l);
  const then = foldedBy(before);
  for (const e of givers(state)) {
    if (!declaredIn(state, e) || !now.has(e.id) || then.has(e.id)) continue;
    const w = before.edges[e.id]?.cross ?? 0;
    const min = minOf(state, e);
    if (w > min + step + 0.01) return `declared ${e.id} folded from ${w.toFixed(1)}, its minimum ${min}`;
  }
  return null;
}
