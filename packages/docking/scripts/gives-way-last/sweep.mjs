/**
 * Before and after for `givesWayLast`: this checkout's solver against a base release's (`run.sh <base>` bundles both,
 * the base's `src` taken from git), over the two host scenes (values A / B) and the one-layout sweep's windows.
 *
 * Counted per group, in layouts (every item's rect and form, every edge's width and fold, the content) and in drag
 * targets (each panel's `targets()`: ids and hit rects):
 * - **none:** no declaration, every kept variant (none, each panel, all): the head must equal the base;
 * - **all:** every panel declared, every kept variant: the head must equal the base without a declaration;
 * - **mixed:** one or two panels declared: the head against the base without a declaration (the change itself).
 * Each host scene is walked 1440 → 400 → 1440 px, 1 px a step, with `previous`, in four use orders, plus a fresh solve
 * at each width; targets every 20 px. Prints the counts and the first differences (and writes them to `SWEEP_OUT`
 * when set), and fails when none or all differ.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";
import * as base from "../../.base-src/index.ts";
import * as head from "../../src/index.ts";
import { sweepWindows } from "../../test/one-layout-windows.ts";

const here = dirname(fileURLToPath(import.meta.url));
const raw = JSON.parse(readFileSync(join(here, "../../test/fixtures/give-way-host-scenes.json"), "utf8"));
const SCENES = { A: { s: raw.a, frame: 26 }, B: { s: raw.b, frame: 24 } };
const PANELS = ["pages", "annotations", "findings"];
const USES = { "pages-oldest": [], "annotations-recent": ["annotations"], "pages-recent": ["pages"], "findings-oldest": ["pages", "annotations"] };
const KEPT = [[], ["findings"], ["annotations"], ["pages"], PANELS];
const MIXED = [["findings"], ["pages"], ["annotations"], ["pages", "findings"], ["annotations", "findings"]];

const r = (v) => Math.round(v * 10) / 10;
const drawn = (l) =>
  [
    ...Object.entries(l.items).map(([id, it]) => `${id}:${r(it.rect.x)},${r(it.rect.y)},${r(it.rect.width)},${r(it.rect.height)}:${it.form}${it.rail ? ":rail" : ""}`).sort(),
    ...Object.entries(l.edges).map(([id, e]) => `${id}:${r(e.cross)}${e.folded ? ":folded" : ""}`).sort(),
    `content:${r(l.content.x)},${r(l.content.width)}`,
  ].join("|");
const aimed = (ts) => ts.map((t) => `${t.id}@${r(t.hit.x)},${r(t.hit.y)},${r(t.hit.width)},${r(t.hit.height)}`).sort().join("|");
const scene = (name, viewport, o) => {
  const { s: b, frame } = SCENES[name];
  let s = { ...b, stage: { ...b.stage, width: viewport - frame } };
  for (const id of o.uses) s = head.markUsed(s, id);
  if (o.kept.length) s = { ...s, items: Object.fromEntries(Object.entries(s.items).map(([id, it]) => [id, o.kept.includes(id) ? { ...it, kept: true } : it])) };
  return s;
};
const declare = (s, ids) => (ids ? { ...s, givesWayLast: ids } : s);

const counts = {};
const firsts = {};
const tally = (group, kind, same, what) => {
  const c = (counts[group] ??= { layouts: 0, layoutsDiffer: 0, targets: 0, targetsDiffer: 0 });
  c[kind]++;
  if (!same) {
    c[`${kind}Differ`]++;
    (firsts[group] ??= []).length < 4 && firsts[group].push(`${kind}: ${what}`);
  }
};

/** Walk a host scene with `ids` declared at the head (none: `null`) against the base with no declaration. */
function walk(group, name, o, ids) {
  let hp;
  let bp;
  const step = (w) => {
    const plain = scene(name, w, o);
    const hs = declare(plain, ids);
    const hl = head.solve(hs, hp ? { previous: hp } : {});
    const bl = base.solve(plain, bp ? { previous: bp } : {});
    tally(group, "layouts", drawn(hl) === drawn(bl), `${name} ${JSON.stringify(o)} at ${w} (previous)`);
    tally(group, "layouts", drawn(head.solve(hs)) === drawn(base.solve(plain)), `${name} ${JSON.stringify(o)} at ${w} (fresh)`);
    if (w % 20 === 0)
      for (const p of PANELS) tally(group, "targets", aimed(head.targets(hs, p, { previous: hl })) === aimed(base.targets(plain, p, { previous: bl })), `${name} ${JSON.stringify(o)} at ${w}, ${p}`);
    hp = hl;
    bp = bl;
  };
  for (let w = 1440; w >= 400; w--) step(w);
  for (let w = 401; w <= 1440; w++) step(w);
}

it("before and after", () => {
for (const name of Object.keys(SCENES))
  for (const uses of Object.values(USES))
    for (const kept of KEPT) {
      const o = { uses, kept };
      walk("none", name, o, null);
      walk("all", name, o, PANELS);
      if (kept.length === 0 || (kept.length === 1 && kept[0] === "annotations")) for (const ids of MIXED) walk("mixed", name, o, ids);
    }

// The one-layout sweep's windows: none, and every panel declared, against the base.
for (const w of sweepWindows()) {
  const panels = Object.keys(w.state.items).filter((id) => w.state.items[id].kind === "panel");
  for (const [group, ids] of [["none", null], ["all", panels]]) {
    const hs = declare(w.state, ids);
    tally(group, "layouts", drawn(head.solve(hs, { previous: w.previous })) === drawn(base.solve(w.state, { previous: w.previous })), `${w.name}`);
    tally(group, "targets", aimed(head.targets(hs, w.dragged, { previous: w.previous })) === aimed(base.targets(w.state, w.dragged, { previous: w.previous })), `${w.name}, ${w.dragged}`);
  }
}

const report = [
  ...Object.entries(counts).map(([g, c]) => `${g}: layouts ${c.layouts}, differ ${c.layoutsDiffer}; targets ${c.targets}, differ ${c.targetsDiffer}`),
  ...Object.entries(firsts).map(([g, f]) => `${g}, first differences:\n  ${f.join("\n  ")}`),
].join("\n");
console.log(report);
if (process.env.SWEEP_OUT) writeFileSync(process.env.SWEEP_OUT, report + "\n");
for (const g of ["none", "all"]) expect(counts[g].layoutsDiffer + counts[g].targetsDiffer, `${g}: differences from the base`).toBe(0);
expect(counts.mixed.layoutsDiffer, "mixed: the change shows").toBeGreaterThan(0);
});
