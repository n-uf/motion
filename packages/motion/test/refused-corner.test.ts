/**
 * The clause "two lanes" of the property "A refused place never strands a slow pointer" (its other clauses run over
 * docking's hosts: `@n-uf/docking`'s `test/refused-entry.test.ts`): every frame with two or more lanes under the pointer
 * is the one before. The rule "Refusal holds no lane shut" reaches past a refused place only where the pointer is inside
 * exactly one lane; where two lie under it, the two gates decide as before.
 *
 * Over a corner host built by hand (`./refused-corner-walks`), where two lanes truly overlap. "Before" is the landing
 * model before the rule reached past a refused place, recorded by `scripts/refused-corner/run.sh` into
 * `fixtures/refused-corner-before.json`.
 */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { createLandingModel } from "../src/drag";
import { cornerSweep, twoLaneOf } from "./refused-corner-walks";

const here = dirname(fileURLToPath(import.meta.url));
const before = JSON.parse(readFileSync(join(here, "fixtures", "refused-corner-before.json"), "utf8")) as Record<string, { twoLane: string; twoLaneCount: number }>;
const digest = (s: string): string => createHash("sha1").update(s).digest("hex").slice(0, 16);

describe("a refused place never strands a slow pointer, at a corner", () => {
  const walks = cornerSweep(createLandingModel);
  const n = { twoLane: 0, walks: walks.length };

  it("refused place, two lanes: every frame with two or more lanes under the pointer is as before", () => {
    const bad: string[] = [];
    for (const w of walks) {
      const c = twoLaneOf(w);
      n.twoLane += c.twoLaneCount;
      const b = before[w.name];
      if (!b || c.twoLaneCount !== b.twoLaneCount || digest(c.twoLane) !== b.twoLane) bad.push(`${w.name}: two-lane frames differ`);
    }
    expect(bad, "refused place, two lanes").toEqual([]);
  });

  it("is not vacuous", () => {
    expect(Object.keys(before).length, "every walk recorded").toBe(walks.length);
    expect(n.twoLane, "two-lane frames").toBeGreaterThan(0);
  });
});
