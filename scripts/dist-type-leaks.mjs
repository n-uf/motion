#!/usr/bin/env node
// The leaked-types ratchet, part of `pnpm check`: a type the built types declare and a public signature names, but no
// entry exports, so a consumer meets it and can't import it. It walks from every export of a package's entries through
// the types their declarations name, chunks included, and lists each such type per package against
// `dist-type-leaks-baseline.json`. A type not listed there fails; a listed one that no longer leaks is reported so it
// can come off the list. `--write` stores today's list, and refuses to add a type to it. Build the packages first.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { PACKAGES, readExports, readPackage, ROOT, ts } from "./dts.mjs";

const TYPES = ts.SymbolFlags.Interface | ts.SymbolFlags.TypeAlias | ts.SymbolFlags.Class | ts.SymbolFlags.Enum;

/**
 * Whether a declaration lies at the top of its file. A constant's lies three nodes down (its list, its statement, the
 * file): it is no type itself, but a signature that names it (`typeof KINDS`) reaches the types it names.
 */
const topLevel = (d) => ts.isSourceFile(d.parent) || (ts.isVariableDeclaration(d) && d.parent?.parent?.parent !== undefined && ts.isSourceFile(d.parent.parent.parent));

/** The names of the types a package folder's public signatures name without any entry exporting them, sorted. */
export function leaksOf(dir) {
  const { checker, resolve, own, entries } = readExports(readPackage(dir));
  const seen = new Set(entries.flatMap((e) => e.symbols.map(([, symbol]) => symbol)));
  const leaks = new Set();
  const queue = [...seen];
  const visit = (node) => {
    if (ts.isIdentifier(node)) {
      const found = checker.getSymbolAtLocation(node);
      const symbol = found && resolve(found);
      // Declared at the top of one of the package's own files: not a type parameter, a member or another package's type.
      const local = symbol?.declarations?.some((d) => topLevel(d) && own(d.getSourceFile()));
      if (local && !seen.has(symbol)) {
        seen.add(symbol);
        queue.push(symbol);
        if (symbol.flags & TYPES) leaks.add(symbol.name);
      }
    }
    ts.forEachChild(node, visit);
  };
  for (let symbol = queue.pop(); symbol; symbol = queue.pop()) {
    for (const d of symbol.declarations ?? []) if (own(d.getSourceFile())) visit(d);
  }
  return [...leaks].sort();
}

/** What changed against the baseline, as `<package>: <type>`: `over` leaks and isn't listed, `under` is listed and doesn't leak. */
export function compare(now, baseline) {
  const over = [];
  const under = [];
  for (const name of new Set([...Object.keys(baseline), ...Object.keys(now)])) {
    const [has, had] = [now[name] ?? [], baseline[name] ?? []];
    over.push(...has.filter((t) => !had.includes(t)).map((t) => `${name}: ${t}`));
    under.push(...had.filter((t) => !has.includes(t)).map((t) => `${name}: ${t}`));
  }
  return { over, under };
}

/** Run the ratchet over `root`: the exit code and what to print. */
export function run(root, packages, write) {
  const path = join(root, "dist-type-leaks-baseline.json");
  const now = {};
  for (const p of packages) {
    const leaks = leaksOf(join(root, "packages", p));
    if (leaks.length > 0) now[readPackage(join(root, "packages", p)).name] = leaks;
  }
  const first = !existsSync(path);
  const { over, under } = compare(now, first ? {} : JSON.parse(readFileSync(path, "utf8")));
  if (write) {
    // The first baseline (no file yet) takes today's list; after that nothing is added to it.
    if (over.length > 0 && !first) return { code: 1, text: `dist type leaks: refusing to add to the baseline:\n  ${over.join("\n  ")}` };
    writeFileSync(path, `${JSON.stringify(now, null, 2)}\n`);
    return { code: 0, text: `dist type leaks: baseline written: ${JSON.stringify(now)}` };
  }
  if (over.length > 0) {
    return { code: 1, text: `dist type leaks: a public signature names a type no entry exports (export it, or inline it):\n  ${over.join("\n  ")}` };
  }
  const lower = under.length > 0 ? `; take off the baseline (node scripts/dist-type-leaks.mjs --write): ${under.join(", ")}` : "";
  return { code: 0, text: `dist type leaks: ok ${JSON.stringify(now)}${lower}` };
}

// Run as the check (imported, it only lends its functions to its test).
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { code, text } = run(ROOT, PACKAGES, process.argv.includes("--write"));
  (code === 0 ? console.log : console.error)(text);
  process.exit(code);
}
