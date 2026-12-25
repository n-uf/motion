// The SDK page check's own test, part of `pnpm check`: which names a listing line and a section give, which names an
// entry's built types export (re-exports through hashed chunks included), and that an unlisted name is reported.
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { exportedNames, listed, missing, sections } from "./sdk-drift.mjs";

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

test("a name no section lists is reported; the root entry may lean on the other sections, a subpath may not", () => {
  const packages = (root, sub) => [{ name: "@x/a", entries: [{ entry: "@x/a", names: root }, { entry: "@x/a/sub", names: sub }] }];
  assert.deepEqual(missing(packages(["one", "two", "Box"], ["two", "LIMIT"]), PAGE), []);
  assert.deepEqual(missing(packages(["one", "hidden"], ["one"]), PAGE), ["@x/a: hidden", "@x/a/sub: one"]);
  assert.deepEqual(missing([{ name: "@x/b", entries: [{ entry: "@x/b", names: ["one"] }] }], PAGE), ["@x/b: one"]);
});

test("an entry's exports are read from its built types, under their public names", () => {
  const dir = mkdtempSync(join(tmpdir(), "sdk-drift-"));
  try {
    mkdirSync(join(dir, "dist"));
    writeFileSync(
      join(dir, "package.json"),
      JSON.stringify({ name: "@x/a", publishConfig: { exports: { ".": { types: "./dist/index.d.ts" }, "./sub": { types: "./dist/sub.d.ts" }, "./package.json": "./package.json" } } }),
    );
    writeFileSync(join(dir, "dist/chunk-AbCd1234.d.ts"), "interface Shared { a: number }\ndeclare const internal: number;\ndeclare class Kept {}\nexport { type Shared as S, internal as i, Kept as K };\n");
    writeFileSync(join(dir, "dist/index.d.ts"), "export { S as Shared, K as Kept } from './chunk-AbCd1234.js';\nexport { Mode, fn } from './sub.js';\nexport type { Alias } from './sub.js';\n");
    writeFileSync(join(dir, "dist/sub.d.ts"), "declare enum Mode { On }\ndeclare function fn(): void;\ntype Alias = Mode;\ntype Local = 1;\nexport { Mode, fn, type Alias };\n");
    const { name, entries } = exportedNames(dir);
    assert.equal(name, "@x/a");
    assert.deepEqual(entries.map((e) => [e.entry, [...e.names].sort()]), [
      ["@x/a", ["Alias", "Kept", "Mode", "Shared", "fn"]],
      ["@x/a/sub", ["Alias", "Mode", "fn"]],
    ]);
    rmSync(join(dir, "dist/sub.d.ts"));
    assert.throws(() => exportedNames(dir), /build the packages first/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
