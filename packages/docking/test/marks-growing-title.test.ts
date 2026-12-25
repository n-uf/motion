/**
 * A growing fixed title's drawn pixels are occupied, not free room: no mark lies over an item its lane draws, a title filling
 * its bar included, at rest and in every held place's layout. The marks read `DockItemLayout.rect` of the layout they are
 * drawn in, never the length the title would keep (`reservedRect`). A drop beside the title may still take its growth (that
 * is the places' room, decision 0005): the guide there is a line at the title's drawn end, or, where the room beside it
 * is wide enough for a box, the box with a striped end (`givesWay`) at the title's side when the title gives way.
 */
import { describe, expect, it } from "vitest";
import type { Rect } from "@n-uf/placement";
import { dockDrag, HATCH_END, reservedRect, solve, type DockLaneMark, type DockLayout, type DockState } from "../src";
import { windowState } from "./fixture";
import { modelState } from "./model-window";

const overlaps = (a: Rect, b: Rect): boolean => Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x) > 1e-6 && Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y) > 1e-6;
const movable = (s: DockState): string[] => Object.keys(s.items).filter((id) => !s.items[id]!.fixed && !s.items[id]!.closed);
/** Whether the title draws more than it keeps: it has grown. */
const grown = (s: DockState, l: DockLayout): boolean => !!l.items.title && l.items.title.rect.width > reservedRect(s, l, "title").width + 1;

/** Each layout of a drag of `id` with its marks: at rest (the held item lifted), and with each spot held. */
function* framesOf(s: DockState, id: string, stretchPositions: "free" | "pitched"): Generator<{ at: string; layout: DockLayout; marks: readonly DockLaneMark[]; guides: readonly DockLaneMark[]; lifted: boolean }> {
  const drag = dockDrag(s, id, { previous: solve(s), stretchPositions });
  const all = (held: Parameters<typeof drag.after>[0]) => drag.guides({ held, room: held !== null, guides: drag.regions.lanes.map((l) => ({ lane: l.id, held })) });
  const rest = drag.after(null);
  yield { at: "at rest", layout: rest.layout, marks: rest.marks, guides: all(null), lifted: true };
  for (const sp of drag.regions.lanes.flatMap((l) => l.spots)) {
    const held = { kind: "spot" as const, spot: sp.id, point: { x: sp.landing.x + sp.landing.width / 2, y: sp.landing.y + sp.landing.height / 2 } };
    const a = drag.after(held);
    yield { at: `${sp.id} held`, layout: a.layout, marks: a.marks, guides: all(held), lifted: false };
  }
}

describe("marks beside a growing title", () => {
  it("a title filling its bar has a line at its end, no box over it, and the drop there still takes its growth", () => {
    const s = windowState();
    const seen = solve(s);
    const title = seen.items.title!.rect;
    expect(grown(s, seen)).toBe(true);
    const drag = dockDrag(s, "views", { previous: seen });
    const lane = drag.regions.lanes.find((l) => l.id === "titlebar")!;
    expect(lane.marks.map((m) => [m.id, m.kind])).toEqual([["titlebar/line/title|controls", "line"]]);
    expect(lane.marks[0]!.rect.x).toBeCloseTo(title.x + title.width, 6);
    // The place is as it was: its landing lies in the title's growth, and the title gives way to it.
    const sp = lane.spots.find((x) => x.slide)!;
    expect(sp.slide!.from).toBeLessThan(title.x + title.width - 200);
    const held = drag.after({ kind: "spot", spot: sp.id, point: { x: sp.slide!.from + 300, y: title.y + 10 } });
    expect(held.layout.items.title!.rect.width).toBeLessThan(title.width - 200);
  });

  it("over the generated windows, no mark of a drawn lane lies over an item drawn there, as given or as a frame's guides", () => {
    let titles = 0;
    let striped = 0;
    for (let seed = 1; seed <= 60; seed++) {
      const s = modelState(seed, seed % 2 === 0, seed % 3 === 0);
      if (!s.items.title) continue;
      for (const id of movable(s).slice(0, 4)) {
        for (const mode of ["free", "pitched"] as const) {
          for (const f of framesOf(s, id, mode)) {
            if (grown(s, f.layout)) titles++;
            for (const m of [...f.marks, ...f.guides]) {
              if ((f.layout.edges[m.lane]?.cross ?? 0) <= 1e-6) continue;
              for (const [iid, it] of Object.entries(f.layout.items)) {
                if (it.edge !== m.lane || it.floating || (f.lifted && iid === id)) continue;
                expect(overlaps(m.rect, it.rect), `model ${seed}, ${id} ${mode}, ${f.at}: ${m.id} over ${iid}`).toBe(false);
              }
              if (m.givesWay !== "title") continue;
              // The title gives way to the drop: a striped end inside its room's box, at the title's drawn end.
              striped++;
              const t = f.layout.items.title!.rect;
              expect([m.kind, m.rect.width <= HATCH_END + 1e-6, m.rect.x >= t.x + t.width - 1e-6], `model ${seed}, ${id}, ${f.at}: ${m.id}`).toEqual(["hatch", true, true]);
            }
          }
        }
      }
    }
    expect(titles).toBeGreaterThan(100);
    expect(striped).toBeGreaterThan(0);
  });
});
