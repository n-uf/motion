/**
 * The target model's property check (`./target-model-check`) over the flush windows whose columns split panels in halves
 * and the windows whose panels drop into their side's rail through a strip. The other windows, and the hand-made ones:
 * `./target-model.test.ts`.
 */
import { describe, expect, it } from "vitest";
import { bandSweep, chunks, range, sweep, SWEEP_TIMEOUT, totals } from "./target-model-check";

describe("the target model's property check, flush halves and rail strips", () => {
  bandSweep(true);

  // The flush windows are the ride mode: hand folds ride (`handFold: "ride"`), so a strip's drop rides over an open column.
  for (const [flush, middle] of [
    [false, false],
    [true, false],
    [false, true],
    [true, true],
  ] as const) {
    const all = totals();
    const mode = `${flush ? "flush " : ""}${middle ? "middle " : ""}`;
    for (const seeds of chunks(flush ? 300 : 120)) {
      it(`windows whose panels drop into their side's rail through a strip (DockState.railDrop)${mode ? `, ${mode.trim()}` : ""}, riding folds included, keep every category at zero, the strip included, ${range(seeds)}`, () => sweep(all, mode, seeds, flush, middle, true), SWEEP_TIMEOUT);
    }
    it(`DockState.railDrop${mode ? `, ${mode.trim()}` : ""}: the sweep reaches enough strip points`, () => {
      expect(all.stripPoints).toBeGreaterThan(500);
    });
  }
});
