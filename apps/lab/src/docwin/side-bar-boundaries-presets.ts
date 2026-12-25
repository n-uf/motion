/**
 * Vertical side-bar boundaries (`DockState.sideBars`, `DockEdge.sideBar`, `SideBarPlace`):
 * outer edge, seam between adjacent docked panel columns, and inner canvas-facing edge on `left` and `right`,
 * with vertical sliding along the boundary, solo-bar sliding home, `stay` under close/fold, narrow-window give-way
 * under `contentMin.chromeWidth`, and `v: 1` reload persistence.
 */
import type { StackForm } from "@n-uf/placement/stack";
import {
  closeItem,
  foldItem,
  moveTo,
  solve,
  type DockEdge,
  type DockItem,
  type DockState,
  type SideBarTemplate,
} from "@n-uf/docking";
import { dockDrag, targets } from "@n-uf/docking/drag";
import { readDockState, storeDockState } from "@n-uf/docking/storage";

const WIDTH = 1440;
const HEIGHT = 800;
const PAD = 12;

const PANEL_FORMS: readonly StackForm[] = [
  { kind: "open", main: { min: 140, natural: 300, grows: true }, cross: { natural: 240, min: 180 } },
  { kind: "header", main: { min: 32, natural: 32 }, cross: { natural: 240, min: 32 } },
  { kind: "rail", main: { min: 36, natural: 36 }, cross: { natural: 32 } },
];

const GROUP_ROW: readonly StackForm[] = [
  { kind: "row", main: { min: 120, natural: 160 }, cross: { natural: 36, min: 36 } },
  { kind: "icons", main: { min: 80, natural: 80 }, cross: { natural: 36, min: 36 } },
  { kind: "menu", main: { min: 28, natural: 28 }, cross: { natural: 36 } },
];

const GROUP_COL: readonly StackForm[] = [
  { kind: "icons", main: { min: 120, natural: 120 }, cross: { natural: 40, min: 40 } },
  { kind: "fold", main: { min: 36, natural: 36 }, cross: { natural: 40, min: 40 } },
  { kind: "menu", main: { min: 28, natural: 28 }, cross: { natural: 40 } },
];

function boundaryWindow(): DockState {
  const colTemplate = { accepts: ["panel"], cross: { min: 180, max: 400, rail: 32 }, gap: 8 };
  const barTemplate: SideBarTemplate = {
    accepts: ["group"],
    cross: { min: 40, max: 56, rail: 40 },
    gap: 8,
    pad: { start: 8, end: 8 },
    menu: { main: 28 },
  };
  const items: Record<string, DockItem> = {
    outline: { id: "outline", kind: "panel", used: 1, forms: { column: PANEL_FORMS } },
    browser: { id: "browser", kind: "panel", used: 2, forms: { column: PANEL_FORMS } },
    inspector: { id: "inspector", kind: "panel", used: 3, forms: { column: PANEL_FORMS } },
    toolsA: { id: "toolsA", kind: "group", used: 4, forms: { row: GROUP_ROW, column: GROUP_COL } },
    toolsB: { id: "toolsB", kind: "group", used: 5, forms: { row: GROUP_ROW, column: GROUP_COL } },
  };
  const edges: DockEdge[] = [
    { id: "top", side: "top", ring: 0, accepts: ["group"], items: ["toolsA", "toolsB"], cross: { min: 36, max: 44, rail: 36 }, gap: 8 },
    { id: "left-0", side: "left", ring: 0, column: true, items: ["outline"], ...colTemplate },
    { id: "left-1", side: "left", ring: 1, column: true, items: ["browser"], ...colTemplate },
    { id: "right-outer", side: "right", ring: 0, compact: true, accepts: ["group"], items: [], cross: { min: 40, max: 56, rail: 40 }, gap: 8 },
    { id: "right-0", side: "right", ring: 1, column: true, items: ["inspector"], ...colTemplate },
  ];
  return {
    stage: { x: 0, y: 0, width: WIDTH, height: HEIGHT },
    edges,
    items,
    floats: [],
    floatKinds: ["panel", "group"],
    columns: { left: colTemplate, right: colTemplate },
    rails: { left: { width: 32, accepts: ["panel"] }, right: { width: 32, accepts: ["panel"] } },
    sideBars: { left: barTemplate, right: barTemplate },
    contentMin: { width: 320, height: 240, chromeWidth: 240 },
    inset: { top: PAD, right: PAD, bottom: PAD, left: PAD },
    gutter: 8,
  };
}

function verticalSideBarBoundariesCase() {
  return {
    id: "vertical-side-bar-boundaries",
    title: "Vertical toolbars dock and slide at outer, seam, and inner panel boundaries",
    expected:
      "With `sideBars` declared on left and right, two panel columns on the left offer 3 vertical boundaries (outer, seam, inner) and the right side with a static outer bar offers its inner boundary; dragging onto the left seam slides smoothly along y (preview matches commit), lifting a solo seam toolbar keeps sliding live as home, closing or folding an adjacent panel keeps the vertical toolbar visible (`stay`), narrowing the window folds panels first under `contentMin.chromeWidth`, and reload persistence round-trips with zero dropped entries.",
    setup: () => undefined,
    check() {
      const bad: string[] = [];
      const base = boundaryWindow();
      const prev = solve(base);
      const ts = targets(base, "toolsA");
      const leftTs = ts.filter((t) => t.place.kind === "sideBar" && t.place.side === "left");
      const rightTs = ts.filter((t) => t.place.kind === "sideBar" && t.place.side === "right");
      if (leftTs.length !== 3) bad.push(`left boundaries=${leftTs.length} (expected 3)`);
      if (rightTs.length !== 1) bad.push(`right boundaries=${rightTs.length} (expected 1; static outer deduplicated)`);

      const drag = dockDrag(base, "toolsA", { previous: prev });
      const seam = drag.regions.lanes.find((l) => l.id === "sideBar:left:left-1");
      if (!seam || seam.spots.length !== 1 || !seam.spots[0]!.slide) {
        bad.push("left seam lane missing sliding spot");
      } else {
        const spot = seam.spots[0]!;
        const at560 = drag.after({ kind: "spot", spot: spot.id, point: { x: seam.hits[0]!.x + 4, y: 560 } });
        if (!at560.landing || Math.abs(at560.landing.y + at560.landing.height / 2 - 560) > 48) {
          bad.push("seam drop did not slide near y=560");
        }
        const reSolved = solve(at560.state, { previous: prev });
        if (Math.abs(reSolved.items.toolsA!.rect.y - at560.landing!.y) > 0.5) bad.push("preview/commit mismatch");

        // Solo-bar sliding home stays live on the committed seam bar.
        const soloDrag = dockDrag(at560.state, "toolsA", { previous: reSolved });
        const soloSpot = soloDrag.home ? soloDrag.regions.lanes.find((l) => l.id === soloDrag.home!.lane)?.spots[0] : undefined;
        if (!soloSpot?.slide) bad.push("solo seam bar lost sliding home");

        // Close & fold adjacent panel under stay.
        const closed = solve(closeItem(at560.state, "outline"));
        const folded = solve(foldItem(at560.state, "outline", true));
        if (!closed.items.toolsA?.edge || closed.items.toolsA.floating) bad.push("toolbar did not stay on closeItem");
        if (!folded.items.toolsA?.edge || folded.items.toolsA.floating) bad.push("toolbar did not stay on foldItem");

        // Narrow stage: panel columns fold while dynamic side bar stays open.
        const narrow = solve({ ...at560.state, stage: { x: 0, y: 0, width: 580, height: HEIGHT } });
        if (!narrow.items.toolsA?.edge || narrow.items.toolsA.rail) bad.push("toolbar folded on narrow stage");

        // Persistence round-trip.
        const withOuter = moveTo(at560.state, "toolsB", { kind: "sideBar", side: "left", ring: 0 });
        const stored = storeDockState(withOuter);
        const read = readDockState(stored, base);
        if (read.error || read.dropped.length > 0) bad.push(`store dropped: ${read.error ?? read.dropped.join(",")}`);
        if (JSON.stringify(storeDockState(read.state)) !== JSON.stringify(stored)) bad.push("re-store differed");
      }

      return {
        pass: bad.length === 0,
        now: bad.length === 0 ? "Left 3 boundaries (outer/seam/inner) & right 1 boundary (deduplicated); seam slide y=560, solo-bar sliding home, stay under close/fold/narrow, and v1 round-trip all passed." : `Broken: ${bad.join("; ")}.`,
      };
    },
  };
}

export function SIDE_BAR_BOUNDARIES_PRESETS() {
  return [verticalSideBarBoundariesCase()];
}
