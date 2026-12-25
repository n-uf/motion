/** The templates a side's dynamic edges are made from: every column and side bar the state makes is made here. */
import type { ColumnTemplate, DockEdge, SideBarTemplate } from "../model";

/** Shared fields copied from a column or side-bar template onto a new dynamic edge. */
const dynamicBaseFrom = (t: ColumnTemplate | SideBarTemplate, id: string, side: "left" | "right", ring: number, items: readonly string[]): DockEdge => ({
  id,
  side,
  ring,
  accepts: t.accepts,
  items,
  cross: t.cross,
  ...(t.gap !== undefined ? { gap: t.gap } : {}),
  ...(t.pad ? { pad: t.pad } : {}),
  ...(t.menu ? { menu: t.menu } : {}),
  ...(t.zoneAccepts ? { zoneAccepts: t.zoneAccepts } : {}),
  ...(t.hitBand !== undefined ? { hitBand: t.hitBand } : {}),
});

/**
 * A dynamic column made from its side's template: every column the state makes (a drop on a column line, `moveTo` a new
 * column, `dockHome`, a stored column `readDockState` reads back) is made here, so each takes every template field
 * (`accepts`, `cross`, `gap`, `pad`, `menu`, `zoneAccepts`, `hitBand`).
 */
export const columnFromTemplate = (t: ColumnTemplate, id: string, side: "left" | "right", ring: number, items: readonly string[]): DockEdge => ({
  ...dynamicBaseFrom(t, id, side, ring, items),
  column: true,
});

/**
 * A dynamic vertical side toolbar bar made from its side's template (`DockState.sideBars[side]`): every dynamic side
 * bar the state makes (a drop on a vertical side-bar boundary, `moveTo` a `SideBarPlace`, `dockHome`, or a stored side
 * bar `readDockState` reads back) is made here.
 */
export const sideBarFromTemplate = (t: SideBarTemplate, id: string, side: "left" | "right", ring: number, items: readonly string[]): DockEdge => ({
  ...dynamicBaseFrom(t, id, side, ring, items),
  ...(t.compact === true ? { compact: true } : {}),
  ...(t.zones ? { zones: t.zones } : {}),
  ...(t.priority !== undefined ? { priority: t.priority } : {}),
  ...(t.outsideInset === true ? { outsideInset: true } : {}),
  sideBar: true,
});
