// The packages' emitted types (`packages/<pkg>/dist/*.d.ts`) read with the TypeScript compiler, for `sdk-drift.mjs` and
// `dist-type-leaks.mjs`. The entries are the `types` files of each package's published exports map
// (`publishConfig.exports`), so the hashed chunks the build splits off are read only through them.
import { existsSync, readFileSync, realpathSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, sep } from "node:path";
import { fileURLToPath } from "node:url";

/** The compiler is the packages' own dev dependency, not the root's. */
export const ts = createRequire(new URL("../packages/motion/package.json", import.meta.url))("typescript");

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
export const PACKAGES = ["motion", "placement", "docking"];

/** A package's name and published entries: `{ name, dir, entries: [{ entry, file }] }`, `entry` as it is imported. */
export function readPackage(dir) {
  const pkg = JSON.parse(readFileSync(join(dir, "package.json"), "utf8"));
  const entries = Object.entries(pkg.publishConfig.exports)
    // (An exports map may block a path with `null`.)
    .filter(([, target]) => typeof target === "object" && target !== null && target.types)
    .map(([key, target]) => ({ entry: pkg.name + key.slice(1), file: join(dir, target.types) }));
  for (const { file } of entries) if (!existsSync(file)) throw new Error(`${file} is missing: build the packages first (pnpm build)`);
  return { name: pkg.name, dir, entries };
}

/** The checker over a package's entries, and each entry's exports as `[name, symbol]`, re-exports followed to their declaration. */
export function readExports({ dir, entries }) {
  const program = ts.createProgram({
    rootNames: entries.map((e) => e.file),
    options: { module: ts.ModuleKind.ESNext, moduleResolution: ts.ModuleResolutionKind.Bundler, target: ts.ScriptTarget.ES2022, noLib: true, types: [], noEmit: true },
  });
  const checker = program.getTypeChecker();
  const resolve = (symbol) => (symbol.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(symbol) : symbol);
  // The compiler names files by their real path.
  const dist = realpathSync(join(dir, "dist")) + sep;
  return {
    checker,
    resolve,
    /** Whether a file is the package's own emitted types (not another package's, nor a library's). */
    own: (sourceFile) => realpathSync(sourceFile.fileName).startsWith(dist),
    entries: entries.map(({ entry, file }) => {
      const module = checker.getSymbolAtLocation(program.getSourceFile(file));
      const symbols = module ? checker.getExportsOfModule(module) : [];
      return { entry, symbols: symbols.map((s) => [s.name, resolve(s)]) };
    }),
  };
}
