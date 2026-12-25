#!/usr/bin/env node
// The SDK page rule, part of `pnpm check`: every public name of the three packages (functions, constants, classes,
// enums, types and interfaces, re-exports included) has a listing line in its entry's section of `docs/sdk.md`. The
// names come from the built entry types (`packages/<pkg>/dist/*.d.ts`), so the packages are built first. A root entry's
// name counts when any section of its package lists it (the root entry re-exports the others). It checks names only:
// whether a listing's members are current is for the reader of the change.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { PACKAGES, readExports, readPackage, ROOT } from "./dts.mjs";

/** The name a listing line declares (`name(…)`, `name<T>(…)`, `const NAME`, `interface Name`, `type Name`, …), or null. */
export function listed(line) {
  const m = /^(?:(?:const|interface|type|class|enum)\s+([\w$]+)|([\w$]+)\s*[<(])/.exec(line);
  return m ? (m[1] ?? m[2]) : null;
}

/** The names each section lists: entry → names, from the ```ts blocks under each "### `<entry>`" heading. */
export function sections(markdown) {
  const out = new Map();
  let names = null;
  let code = false;
  for (const line of markdown.split("\n")) {
    if (line.startsWith("```")) {
      code = line === "```ts";
      continue;
    }
    if (code) {
      const name = listed(line);
      if (name) names?.add(name);
      continue;
    }
    if (!/^#{1,3} /.test(line)) continue;
    const heading = /^### `([^`]+)`/.exec(line);
    names = heading ? new Set() : null;
    if (heading) out.set(heading[1], names);
  }
  return out;
}

/** The exported names the page doesn't list, as `<entry>: <name>`. `packages` are `{ name, entries: [{ entry, names }] }`. */
export function missing(packages, markdown) {
  const page = sections(markdown);
  const out = [];
  for (const { name, entries } of packages) {
    const all = new Set(entries.flatMap((e) => [...(page.get(e.entry) ?? [])]));
    for (const { entry, names } of entries) {
      const known = entry === name ? all : (page.get(entry) ?? new Set());
      for (const n of [...names].sort()) if (!known.has(n)) out.push(`${entry}: ${n}`);
    }
  }
  return out;
}

/** A package folder's exported names per entry, from its built types. */
export function exportedNames(dir) {
  const pkg = readPackage(dir);
  return { name: pkg.name, entries: readExports(pkg).entries.map(({ entry, symbols }) => ({ entry, names: symbols.map(([n]) => n) })) };
}

// Run as the check (imported, it only lends its functions to its test).
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const packages = PACKAGES.map((p) => exportedNames(join(ROOT, "packages", p)));
  const gone = missing(packages, readFileSync(join(ROOT, "docs/sdk.md"), "utf8"));
  if (gone.length > 0) {
    console.error(`sdk drift: ${gone.length} exported name(s) with no listing in docs/sdk.md:\n  ${gone.join("\n  ")}`);
    process.exit(1);
  }
  const counts = packages.map(({ name, entries }) => `${name} ${new Set(entries.flatMap((e) => e.names)).size}`);
  console.log(`sdk drift: ok (${counts.join(", ")} names)`);
}
