/**
 * The boxes of a folding split tree: a fold's spine and open side, the rail a spine joins, and a rail's segments. Pure
 * geometry, read by the plan and by what draws it. Internal: see ./index.
 */
import type { Rect } from "../../geometry";
import type { Axis, Side } from "../../side";
import type { Split } from "../split";

/** A rail open on one edge: the fold heading it (its index in `folds`), its box, and where the open side next to it starts. */
export interface OpenRail {
  readonly fold: number;
  readonly rect: Rect;
  /** The open side's edge next to the rail: an x for a left or right rail, a y for a top or bottom one. */
  readonly boundary: number;
}

export type OpenRails = Readonly<Partial<Record<Side, OpenRail>>>;

/** No rail open: an area's own edges. */
export const NO_RAILS: OpenRails = {};

/** Px between two segments of one rail. */
export const SEGMENT_GAP = 2;
export const otherAxis = (axis: Axis): Axis => (axis === "x" ? "y" : "x");
export const lengthOf = (rect: Rect, axis: Axis): number => (axis === "x" ? rect.width : rect.height);
export const isPane = <K>(node: Split<K>): boolean => "pane" in node || node.master !== undefined;
export const sideEdges = (axis: Axis): readonly [Side, Side] => (axis === "x" ? ["left", "right"] : ["top", "bottom"]);
const nearPx = (a: number, b: number): boolean => Math.abs(a - b) <= 0.5;

/** Whether a fold in `rect` with its spine on `edge` sits right against `rail`, along its whole length. */
export function joinsRail(rail: OpenRail, rect: Rect, edge: Side): boolean {
  switch (edge) {
    case "left":
      return nearPx(rect.x, rail.boundary) && nearPx(rect.y, rail.rect.y) && nearPx(rect.height, rail.rect.height);
    case "right":
      return nearPx(rect.x + rect.width, rail.boundary) && nearPx(rect.y, rail.rect.y) && nearPx(rect.height, rail.rect.height);
    case "top":
      return nearPx(rect.y, rail.boundary) && nearPx(rect.x, rail.rect.x) && nearPx(rect.width, rail.rect.width);
    case "bottom":
      return nearPx(rect.y + rect.height, rail.boundary) && nearPx(rect.x, rail.rect.x) && nearPx(rect.width, rail.rect.width);
  }
}

/** Where the open side next to a rail on `edge` starts, given that side's box. */
export function railBoundary(openRect: Rect, edge: Side): number {
  switch (edge) {
    case "left":
      return openRect.x;
    case "right":
      return openRect.x + openRect.width;
    case "top":
      return openRect.y;
    case "bottom":
      return openRect.y + openRect.height;
  }
}

/** The spine's and the open side's boxes in a folded split's `rect`. */
export function foldBoxes(rect: Rect, axis: Axis, edge: Side, spine: number, gap: number): { spineRect: Rect; openRect: Rect } {
  if (axis === "x") {
    const spineWidth = Math.max(0, Math.min(spine, rect.width));
    const openWidth = Math.max(0, rect.width - spine - gap);
    return edge === "left"
      ? { spineRect: { x: rect.x, y: rect.y, width: spineWidth, height: rect.height }, openRect: { x: rect.x + rect.width - openWidth, y: rect.y, width: openWidth, height: rect.height } }
      : { spineRect: { x: rect.x + rect.width - spineWidth, y: rect.y, width: spineWidth, height: rect.height }, openRect: { x: rect.x, y: rect.y, width: openWidth, height: rect.height } };
  }
  const spineHeight = Math.max(0, Math.min(spine, rect.height));
  const openHeight = Math.max(0, rect.height - spine - gap);
  return edge === "top"
    ? { spineRect: { x: rect.x, y: rect.y, width: rect.width, height: spineHeight }, openRect: { x: rect.x, y: rect.y + rect.height - openHeight, width: rect.width, height: openHeight } }
    : { spineRect: { x: rect.x, y: rect.y + rect.height - spineHeight, width: rect.width, height: spineHeight }, openRect: { x: rect.x, y: rect.y, width: rect.width, height: openHeight } };
}

/**
 * A rail's (or a spine's) segments by weight, from its top or left end, each as long as its share, with up to
 * `SEGMENT_GAP` px between two. `axis` is the folded split's: a sideways fold's rail runs top to bottom.
 */
export function segments(rail: Rect, axis: Axis, weights: readonly number[]): Rect[] {
  const along = axis === "x";
  const length = along ? rail.height : rail.width;
  const gap = weights.length > 1 ? Math.min(SEGMENT_GAP, length / (weights.length * 4)) : 0;
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  const free = Math.max(0, length - gap * (weights.length - 1));
  const out: Rect[] = [];
  let offset = 0;
  weights.forEach((weight, index) => {
    const part = index === weights.length - 1 ? Math.max(0, length - offset) : (free * weight) / total;
    out.push(along ? { x: rail.x, y: rail.y + offset, width: rail.width, height: part } : { x: rail.x + offset, y: rail.y, width: part, height: rail.height });
    offset += part + gap;
  });
  return out;
}

/** A length along each axis. */
export interface Lengths {
  readonly x: number;
  readonly y: number;
}

/**
 * What a node's box is known to measure whatever the ratios: the length counted for it (what its parent's decision
 * guarantees it) and the most it can measure (the area cut by the needs of what sits beside it).
 */
export interface Room {
  readonly counted: Lengths;
  readonly most: Lengths;
}

/** The room of a box nothing outside it constrains: counted and at most its own size. */
export const wholeRoom = (rect: Rect): Room => ({ counted: { x: rect.width, y: rect.height }, most: { x: rect.width, y: rect.height } });

/** `lengths` with `axis` set to `value`. */
export const withLength = (lengths: Lengths, axis: Axis, value: number): Lengths => (axis === "x" ? { x: value, y: lengths.y } : { x: lengths.x, y: value });
