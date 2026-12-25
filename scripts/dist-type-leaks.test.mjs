// The leaked-types ratchet's own test, part of `pnpm check`: what counts as a leak in a package's built types, and that
// the baseline can lose names but never gain one.
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { compare, leaksOf, run } from "./dist-type-leaks.mjs";

/** A root holding one package, `@x/a` in `packages/a`, with these files in its `dist`; removed after `body`. */
function withPackage(files, body) {
  const root = mkdtempSync(join(tmpdir(), "dist-type-leaks-"));
  const dir = join(root, "packages/a");
  const write = (all) => {
    for (const [name, text] of Object.entries(all)) writeFileSync(join(dir, "dist", name), text);
  };
  try {
    mkdirSync(join(dir, "dist"), { recursive: true });
    writeFileSync(join(dir, "package.json"), JSON.stringify({ name: "@x/a", publishConfig: { exports: { ".": { types: "./dist/index.d.ts" } } } }));
    write(files);
    body({ root, dir, write, baseline: join(root, "dist-type-leaks-baseline.json") });
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

test("a type a public signature names and no entry exports is a leak, through chunks and other leaks too", () => {
  withPackage(
    {
      "chunk-AbCd1234.d.ts": "interface Deep { n: number }\ninterface Hidden { deep: Deep }\ninterface Shown { a: number }\nexport { type Hidden as H, type Shown as S };\n",
      "index.d.ts":
        "import { H as Hidden, S as Shown } from './chunk-AbCd1234.js';\nexport { S as Shown } from './chunk-AbCd1234.js';\ntype Arm = { on: boolean };\ntype State = (Arm & { k: 1 }) | null;\ndeclare function read(h: Hidden, s: Shown): State;\nexport { read, type State };\n",
    },
    ({ dir }) => assert.deepEqual(leaksOf(dir), ["Arm", "Deep", "Hidden"]),
  );
});

test("a type only an unexported constant names is a leak where a signature reads the constant with typeof", () => {
  withPackage(
    {
      "index.d.ts":
        "interface Row { n: number }\ninterface Unread { a: number }\ndeclare const ROWS: readonly Row[];\ndeclare const OTHER: Unread;\ndeclare function pick(of: typeof ROWS): void;\nexport { pick };\n",
    },
    ({ dir }) => assert.deepEqual(leaksOf(dir), ["Row"]),
  );
});

test("an unreferenced local type, a type parameter, a comment and another package's type are none", () => {
  withPackage(
    {
      "index.d.ts":
        "import { Other } from '@x/other';\ninterface Unused { a: number }\n/** Not a use: {@link Unused}. */\ndeclare function id<T, K extends keyof T>(v: T, k: K, o: Other): T;\nexport { id };\n",
    },
    ({ dir }) => assert.deepEqual(leaksOf(dir), []),
  );
});

test("a baseline names what may leak: more is over, less is under", () => {
  assert.deepEqual(compare({ "@x/a": ["A", "B"] }, { "@x/a": ["A", "C"], "@x/b": ["D"] }), { over: ["@x/a: B"], under: ["@x/a: C", "@x/b: D"] });
  assert.deepEqual(compare({}, {}), { over: [], under: [] });
});

test("--write takes the first list, takes names off, and refuses to add one, from an empty list too", () => {
  const leaking = "interface Hidden { a: number }\ndeclare function read(h: Hidden): void;\nexport { read };\n";
  const clean = "interface Hidden { a: number }\ndeclare function read(h: Hidden): void;\nexport { read, type Hidden };\n";
  withPackage({ "index.d.ts": leaking }, ({ root, write, baseline }) => {
    assert.equal(run(root, ["a"], false).code, 1);
    assert.equal(existsSync(baseline), false);
    assert.equal(run(root, ["a"], true).code, 0);
    assert.deepEqual(JSON.parse(readFileSync(baseline, "utf8")), { "@x/a": ["Hidden"] });
    assert.equal(run(root, ["a"], false).code, 0);

    write({ "index.d.ts": clean });
    const lower = run(root, ["a"], false);
    assert.equal(lower.code, 0);
    assert.match(lower.text, /take off the baseline.*@x\/a: Hidden/);
    assert.equal(run(root, ["a"], true).code, 0);
    assert.deepEqual(JSON.parse(readFileSync(baseline, "utf8")), {});

    write({ "index.d.ts": leaking });
    assert.match(run(root, ["a"], false).text, /@x\/a: Hidden/);
    assert.equal(run(root, ["a"], true).code, 1);
    assert.deepEqual(JSON.parse(readFileSync(baseline, "utf8")), {});
  });
});
