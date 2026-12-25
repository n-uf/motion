// The SDK page check's own test, part of `pnpm check`: which names a listing line and a section give, which names an
// entry's built types export (re-exports through hashed chunks included), and that an unlisted name is reported.
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { exportsOf, listed, missing, sections } from "./sdk-drift.mjs";

const PAGE = [
  "# SDK surface",
  "prose naming `hidden` and hidden()",
  "### `@x/a`",
  "```ts",
  "one(n: number): void",
  "```",
  "### `@x/a/sub`",
  "`prose` is not a listing: two()",
  "```ts",
  "two<T>(v: T): T",
  "const LIMIT: 3",
  "interface Box {",
  "  member(): void;",
  "}",
  "type Side =",
  '  | "left"',
  "```",
  "## Package",
  "```ts",
  "stray(): void",
  "```",
].join("\n");

test("a listing line gives the name it declares, a member or a union arm none", () => {
  assert.equal(listed("make(options?: Options): Thing"), "make");
  assert.equal(listed("make<K, T extends Thing>(k: K): T"), "make");
  assert.equal(listed("const LIMIT: 3"), "LIMIT");
  assert.equal(listed("interface Box<T> extends Base { value: T }"), "Box");
  assert.equal(listed("type Side = 1"), "Side");
  assert.equal(listed("class Thing {"), "Thing");
  assert.equal(listed("enum Mode {"), "Mode");
  assert.equal(listed("  member(): void;"), null);
  assert.equal(listed('  | { kind: "a" }'), null);
  assert.equal(listed("}"), null);
});

test("a section lists the names in its own code blocks, never its prose", () => {
  const page = sections(PAGE);
  assert.deepEqual([...page.keys()], ["@x/a", "@x/a/sub"]);
  assert.deepEqual([...page.get("@x/a")], ["one"]);
  assert.deepEqual([...page.get("@x/a/sub")], ["two", "LIMIT", "Box", "Side"]);
});

/** An entry whose exports are `names`, each standing for one thing of its own name (`name=thing`: for another). */
const entryOf = (entry, names) => ({
  entry,
  symbols: names.map((n) => {
    const [name, thing = name] = n.split("=");
    return [name, thing];
  }),
});

test("a name no section lists is reported; the root entry may lean on a subpath's section, a subpath may not", () => {
  const packages = (root, sub) => [{ name: "@x/a", entries: [entryOf("@x/a", root), entryOf("@x/a/sub", sub)] }];
  assert.deepEqual(missing(packages(["one", "two", "Box"], ["two", "Box", "LIMIT"]), PAGE), []);
  assert.deepEqual(missing(packages(["one", "hidden"], ["one"]), PAGE), ["@x/a: hidden", "@x/a/sub: one"]);
  assert.deepEqual(missing([{ name: "@x/b", entries: [entryOf("@x/b", ["one"])] }], PAGE), ["@x/b: one"]);
});

test("a subpath's section answers only for what the root re-exports from it", () => {
  const packages = (root, sub) => [{ name: "@x/a", entries: [entryOf("@x/a", root), entryOf("@x/a/sub", sub)] }];
  // The subpath lists `Box` but doesn't export it.
  assert.deepEqual(missing(packages(["one", "Box"], ["two"]), PAGE), ["@x/a: Box"]);
  // Both export a `Box`, and they are two things.
  assert.deepEqual(missing(packages(["one", "Box=rootBox"], ["Box"]), PAGE), ["@x/a: Box"]);
});

test("an entry's exports are read from its built types, under their public names", () => {
  const dir = mkdtempSync(join(tmpdir(), "sdk-drift-"));
  try {
    mkdirSync(join(dir, "dist"));
    writeFileSync(
      join(dir, "package.json"),
      JSON.stringify({ name: "@x/a", publishConfig: { exports: { ".": { types: "./dist/index.d.ts" }, "./sub": { types: "./dist/sub.d.ts" }, "./src/*": null, "./package.json": "./package.json" } } }),
    );
    writeFileSync(join(dir, "dist/chunk-AbCd1234.d.ts"), "interface Shared { a: number }\ndeclare const internal: number;\ndeclare class Kept {}\nexport { type Shared as S, internal as i, Kept as K };\n");
    writeFileSync(join(dir, "dist/index.d.ts"), "export { S as Shared, K as Kept } from './chunk-AbCd1234.js';\nexport { Mode, fn } from './sub.js';\nexport type { Alias } from './sub.js';\n");
    writeFileSync(join(dir, "dist/sub.d.ts"), "declare enum Mode { On }\ndeclare function fn(): void;\ntype Alias = Mode;\ntype Local = 1;\nexport { Mode, fn, type Alias };\n");
    const { name, entries } = exportsOf(dir);
    assert.equal(name, "@x/a");
    assert.deepEqual(entries.map((e) => [e.entry, e.symbols.map(([n]) => n).sort()]), [
      ["@x/a", ["Alias", "Kept", "Mode", "Shared", "fn"]],
      ["@x/a/sub", ["Alias", "Mode", "fn"]],
    ]);
    // What the root re-exports from the subpath is the subpath's own symbol.
    const [root, sub] = entries.map((e) => new Map(e.symbols));
    for (const n of ["Alias", "Mode", "fn"]) assert.equal(root.get(n), sub.get(n), n);
    rmSync(join(dir, "dist/sub.d.ts"));
    assert.throws(() => exportsOf(dir), /build the packages first/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
