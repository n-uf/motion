// The calendar-version range check's own test, part of `pnpm check`: which ranges may stand on an `@n-uf/*` package, in
// which sections, and that every manifest of the workspace is read.
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { allowed, badRanges, manifests, run } from "./check-calver-ranges.mjs";

test("an exact version, workspace:* and >= may stand; a caret, a tilde and anything looser may not", () => {
  for (const range of ["26.12.21", "27.1.0", "workspace:*", ">=26.12.21", ">=27.1.0"]) assert.equal(allowed(range), true, range);
  for (const range of ["^26.12.21", "~26.12.21", "workspace:^", "workspace:~", "workspace:^26.12.21", "*", "latest", "", "26.x", ">26.12.21", ">=26", ">=26.12.21 <27", ">=26.12.21 || ^27.1.0", "26.13.0", "26.0.1", "26.01.1"]) {
    assert.equal(allowed(range), false, range);
  }
});

test("every section is read, and only our own packages", () => {
  const pkg = {
    dependencies: { "@n-uf/placement": "workspace:*", "alien-signals": "^3.0.0" },
    devDependencies: { "@n-uf/motion": "~26.12.21", typescript: "^6.0.3" },
    peerDependencies: { "@n-uf/motion": "workspace:^" },
    optionalDependencies: { "@n-uf/docking": "^26.12.21" },
  };
  assert.deepEqual(badRanges(pkg), ["devDependencies @n-uf/motion: ~26.12.21", "peerDependencies @n-uf/motion: workspace:^", "optionalDependencies @n-uf/docking: ^26.12.21"]);
  assert.deepEqual(badRanges({}), []);
});

test("the packages' and the apps' manifests are read, and one bad range fails the run", () => {
  const root = mkdtempSync(join(tmpdir(), "calver-ranges-"));
  const write = (path, pkg) => {
    mkdirSync(join(root, path), { recursive: true });
    writeFileSync(join(root, path, "package.json"), JSON.stringify(pkg));
  };
  try {
    assert.equal(run(root).code, 1, "a root with no manifest checks nothing");
    write("packages/a", { peerDependencies: { "@n-uf/motion": ">=26.12.21" } });
    write("apps/b", { dependencies: { "@n-uf/motion": "workspace:*" } });
    mkdirSync(join(root, "apps/no-manifest"));
    assert.deepEqual(manifests(root), ["apps/b/package.json", "packages/a/package.json"]);
    assert.equal(run(root).code, 0);
    write("apps/b", { dependencies: { "@n-uf/motion": "^26.12.21" } });
    const { code, text } = run(root);
    assert.equal(code, 1);
    assert.match(text, /apps\/b\/package\.json: dependencies @n-uf\/motion: \^26\.12\.21/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
