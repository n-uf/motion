/**
 * The frames of the property "A refused place never strands a slow pointer" as the landing model gave them before the
 * rule "Refusal holds no lane shut" reached past a refused place (`run.sh` puts that model's source in `.base-motion`):
 * per walk of `test/refused-entry-walks.ts`, a digest of every frame, of the frames with two or more lanes under the
 * pointer (and their count), and of the frame after the view moved. Writes `test/fixtures/refused-entry-before.json`.
 */
import { createHash } from "node:crypto";
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { it } from "vitest";
import { createLandingModel } from "../../.base-motion/packages/motion/src/drag/index.ts";
import { compared, sweep } from "../../test/refused-entry-walks.ts";

const here = dirname(fileURLToPath(import.meta.url));
const digest = (s) => createHash("sha1").update(s).digest("hex").slice(0, 16);

it("records the frames before", () => {
  const out = {};
  for (const w of sweep(createLandingModel)) {
    const c = compared(w);
    out[w.name] = { frames: w.frames.length, all: digest(c.all), twoLane: digest(c.twoLane), twoLaneCount: c.twoLaneCount, afterHide: digest(c.afterHide) };
  }
  writeFileSync(join(here, "../../test/fixtures/refused-entry-before.json"), `${JSON.stringify(out, null, 1)}\n`);
  console.log(`recorded ${Object.keys(out).length} walks`);
});
