/**
 * The motion recorder's layout runs (record/layout-runs.ts) glide: every item a run moves is drawn between where it
 * was and where it went, and no frame jumps (`checkNoJumps`). A run that gave its targets before a frame had shown its
 * items would record jumps (layout motion glides only from a place a frame has shown), and the old-vs-new comparison
 * of `layout-frames` would compare jumps. The held item's frames follow a pointer and are left out.
 */
import { describe, expect, it } from "vitest";
import * as clock from "../src/clock";
import * as layout from "../src/layout";
import { checkNoJumps } from "../src/testing";
import { SETTLE_DEFAULTS } from "../src/values";
import { drawnSamples, LAYOUT_RUNS, OMEGAS, playLayoutRun } from "../record/layout-runs";

type Box = { readonly x: number; readonly y: number; readonly width: number; readonly height: number };
/** A played run's log entry (record/layout-runs.ts playLayoutRun): a lay-out or a draw, at the fake clock's time. */
type Entry = { readonly t: number; readonly layOut?: string; readonly draw?: string; readonly frame?: { readonly drawn: Box } };
const same = (a: Box, b: Box): boolean => a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height;

describe("the recorder's layout runs glide", () => {
  for (const omega of OMEGAS)
    for (const run of LAYOUT_RUNS.filter((r) => !r.held))
      it(`${run.id}${omega ? ` omega ${omega}` : ""}`, () => {
        const { log } = playLayoutRun(run, clock, layout, omega);
        for (const [name, samples] of Object.entries(drawnSamples(log))) {
          const first = samples[0]!.rect, last = samples.at(-1)!.rect;
          // An item whose rect never moves (show and hide fades in place) has no glide to check here.
          if (same(first, last)) continue;
          const between = samples.some((s) => !same(s.rect, first) && !same(s.rect, last));
          expect(between, `glides: ${name} is drawn between where it was and where it went`).toBe(true);
          expect(checkNoJumps(samples, omega ?? SETTLE_DEFAULTS.omega).failures, `no jump: ${name}`).toEqual([]);
        }
      });

  it("the runs move the items the checks above read", () => {
    // A check that read no frames would pass emptily. A new moving run adds its items here.
    const moved = LAYOUT_RUNS.filter((r) => !r.held).flatMap((r) =>
      Object.entries(drawnSamples(playLayoutRun(r, clock, layout).log))
        .filter(([, s]) => !same(s[0]!.rect, s.at(-1)!.rect))
        .map(([name]) => `${r.id} ${name}`),
    );
    expect(moved, "moved items").toEqual(["one move a", "retarget mid-flight a", "resize a", "show now a", "three items a", "three items b", "three items c"]);
  });

  it("every retarget comes after a drawn frame of the glide it retargets", () => {
    // A retarget is an item's lay-out after its first target (the add's lay-out comes before both). Between the target
    // and the retarget a later frame must have drawn the item away from where that target found it: the glide was
    // under way. A step that retargets in the first target's own tick draws nothing in between.
    const retargets: string[] = [];
    for (const omega of OMEGAS)
      for (const run of LAYOUT_RUNS.filter((r) => !r.held)) {
        const log = playLayoutRun(run, clock, layout, omega).log as Entry[];
        const names = [...new Set(log.flatMap((e) => (e.layOut ? [e.layOut] : [])))];
        for (const name of names) {
          const outs = log.flatMap((e, i) => (e.layOut === name ? [i] : []));
          for (let k = 2; k < outs.length; k++) {
            const from = outs[k - 1]!, to = outs[k]!, t = log[from]!.t;
            const atTarget = log.slice(from).find((e) => e.draw === name)!.frame!.drawn;
            const glided = log.slice(from + 1, to).some((e) => e.draw === name && e.t > t && !same(e.frame!.drawn, atTarget));
            expect(glided, `retarget after a drawn frame: ${run.id}${omega ? ` omega ${omega}` : ""} ${name} retarget ${k - 1}`).toBe(true);
            if (!omega) retargets.push(`${run.id} ${name}`);
          }
        }
      }
    // A check that found no retarget would pass emptily. A new run that retargets adds its items here.
    expect(retargets, "retargets read").toEqual(["retarget mid-flight a", "retarget mid-flight a", "retarget mid-flight a", "resize a", "three items b"]);
  });

  it("no step acts in the tick of the step before it", () => {
    // Each step after the first that acts must come at least one frame after the last step that acted: `after` frames
    // before it, or `frames` after the one before. Else its part lands in the same tick and nothing of the one before is
    // ever drawn (a hide in its show's tick never fades in).
    for (const run of LAYOUT_RUNS) {
      let since: number | undefined;
      for (const [n, step] of run.steps.entries()) {
        since = since === undefined ? undefined : since + (step.after ?? 0);
        if (step.do) {
          if (since !== undefined) expect(since, `a frame before it acts: ${run.id} step ${n}`).toBeGreaterThan(0);
          since = 0;
        }
        since = since === undefined ? undefined : since + (step.frames ?? 0);
      }
    }
  });

  it("a jump after the loop sat idle is still a jump", () => {
    const at = { x: 0, y: 0, width: 100, height: 50 }, to = { x: 300, y: 0, width: 100, height: 50 };
    const log = [
      { t: 0, draw: "a", frame: { drawn: at, box: at } },
      { t: 1000, draw: "a", frame: { drawn: to, box: to } },
    ];
    const samples = drawnSamples(log).a!;
    expect(samples[1]!.t, "an idle gap counts as one frame").toBeCloseTo(1000 / 60);
    expect(checkNoJumps(samples, SETTLE_DEFAULTS.omega).ok, "the jump fails checkNoJumps").toBe(false);
  });
});
