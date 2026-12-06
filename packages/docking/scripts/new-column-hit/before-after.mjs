/**
 * Before and after for "a new column's lane is hit on its line": this checkout's lanes against a base release's
 * (`run.sh <base>` takes the base's `src` from git), over the property's windows (`test/new-column-hit-windows.ts`: the
 * one-layout sweep's and the two host scenes at 700 to 1100 px).
 *
 * - **lanes** (`NCH_TASK=lanes`): per window, the lanes at rest and every spot held: every lane that is not a new
 *   column's keeps its hit rect; every lane's marks (kind and rect) and every new column's landing (its band) are the
 *   base's; which windows report other lanes, and which new-column lane keys and spot ids changed (the base's shared
 *   `$` key apart).
 * - **reach** (`NCH_TASK=reach`): per new-column line `targets()` offers, slow walks onto it from either side through
 *   `@n-uf/motion`'s landing model wired over `dockDrag`, resting at each pixel of the line's zone: the resting points
 *   that show the line's landing, base against head, and what a release there commits (the place its target id names,
 *   or the float's landing), base against head and against what `targets()` picks at that point.
 *
 * Prints the report (and writes it to `NCH_OUT` when set). Fails when a lane that is not a new column's moves, a mark
 * or a band moves, a line shows its landing at fewer resting points than the base, or a release commits otherwise than
 * the base outside the windows where two lines shared a lane.
 */
import { writeFileSync } from "node:fs";
import { createLandingModel } from "@n-uf/motion/drag";
import { expect, it } from "vitest";
import * as base from "../../.base-src/index.ts";
import { referencePick as baseReferencePick } from "../../.base-src/testing/host.ts";
import * as head from "../../src/index.ts";
import { columnLineOf } from "../../src/targets/virtual.ts";
import { hitWindows } from "../../test/new-column-hit-windows.ts";

const TASK = process.env.NCH_TASK ?? "all";
const r1 = (v) => Math.round(v * 10) / 10;
const fmt = (r) => (r ? `${r1(r.x)},${r1(r.y)} ${r1(r.width)}x${r1(r.height)}` : "-");
const same = (a, b) => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y), Math.abs(a.width - b.width), Math.abs(a.height - b.height)) < 1e-6;
const isNew = (l) => l.spots.some((s) => s.target.place?.kind === "column");
/** A new column's lane by what it is: its spots' target ids. */
const nameOf = (l) => (isNew(l) ? `new:${l.spots.map((s) => s.target.id).sort().join("+")}` : l.id);
const targetOfSpot = (regions) => new Map(regions.lanes.flatMap((l) => l.spots.map((s) => [s.id, s.target.id])));

function dragOf(lib, w) {
  const own = lib.solve(w.state, { previous: w.previous }).items[w.dragged];
  if (!own || own.inMenu || own.floating || own.rect.width <= 0 || own.rect.height <= 0) return null;
  const grab = { x: own.rect.width / 2, y: own.rect.height / 2 };
  const options = { ...w.options, previous: w.previous, grab };
  return { drag: lib.dockDrag(w.state, w.dragged, options), options, press: { x: own.rect.x + grab.x, y: own.rect.y + grab.y } };
}

/** The marks of a drag's frame as a multiset, each lane by `nameOf`. */
function marksKey(regions, marks) {
  const names = new Map(regions.lanes.map((l) => [l.id, nameOf(l)]));
  return marks.map((m) => `${names.get(m.lane) ?? m.lane} ${m.kind} ${fmt(m.rect)}`).sort().join("|");
}

const counts = {};
const add = (k, n = 1) => (counts[k] = (counts[k] ?? 0) + n);
const lists = {};
const note = (k, v) => (lists[k] ??= []).push(v);

function lanesTask(w, b, h) {
  const bl = b.drag.regions.lanes;
  const hl = h.drag.regions.lanes;
  add(`${w.group} windows`);
  // Clause 4: every lane that is not a new column's has the base's hit rect.
  for (const l of bl.filter((x) => !isNew(x))) {
    const o = hl.find((x) => x.id === l.id);
    if (!o || !same(o.rect, l.rect)) note("other lane moved", `${w.name} | ${l.id} ${fmt(l.rect)} -> ${fmt(o?.rect)}`);
  }
  if (hl.filter((x) => !isNew(x)).length !== bl.filter((x) => !isNew(x)).length) note("other lane moved", `${w.name} | lane count`);
  // Which lanes are reported: a window whose lanes (by name) or hit rects differ from the base's.
  const key = (ls) => ls.map((l) => `${nameOf(l)} ${fmt(l.rect)}`).sort().join("|");
  if (key(bl) !== key(hl)) add(`${w.group} windows reporting other lanes`);
  // Keys and spot ids: per line, the base's lane and spot against the head's. A line with no spot of its own in the
  // base shared a lane with another (one spot id for both, the other's kept).
  for (const l of hl.filter(isNew))
    for (const s of l.spots) {
      const ol = bl.find((x) => x.spots.some((y) => y.target.id === s.target.id));
      const os = ol?.spots.find((y) => y.target.id === s.target.id);
      const fallback = ol?.id.endsWith(":$") ?? false;
      const kind = !ol ? "line had no lane" : ol.id === l.id && os.id === s.id ? "kept" : fallback ? "was the shared `$`" : "was another key";
      add(`keys ${kind}`);
      if (kind === "was another key") note("keys changed (not the fallback)", `${w.name} | ${ol.id} -> ${l.id}`);
      if (kind === "line had no lane") note("shared lane windows", `${w.name} | ${s.target.id}, now ${l.id}`);
    }
  // Clause 5: the marks at rest and with each spot held, and each line's landing (its band).
  const restB = marksKey(b.drag.regions, b.drag.after(null).marks);
  const restH = marksKey(h.drag.regions, h.drag.after(null).marks);
  add("frames compared");
  if (restB !== restH) note("marks moved", `${w.name} | at rest`);
  const hbyTarget = new Map(hl.flatMap((l) => l.spots.map((s) => [s.target.id, s])));
  for (const l of bl)
    for (const s of l.spots) {
      const o = hbyTarget.get(s.target.id);
      if (!o) {
        note("marks moved", `${w.name} | ${s.id}: no spot for ${s.target.id}`);
        continue;
      }
      const point = { x: 0, y: 0 };
      const mb = b.drag.after({ kind: "spot", lane: l.id, spot: s.id, point, home: !!s.home });
      const lh = hl.find((x) => x.spots.includes(o));
      const mh = h.drag.after({ kind: "spot", lane: lh.id, spot: o.id, point, home: !!o.home });
      add("frames compared");
      if (marksKey(b.drag.regions, mb.marks) !== marksKey(h.drag.regions, mh.marks)) note("marks moved", `${w.name} | ${s.target.id} held`);
      if (s.target.place?.kind === "column" && !same(s.landing, o.landing)) note("band moved", `${w.name} | ${s.target.id}`);
    }
}

/** The frames of a walk: from `from` fast to `start`, then slowly a pixel at a time across `xs`, resting at each. */
function walk(d, map, y, start, xs, pick) {
  const model = createLandingModel({ ...d.drag });
  let t = 0;
  let at = d.press;
  const move = (b, speed) => {
    const a = at;
    const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / speed / 8));
    for (let k = 1; k <= n; k++) model.update((at = { x: a.x + ((b.x - a.x) * k) / n, y: a.y + ((b.y - a.y) * k) / n }), (t += 8));
  };
  model.update(at, t);
  move(start, 0.6);
  move(start, 0.1);
  const out = [];
  for (const x of xs) {
    move({ x, y }, 0.1);
    let f;
    for (let r = 0; r < 25; r++) f = model.update(at, (t += 8));
    const rel = model.release(at, t);
    const commit = !rel ? "none" : rel.kind === "float" ? `float ${fmt(d.drag.after(rel).landing)}` : rel.home ? "home" : (map.get(rel.spot) ?? rel.spot);
    const shown = f.held && f.held.kind === "spot" ? (map.get(f.held.spot) ?? f.held.spot) : f.held ? "float" : "none";
    out.push({ x, shown, commit, picks: pick({ x, y }) });
  }
  return out;
}

function reachTask(w, b, h) {
  const seen = head.solve(w.state, { previous: w.previous });
  const lines = head.targets(w.state, w.dragged, h.options).filter((t) => t.place.kind === "column");
  const mb = targetOfSpot(b.drag.regions);
  const mh = targetOfSpot(h.drag.regions);
  const list = (lib) => [...lib.targets(w.state, w.dragged, h.options), ...lib.refusalTargets(lib.refusals(w.state, w.dragged, h.options))];
  const lh = list(head);
  const pickOf = (p) => {
    const k = baseReferencePick(lh, p);
    return !k || k.refuse || k.place?.kind === "home" || k.place?.kind === "none" ? "stay" : k.place?.kind === "float" ? "float" : k.id;
  };
  const edgeLanes = h.drag.regions.lanes.filter((l) => !isNew(l));
  for (const t of lines) {
    const line = columnLineOf(t.place);
    const x0 = t.hit.x;
    const x1 = t.hit.x + t.hit.width;
    const y = t.hit.y + t.hit.height / 2;
    const xs = [];
    for (let x = Math.ceil(x0) + 0.5; x < x1; x += 1) xs.push(x);
    if (xs.length === 0) continue;
    // Which side the line's column lies on (none: the window's edge).
    const col = line?.column ? seen.edges[line.column]?.rect : undefined;
    const lineX = (x0 + x1) / 2;
    const columnLeft = col ? col.x + col.width / 2 < lineX : line?.side === "left";
    const stage = w.state.stage;
    for (const dir of ["column side", "content side"]) {
      const fromLeft = dir === "column side" ? columnLeft : !columnLeft;
      const start = { x: Math.max(stage.x + 1, Math.min(stage.x + stage.width - 1, fromLeft ? x0 - 40 : x1 + 40)), y };
      const order = fromLeft ? xs : [...xs].reverse();
      const fb = walk(b, mb, y, start, order, pickOf);
      const fh = walk(h, mh, y, start, order, pickOf);
      const name = `${w.group} | ${w.name} | ${t.id} (${line?.column ? `${line.column} ${line.of}` : "no column"}) from the ${dir}`;
      const nb = fb.filter((f) => f.shown === t.id).length;
      const nh = fh.filter((f) => f.shown === t.id).length;
      add("walks");
      add("resting points", xs.length);
      add("resting points showing the line, base", nb);
      add("resting points showing the line, head", nh);
      note("per line", `${nh - nb} | ${name} | base ${nb}, head ${nh} of ${xs.length}`);
      if (nh < nb) note("fewer than the base", `${name}: base ${nb}, head ${nh} of ${xs.length}`);
      for (let i = 0; i < fh.length; i++) {
        const inside = edgeLanes.some((l) => fh[i].x >= l.rect.x && fh[i].x <= l.rect.x + l.rect.width && y >= l.rect.y && y <= l.rect.y + l.rect.height);
        if (inside) {
          add("residue resting points");
          if (fh[i].shown === t.id) add("residue resting points showing the line, head");
          if (fb[i].shown === t.id) add("residue resting points showing the line, base");
          if (fh[i].shown !== t.id) note("residue not showing the line (head)", `${name} at x ${fh[i].x}: shows ${fh[i].shown}, picks ${fh[i].picks}`);
        }
        if (fb[i].commit !== fh[i].commit) note("commits differ", `${name} at x ${fh[i].x}: base ${fb[i].commit}, head ${fh[i].commit}`);
        const offers = (c) => c === fh[i].picks || (fh[i].picks === "stay" && (c === "home" || c === "none"));
        if (!offers(fh[i].commit)) note("head commits other than targets() picks", `${name} at x ${fh[i].x}: commits ${fh[i].commit}, picks ${fh[i].picks}`);
        if (!offers(fb[i].commit)) note("base commits other than targets() picks", `${name} at x ${fh[i].x}: commits ${fb[i].commit}, picks ${fh[i].picks}`);
      }
    }
  }
}

it("before and after", () => {
  for (const w of hitWindows()) {
    const b = dragOf(base, w);
    const h = dragOf(head, w);
    if (!b || !h) continue;
    if (TASK === "all" || TASK === "lanes") lanesTask(w, b, h);
    if (TASK === "all" || TASK === "reach") reachTask(w, b, h);
  }
  const report = [
    ...Object.entries(counts).map(([k, v]) => `${k}: ${v}`),
    ...Object.entries(lists).map(([k, v]) => `${k} (${v.length}):\n  ${(k === "per line" ? [...v].sort((a, c) => Number(a.split(" | ")[0]) - Number(c.split(" | ")[0])) : v).slice(0, process.env.NCH_ALL ? undefined : 60).join("\n  ")}`),
  ].join("\n");
  console.log(report);
  if (process.env.NCH_OUT) writeFileSync(process.env.NCH_OUT, report + "\n");
  expect(lists["other lane moved"] ?? [], "no other lane moves").toEqual([]);
  expect(lists["marks moved"] ?? [], "marks stay").toEqual([]);
  expect(lists["band moved"] ?? [], "bands stay").toEqual([]);
  expect(lists["fewer than the base"] ?? [], "no line harder to reach").toEqual([]);
});
