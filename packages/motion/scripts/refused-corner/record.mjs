/**
 * The frames of the clause "two lanes" (`test/refused-corner.test.ts`) as the landing model gave them before the rule
 * "Refusal holds no lane shut" reached past a refused place (`run.sh` puts that model's source in `.base-motion`): per
 * walk of `test/refused-corner-walks.ts`, a digest of the frames with two or more lanes under the pointer, and their
 * count. Writes `test/fixtures/refused-corner-before.json`.
 */
import { createHash } from "node:crypto";
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { it } from "vitest";
import { createLandingModel } from "../../.base-motion/packages/motion/src/drag/index.ts";
import { cornerSweep, twoLaneOf } from "../../test/refused-corner-walks.ts";

const here = dirname(fileURLToPath(import.meta.url));
const digest = (s) => createHash("sha1").update(s).digest("hex").slice(0, 16);

it("records the frames before", () => {
  const out = {};
  for (const w of cornerSweep(createLandingModel)) {
    const c = twoLaneOf(w);
    out[w.name] = { twoLane: digest(c.twoLane), twoLaneCount: c.twoLaneCount };
  }
  writeFileSync(join(here, "../../test/fixtures/refused-corner-before.json"), `${JSON.stringify(out, null, 1)}\n`);
  console.log(`recorded ${Object.keys(out).length} walks`);
});
