/**
 * A window with two columns on the left and one on the right, for the side column cap (`DockState.sideColumns`): `a`
 * in the outer left column (300 px wide), `b` in the inner left column (350), `c` alone on the right (350); every
 * panel's minimum 280, a declared rail on each side (32), gaps and gutter 12, inset 12 while a panel is docked, the
 * content's minimum width 320. Height 900, so only width gives way.
 */
import type { StackForm } from "@n-uf/placement/stack";
import type { DockEdge, DockItem, DockState } from "../src";

const MIN = 280;
const NATURAL = { a: 300, b: 350, c: 350 } as const;

const panelForms = (natural: number): StackForm[] => [
  { kind: "open", main: { min: 120, natural: 300, grows: true }, cross: { natural, min: MIN } },
  { kind: "header", main: { min: 32, natural: 32 }, cross: { natural, min: 32 } },
  { kind: "rail", main: { min: 36, natural: 36 }, cross: { natural: 32 } },
];

export const TEMPLATE = { accepts: ["panel"], cross: { min: MIN, max: 640, rail: 32 }, gap: 12 } as const;

/** A dynamic column edge of the template. */
export const col = (id: string, side: "left" | "right", ring: number, members: string[]): DockEdge => ({ id, side, ring, column: true, items: members, ...TEMPLATE, accepts: [...TEMPLATE.accepts] });

/** A panel of the window's shape, `natural` px wide. */
export const capPanel = (id: string, used: number, natural = 300): DockItem => ({
  id,
  kind: "panel",
  used,
  forms: { column: panelForms(natural) },
  floatSizes: { column: { width: natural, height: 440 } },
  floatMin: { width: MIN, height: 160 },
});

export interface WindowOptions {
  readonly used?: { readonly a: number; readonly b: number; readonly c: number };
  readonly sideColumns?: number | "one";
  /** A panel `d` floating over the content. */
  readonly floating?: boolean;
}

/** The window at `width`, `used` defaulting to the order the panels open in (a, then b, then c). */
export function capWindow(width: number, o: WindowOptions = {}): DockState {
  const used = o.used ?? { a: 1, b: 2, c: 3 };
  const items: Record<string, DockItem> = {};
  for (const id of ["a", "b", "c"] as const) items[id] = capPanel(id, used[id], NATURAL[id]);
  if (o.floating) items.d = capPanel("d", 0);
  return {
    stage: { x: 0, y: 0, width, height: 900 },
    edges: [col("left-0", "left", 0, ["a"]), col("left-1", "left", 1, ["b"]), col("right-0", "right", 0, ["c"])],
    items,
    floats: o.floating ? [{ id: "d", rect: { x: width / 2 - 150, y: 200, width: 300, height: 400 } }] : [],
    floatKinds: ["panel"],
    columns: { left: { ...TEMPLATE, accepts: [...TEMPLATE.accepts] }, right: { ...TEMPLATE, accepts: [...TEMPLATE.accepts] } },
    rails: { left: { width: 32, accepts: ["panel"] }, right: { width: 32, accepts: ["panel"] } },
    contentMin: { width: 320, height: 240 },
    handFold: "ride",
    inset: { top: 12, right: 12, bottom: 12, left: 12 },
    insetWhen: "docked",
    gutter: 12,
    ...(o.sideColumns !== undefined ? { sideColumns: o.sideColumns } : {}),
  };
}
