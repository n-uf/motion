// The snippet on /docking-layouts/ (src/snippets/host-draw.ts) run against the real @n-uf/docking with a stand-in DOM:
// a float's z-index follows its place in layout.floats (raising one changes it), a docked panel gets none, and a
// panel folded to a rail tab is hidden, never removed (run: npm test).
import { test } from "node:test";
import assert from "node:assert/strict";
import { registerTsHooks } from "../../../scripts/ts-hooks.mjs";

registerTsHooks();
const { floatAt, foldItem, raiseFloat, solve } = await import("@n-uf/docking");

const IDS = ["files", "inspector", "notes", "history"];
const els = Object.fromEntries(IDS.map((id) => [id, { dataset: { panel: id }, style: {} }]));
const root = { style: {}, querySelectorAll: () => Object.values(els) };
globalThis.document = { querySelector: () => root };
const { draw } = await import("../src/snippets/host-draw.ts");

const form = (kind, main) => ({ kind, main: { min: main, natural: main }, cross: { natural: 200, min: 120 } });
const panel = (id) => ({ id, kind: "panel", used: 0, forms: { column: [form("open", 240), form("header", 28), form("rail", 28)], float: [form("open", 240)] } });
const edge = (id, items) => ({ id, side: id, ring: 0, accepts: ["panel"], items, cross: { min: 120, max: 320, rail: 30 } });
const base = {
  stage: { x: 0, y: 0, width: 800, height: 400 },
  edges: [edge("left", ["files", "inspector"]), edge("right", [])],
  items: Object.fromEntries(IDS.map((id) => [id, panel(id)])),
  floats: [],
  floatKinds: ["panel"],
  rails: { left: { width: 30, accepts: ["panel"] } },
};
const reset = () => IDS.forEach((id) => (els[id].style = {}));

test("two overlapping floats: the later one is on top, and raising the other swaps their z-index", () => {
  let state = floatAt(floatAt(base, "notes", { x: 300, y: 50, width: 240, height: 200 }), "history", { x: 340, y: 90, width: 240, height: 200 });
  state = { ...state, floats: state.floats.map((f) => ({ ...f, stays: true })) };
  reset();
  draw(state);
  assert.deepEqual(solve(state).floats, ["notes", "history"]);
  assert.equal(els.notes.style.zIndex, "1");
  assert.equal(els.history.style.zIndex, "2");
  assert.equal(els.notes.style.display, "");
  assert.equal(els.files.style.zIndex, "", "a docked panel has no z-index");
  const raised = raiseFloat(state, "notes");
  draw(raised);
  assert.deepEqual(solve(raised).floats, ["history", "notes"]);
  assert.equal(els.notes.style.zIndex, "2");
  assert.equal(els.history.style.zIndex, "1");
  assert.equal(els.notes.style.left, `${solve(raised).items.notes.rect.x}px`);
});

test("a panel folded to its rail tab is hidden, and comes back when it opens again", () => {
  const folded = foldItem({ ...base, edges: [edge("left", ["files"]), edge("right", [])] }, "files", true);
  const item = solve(folded).items.files;
  assert.equal(item.tab, true);
  assert.ok(!item.rail, "a rail tab has tab set and no rail");
  reset();
  draw(folded);
  assert.equal(els.files.style.display, "none");
  draw(foldItem(folded, "files", false));
  assert.equal(els.files.style.display, "");
});

test("a panel that is in no edge and no float is hidden, not removed", () => {
  reset();
  draw({ ...base, edges: [edge("left", ["files"]), edge("right", [])] });
  assert.equal(els.inspector.style.display, "none");
  assert.equal(els.files.style.display, "");
});
