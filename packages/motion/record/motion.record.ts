/**
 * The motion recorder (docs/old-vs-new.md): the public outputs of `@n-uf/motion` over a fixed corpus, written as
 * canonical JSON to `OVN_OUT`. Run through `pnpm old-vs-new <base>`, or alone:
 * `OVN_OUT=/tmp/motion.json pnpm --filter @n-uf/motion exec vitest run --config record/vitest.config.ts`.
 *
 * The corpus:
 * - the landing model's frames over every landing-case row (`@n-uf/docking/testing`'s `LANDING_CASES`, played by its
 *   `createLandingHost` over `createLandingModel`), at the default and at pitched stretches;
 * - `createLayoutMotion`'s frames over scripted runs on the fake clock (layout-runs.ts: a move, a retarget mid-flight,
 *   a resize, a show and a hide, several items, a held item), every frame's draw and every lay-out; each run draws a
 *   frame after its adds, so its targets glide from where the items were shown;
 * - the animators' samples: settle, spring and tween over a few starts and targets.
 *
 * Old commits: every call goes through `attempt` and every module through `load`, so a helper or export the old code
 * lacks records `{ absent }` and a call that throws records `{ threw }`; nothing stops the run.
 */
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, it } from "vitest";
import { load, need, outFile, recorder } from "../../../record/canon";
import { LAYOUT_RUNS, OMEGAS, playLayoutRun } from "./layout-runs";

const pkg = fileURLToPath(new URL("..", import.meta.url));
const src = (f: string): string => join(pkg, "src", f);

type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any -- the code under record has whatever API its commit has

const rect = (x: number, y: number, width: number, height: number): Any => ({ x, y, width, height });

describe("record motion", () => {
  it("writes the outputs", async () => {
    const out = recorder("motion");
    const drag: Any = await load(src("drag/index.ts"));
    const clock: Any = await load(src("clock/index.ts"));
    const layout: Any = await load(src("layout/index.ts"));
    const values: Any = await load(src("values/index.ts"));
    const testing: Any = await load(join(pkg, "..", "docking", "src", "testing", "index.ts"));

    // --- the landing model over the landing-case rows -------------------------------------------------------------
    out.attempt("corpus", "landing rows", () => ({ rows: need(testing?.LANDING_CASES, "docking/testing LANDING_CASES").length }));
    for (const stretchPositions of [undefined, "pitched"] as const)
      for (const row of testing?.LANDING_CASES ?? []) {
        const id = `${row.id}${stretchPositions ? ` [${stretchPositions}]` : ""}`;
        out.attempt("landing-frames", id, () => {
          const host = need(testing.createLandingHost, "docking/testing createLandingHost")({ landing: need(drag?.createLandingModel, "createLandingModel"), ...(stretchPositions ? { stretchPositions } : {}) });
          const played = host.play(row);
          return { frames: played.frames, lengthOfRun: played.frames.length };
        });
      }

    // --- the layout motion over scripted runs (layout-runs.ts: each draws a frame after its adds, then plays) --------
    for (const omega of OMEGAS) {
      for (const run of LAYOUT_RUNS) {
        const id = `${run.id}${omega ? ` omega ${omega}` : ""}`;
        out.attempt("layout-frames", id, () => {
          const { log, items } = playLayoutRun(run, clock, layout, omega);
          return { log, drawn: Object.fromEntries(Object.entries(items).map(([k, it]) => [k, { drawn: it.drawn, target: it.target, settled: it.settled, shown: it.shown }])) };
        });
      }
    }

    // --- the animators --------------------------------------------------------------------------------------------
    for (const [kind, make] of [
      ["settle", (a: Any) => need(values?.createSettle, "createSettle")(a, { omega: 25 })],
      ["spring", (a: Any) => need(values?.createSpring, "createSpring")(a, {})],
      ["tween", (a: Any) => need(values?.createTween, "createTween")(a, { duration: 300 })],
    ] as const)
      for (const [from, to] of [[0, 100], [200, -50], [rect(0, 0, 100, 50), rect(300, 80, 160, 90)]] as const)
        out.attempt("animator", `${kind} ${JSON.stringify(from)} -> ${JSON.stringify(to)}`, () => {
          const a = make(from);
          a.setTarget(to);
          const samples: Any[] = [];
          for (let i = 0; i < 60; i++) {
            a.step(1 / 60);
            if (i % 3 === 0) samples.push({ value: a.value, velocity: a.velocity, settled: a.settled });
          }
          return samples;
        });

    const written = out.write(outFile("motion"));
    console.log(`motion: ${written} outputs`);
  });
});
