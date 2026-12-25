/** The landing rows' windows, 1080×640: toolbars on bars and a rail, a rail beside a panel column, an empty corner. */
import { rect } from "@n-uf/placement";
import type { DockEdge, DockItem, DockState } from "../index";
import { form } from "./world";

export const group = (id: string, used: number): DockItem => ({
  id,
  kind: "group",
  used,
  forms: { row: [form("row", 180, 200, 28), form("icons", 84, 84, 28), form("menu", 0, 0, 0)], column: [form("icons", 84, 84, 28), form("menu", 0, 0, 0)] },
});
const bar = (id: string, side: "top" | "bottom", ring: number, items: string[]): DockEdge => ({ id, side, ring, accepts: ["group"], items, cross: { min: 36, max: 36, rail: 36 }, gap: 4, pad: { start: 8, end: 8 } });

/**
 * A 1080×640 window: a top bar (y 0–36) with `top` in it, a bottom bar (y 604–640) with `bottom`, and a toolbar rail at
 * the left (x 0–30, from y 36) with tools and zoom.
 */
export function landingWindow(top: string[] = ["a"], bottom: string[] = []): DockState {
  const ids = ["tools", "zoom", ...top, ...bottom];
  return {
    stage: rect(0, 0, 1080, 640),
    edges: [bar("top", "top", 0, top), bar("bottom", "bottom", 0, bottom), { id: "rail-left", side: "left", ring: 0, accepts: ["group"], items: ["tools", "zoom"], cross: { min: 30, max: 30, rail: 30 }, compact: true }],
    items: Object.fromEntries(ids.map((id, i) => [id, group(id, i + 1)])),
    floats: [],
    floatKinds: ["group"],
  };
}
/**
 * A 1080×640 window: a bottom bar (y 604–640) with `bottom` in it, a panel column at the left (Pages, 260 px wide) that
 * takes toolbars nowhere, and an empty toolbar rail at the left (not drawn; 30 px once a toolbar lands in it) whose drop
 * strip lies over the column's outer 30 px. The rest of the window (x past 260) is open space.
 */
export function railBesideColumn(bottom: string[] = ["a"]): DockState {
  const pages: DockItem = { id: "pages", kind: "panel", used: 9, forms: { column: [form("open", 120, 240, 240, { grows: true, crossMin: 180 }), form("header", 28, 28, 240, { crossMin: 60 }), form("rail", 28, 28, 30), form("menu", 0, 0, 0)], row: [form("header", 120, 160, 28), form("menu", 0, 0, 0)] } };
  return {
    stage: rect(0, 0, 1080, 640),
    edges: [
      bar("bottom", "bottom", 0, bottom),
      { id: "rail-left", side: "left", ring: 0, accepts: ["group"], items: [], cross: { min: 30, max: 30, rail: 30 }, compact: true, zones: ["start"] },
      { id: "left-0", side: "left", ring: 1, column: true, accepts: ["panel"], items: ["pages"], cross: { min: 200, max: 480, rail: 32 }, gap: 12, hitBand: "middle" },
    ],
    items: { ...Object.fromEntries(bottom.map((id, i) => [id, group(id, i + 1)])), pages },
    floats: [],
    floatKinds: ["group"],
  };
}
/**
 * A 1080×640 window: an empty top bar (not drawn; 36 px once a toolbar lands in it), an empty toolbar rail at the left
 * (not drawn; 30 px), whose bands overlap at the top-left corner, and a bottom bar (y 604–640) with `bottom` in it.
 */
export function emptyCorner(bottom: string[] = ["b"]): DockState {
  return {
    stage: rect(0, 0, 1080, 640),
    edges: [bar("top", "top", 0, []), bar("bottom", "bottom", 0, bottom), { id: "rail-left", side: "left", ring: 0, accepts: ["group"], items: [], cross: { min: 30, max: 30, rail: 30 }, compact: true, zones: ["start"] }],
    items: Object.fromEntries(bottom.map((id, i) => [id, group(id, i + 1)])),
    floats: [],
    floatKinds: ["group"],
  };
}
