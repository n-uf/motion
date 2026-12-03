/**
 * Windows with more folded panels than a rail holds: a side's declared rail strip, in either rail mode, and a column drawn
 * as a rail with a toolbar. Shared by the crowded-rail tests and the old-vs-new corpus.
 */
import type { StackForm } from "@n-uf/placement/stack";
import type { DockItem, DockState, RailMode } from "../src";

/** The crowd's ids, top to bottom. */
export const CROWD = ["a", "b", "c", "d", "e", "f", "g", "h"] as const;
/** A crowd panel's tile length, px. */
export const TILE = 58;
/** A crowd panel's title length, px: longer than its tile, a little more for each later panel. */
export const titleOf = (i: number): number => 90 + 5 * i;

export interface CrowdOptions {
  /** The side's rail mode (default titles). */
  readonly mode?: RailMode;
  /** Each panel's use age, by id (default: its place, 1 to 8). */
  readonly used?: Readonly<Record<string, number>>;
  /** Each panel's priority, by id. */
  readonly priority?: Readonly<Record<string, number>>;
  /** Each panel's kept flag, by id. */
  readonly kept?: readonly string[];
  /** The ids folded, by hand (default every one). */
  readonly ids?: readonly string[];
  /** One more panel docked open in the right column, to drag onto the rail (default none). */
  readonly extra?: boolean;
  /** `foldedColumnDrop: "end"`. */
  readonly endDrop?: boolean;
  /** The rail's » entry size along it (`RailSpec.menu.main`; default none given). */
  readonly entry?: number;
}

/** A crowd panel: open, header, its title rail form, then its tile; no menu form of its own. */
export function crowdPanel(id: string, i: number, more: Partial<DockItem> = {}): DockItem {
  const column: StackForm[] = [
    { kind: "open", main: { min: 120, natural: 300, grows: true }, cross: { natural: 280, min: 200 } },
    { kind: "header", main: { min: 34, natural: 34 }, cross: { natural: 280, min: 32 } },
    { kind: "rail", main: { min: titleOf(i), natural: titleOf(i) }, cross: { natural: 32 }, title: true },
    { kind: "rail", main: { min: TILE, natural: TILE }, cross: { natural: 32 } },
  ];
  return { id, kind: "panel", used: i + 1, forms: { column }, floatSizes: { column: { width: 280, height: 440 } }, ...more } as DockItem;
}

/**
 * Eight panels, each in a dynamic column of its own on the left, folded by hand into the left rail strip; the stage
 * `height` px tall. With `extra`, a ninth panel, `z`, stands open in the right column.
 */
export function crowdedRail(height: number, o: CrowdOptions = {}): DockState {
  const ids = o.ids ?? CROWD;
  const items: Record<string, DockItem> = {};
  CROWD.forEach((id, i) => {
    if (!ids.includes(id)) return;
    items[id] = crowdPanel(id, i, {
      used: o.used?.[id] ?? i + 1,
      from: 1,
      ...(o.priority?.[id] !== undefined ? { priority: o.priority[id] } : {}),
      ...(o.kept?.includes(id) ? { kept: true } : {}),
    });
  });
  if (o.extra) items.z = crowdPanel("z", 8, { used: 20 });
  const template = { accepts: ["panel"], cross: { min: 200, max: 560, rail: 32 }, gap: 0 };
  const left = ids.map((id, i) => ({ id: `left-${id}`, side: "left" as const, ring: i, column: true, items: [id], ...template }));
  return {
    stage: { x: 0, y: 0, width: 1440, height },
    edges: [...left, ...(o.extra ? [{ id: "right-0", side: "right" as const, ring: 0, column: true, items: ["z"], ...template }] : [])],
    items,
    floats: [],
    floatKinds: ["panel"],
    columns: { left: template, right: template },
    rails: { left: { width: 32, accepts: ["panel"], ...(o.entry !== undefined ? { menu: { main: o.entry } } : {}) }, right: { width: 32, accepts: ["panel"] } },
    ...(o.mode ? { railModes: { left: o.mode } } : {}),
    ...(o.endDrop ? { foldedColumnDrop: "end" as const } : {}),
    contentMin: { width: 320, height: 240 },
    gutter: 0,
  } as DockState;
}

/**
 * Eight crowd panels and a toolbar in one left column drawn as a rail (every panel folded by hand to its header, so
 * nothing sets the width), the stage `height` px tall. The toolbar's forms are icons, a fold and its own menu form, at the
 * control ladder's ranks (icons 300, fold 500, menu 600); `pinned` puts its fold and menu at level 1, as the ladder's
 * `keep: 1` does.
 */
export function crowdedColumnRail(height: number, o: { readonly pinned?: boolean; readonly mode?: RailMode } = {}): DockState {
  const items: Record<string, DockItem> = {};
  CROWD.forEach((id, i) => (items[id] = crowdPanel(id, i, { from: 1 })));
  const pin = o.pinned ? { level: 1 } : {};
  items.tools = {
    id: "tools",
    kind: "group",
    used: 4.5,
    forms: {
      column: [
        { kind: "icons", main: { min: 84, natural: 84 }, cross: { natural: 28 }, rank: 300 },
        { kind: "fold", main: { min: 40, natural: 40 }, cross: { natural: 28 }, rank: 500, ...pin },
        { kind: "menu", main: { min: 0, natural: 0 }, cross: { natural: 0 }, rank: 600, ...pin },
      ],
    },
  } as DockItem;
  return {
    stage: { x: 0, y: 0, width: 1440, height },
    edges: [{ id: "left", side: "left", ring: 0, accepts: ["panel", "group"], items: [...CROWD, "tools"], cross: { min: 160, max: 480, rail: 32 }, menu: { main: 28 } }],
    items,
    floats: [],
    floatKinds: ["panel", "group"],
    ...(o.mode ? { railModes: { left: o.mode } } : {}),
  } as DockState;
}
