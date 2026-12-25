// Checks the built package (dist/) after `tsup`:
// - every entry (the root, stack, tiling, popup, solver, strip, testing) is one package.json publishes, and it and its
//   type definitions exist;
// - the JavaScript imports only its own chunks (no dependencies at all, @n-uf/motion included);
// - no file touches a host global, and no type mentions a DOM type;
// - no entry but testing (and tiling, for its deprecated names) reaches a conformance run;
// - Node can import every entry, and a stack gives way, a gap fits, the cut follows its order, a pane splits, a strip's
//   column moves and its conformance run passes from the built code.
// Exits 1 with a list of problems.

import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const dist = join(dirname(fileURLToPath(import.meta.url)), "..", "dist");
const ENTRIES = ["index", "stack", "tiling", "popup", "solver", "strip", "testing"];
const HOST = /\b(requestAnimationFrame|cancelAnimationFrame|performance|setTimeout|clearTimeout|window|document|globalThis|matchMedia)\b/;
const DOM_TYPES = /\b(Window|Document|Element|HTMLElement|Event|PointerEvent|MouseEvent|DOMRect)\b/;
const problems = [];

const specifiersOf = (code) =>
  [
    ...code.matchAll(/(?:^|[\s;])(?:import|export)\s[^"';]*?from\s*["']([^"']+)["']/g),
    ...code.matchAll(/(?:^|[\s;])import\s*["']([^"']+)["']/g),
    ...code.matchAll(/import\(\s*["']([^"']+)["']\s*\)/g),
  ].map((m) => m[1]);

const seen = new Set();
const visit = (name) => {
  if (seen.has(name)) return;
  seen.add(name);
  const path = join(dist, name);
  if (!existsSync(path)) {
    problems.push(`${name}: missing`);
    return;
  }
  const code = readFileSync(path, "utf8");
  for (const spec of specifiersOf(code)) {
    if (spec.startsWith("./")) visit(spec.slice(2));
    else problems.push(`${name}: imports ${spec}; the package has no dependencies`);
  }
  const host = code.replace(/(["'`])(?:(?!\1)[^\\\n]|\\.)*\1/g, '""').match(HOST);
  if (host) problems.push(`${name}: reaches the host through ${host[0]}`);
};
for (const entry of ENTRIES) visit(`${entry}.js`);

// Both maps of package.json name each entry: the source one the workspace reads, the published one npm serves.
const manifest = JSON.parse(readFileSync(join(dist, "..", "package.json"), "utf8"));
for (const entry of ENTRIES) {
  const key = entry === "index" ? "." : `./${entry}`;
  if (!manifest.exports[key]) problems.push(`package.json: exports has no ${key}`);
  if (manifest.publishConfig.exports[key]?.default !== `./dist/${entry}.js`) problems.push(`package.json: publishConfig.exports doesn't serve ${key} from dist/${entry}.js`);
}

/** The files `name` loads, itself included. */
const loads = (name, out = new Set()) => {
  if (out.has(name) || !existsSync(join(dist, name))) return out;
  out.add(name);
  for (const spec of specifiersOf(readFileSync(join(dist, name), "utf8"))) if (spec.startsWith("./")) loads(spec.slice(2), out);
  return out;
};
for (const entry of ENTRIES.filter((e) => e !== "testing" && e !== "tiling")) {
  for (const file of loads(`${entry}.js`)) if (readFileSync(join(dist, file), "utf8").includes("never checked")) problems.push(`${entry}.js: loads a conformance run (${file})`);
}

for (const entry of ENTRIES) {
  const types = join(dist, `${entry}.d.ts`);
  if (!existsSync(types)) {
    problems.push(`${entry}.d.ts: missing`);
    continue;
  }
  const code = readFileSync(types, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
  const match = code.match(DOM_TYPES);
  if (match) problems.push(`${entry}.d.ts: uses the DOM type ${match[0]}`);
}

if (problems.length === 0) {
  try {
    const m = {};
    for (const entry of ENTRIES) m[entry] = await import(pathToFileURL(join(dist, `${entry}.js`)).href);
    if (typeof m.popup.positionPopup !== "function") problems.push("popup.js: no positionPopup");
    const form = (kind, natural, cross, extra = {}) => ({ kind, main: { min: natural, natural, ...extra }, cross: { natural: cross } });
    const item = (id, used) => ({ id, used, forms: [form("open", 200, 240, { grows: true }), form("header", 28, 240), form("rail", 30, 30), form("menu", 0, 0)] });
    const stackFit = m.stack.fitStack({ axis: "column", length: 300, cross: { min: 100, max: 400 }, items: [item("a", 1), item("b", 2)] });
    if (stackFit.items[0]?.kind !== "header" || stackFit.items[1]?.kind !== "open") problems.push("stack.js: the panel used longest ago didn't fold first");
    const gaps = m.stack.stackGaps({ axis: "column", length: 600, cross: { min: 100, max: 400 }, items: [item("a", 1)] }, item("b", 2));
    if (gaps.length !== 2 || gaps.some((g) => !g.fits)) problems.push("stack.js: a stack of one item doesn't have two gaps that fit");
    const cut = m.stack.cutEdges({ x: 0, y: 0, width: 800, height: 600 }, [{ id: "top", side: "top", size: 40 }, { id: "left", side: "left", size: 200 }]);
    if (cut.bands.left?.y !== 40 || cut.rest.x !== 200) problems.push("stack.js: the cut didn't follow the band order");
    const t = m.tiling;
    const split = t.dropOnPane(t.splitFromOrder(["a", "b"]), "c", "b", "top");
    const tiles = t.layoutSplitTree(split, { x: 0, y: 0, width: 800, height: 400 }).panes;
    if (tiles.get("c")?.height !== 200 || tiles.get("c")?.x !== 400 || t.paneRegion(tiles.get("a"), { x: 5, y: 200 }) !== "left") problems.push("tiling.js: a drop on a pane's top didn't split it on top");
    const decided = t.decideSplit(500, 20, 0.5, { fixed: { length: 100 } }, { need: 200, fixed: { length: 200, keep: true } });
    if (decided.a !== 280 || decided.b !== 200 || decided.step !== "kept") problems.push("tiling.js: decideSplit didn't let the kept side decide");
    if (t.splitNeed({ a: { pane: "a" }, b: { pane: "b" }, axis: "x" }, "x", { gap: 10, floor: () => ({ min: 40 }) }) !== 90) problems.push("tiling.js: splitNeed isn't both floors and the gutter");
    const area = { x: 0, y: 0, width: 600, height: 300 };
    const strip = { columns: ["a", "b", "c"].map((pane) => ({ id: pane, width: 260, panes: [pane] })) };
    const solver = m.strip.scrollingStrip({ gap: 10 });
    const drag = m.solver.placementDrag(strip, { kind: "pane", pane: "a" }, { solver, area });
    const after = drag.after({ kind: "insert", column: "c", side: "right" });
    if (after.state.columns.map((c) => c.id).join("") !== "bca" || after.landing?.x !== 540) problems.push("strip.js: a column didn't land after the last");
    if (drag.hit("lift").placeAt({ x: 280, y: 100 }) !== "home") problems.push("solver.js: an insert that gives the lift back isn't home");
    const run = m.testing.placementConformance([strip], { solver, area, require: ["one-layout", "zone-rule"] });
    if (!run.ok) problems.push(`testing.js: the strip fails its run: ${run.failures[0]}`);
    if (m.testing.tilingConformance !== t.tilingConformance) problems.push("tiling.js: a deprecated name isn't the testing entry's");
  } catch (error) {
    problems.push(`import: ${error instanceof Error ? error.message : String(error)}`);
  }
}

if (problems.length > 0) {
  console.error(`dist check failed:\n- ${problems.join("\n- ")}`);
  process.exit(1);
}
console.log("dist check: ok");
