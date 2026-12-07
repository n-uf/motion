/**
 * The names a guide mark and a spot go by (`src/guide-places.ts`), on made-up ids: a mark's place is its id less its lane,
 * its kind and its pieces' suffixes (a cut piece `~c1` / `~l1`, a second box `~2`, a refused stretch's piece `#1`, in any
 * order), a striped end's `:before` / `:after` too; and a spot's place goes by the names its marks carry. No window is
 * needed: the ids are the contract `guides()` finds the marks of the place a pointer holds by.
 */
import { describe, expect, it } from "vitest";
import { placeKeys, placeOf, withoutPieces } from "../src/guide-places";

describe("a mark's place", () => {
  it("is its id less the lane and the kind", () => {
    expect(placeOf("left-1/box/annotations|$", "left-1")).toBe("annotations|$");
    expect(placeOf("left-0/line/^|pages", "left-0")).toBe("^|pages");
    expect(placeOf("column:left:left-1:inner/box/column:left:left-1:inner/line", "column:left:left-1:inner")).toBe("column:left:left-1:inner/line");
  });

  it("less every piece suffix, in any order: a cut piece, a second box, a refused stretch's piece", () => {
    for (const suffix of ["~c1", "~l2", "~2", "#1", "#12", "#1~c1", "~2#1", "#1~2~c3"]) expect(placeOf(`top/box/A|B${suffix}`, "top"), suffix).toBe("A|B");
    expect(withoutPieces("A|B#1~c2")).toBe("A|B");
    // (A name with no piece keeps its characters: a `~` or a `#` not at the end is part of it.)
    expect(withoutPieces("A~x|B")).toBe("A~x|B");
  });

  it("goes by the box for a striped end, with or without its pieces", () => {
    for (const id of ["top/hatch/A|B:before", "top/hatch/A|B:after", "top/hatch/A|B:before~c1", "top/hatch/A|B#1:after", "top/hatch/A|B#1:before~c2"]) expect(placeOf(id, "top"), id).toBe("A|B");
  });

  it("keeps a box's own `:before` / `:after` (the room beside the held item is a place of its own name)", () => {
    expect(placeOf("top/box/A|B:before#1", "top")).toBe("A|B:before");
  });
});

describe("a spot's place", () => {
  it("is the names its marks carry: its id less lane and zone, less a sliding spot's @slide, or whole", () => {
    expect(placeKeys("left-0/start/pages|$", "left-0")).toEqual(["pages|$", "left-0/start/pages|$"]);
    expect(placeKeys("rail-left/start/zoom|$@slide", "rail-left")[0]).toBe("zoom|$");
    expect(placeKeys("left-1/start", "left-1")).toEqual(["^|$"]);
    expect(placeKeys("column:left:left-1:inner/line", "column:left:left-1:inner")).toContain("column:left:left-1:inner/line");
  });

  it("matches the place of each of its marks, whatever their pieces", () => {
    const spot = "bar:top/start/A|B@slide";
    for (const id of ["bar:top/box/A|B", "bar:top/box/A|B#1", "bar:top/box/A|B~c1", "bar:top/hatch/A|B:before", "bar:top/hatch/A|B#1:after~l1"]) expect(placeKeys(spot, "bar:top"), id).toContain(placeOf(id, "bar:top"));
  });
});
