/**
 * Loader hooks for the repository's `node --test` files that load TypeScript source (the site's demos, the packages):
 * node strips the types, and these hooks do the rest.
 *
 * - Resolve: the source uses extensionless relative imports (as the bundler takes them); `./x` from a `.ts` file is
 *   resolved to `./x.ts` or `./x/index.ts`.
 * - Red controls: when `NODE_MUTANT_PATCHES` holds a JSON list of `[file, from, to]` (absolute paths; set by
 *   scripts/node-mutants.mjs), each file's text is patched as it loads, so nothing on disk changes. A `from` that isn't
 *   in its file exactly once throws, and every patch made is announced on stderr, so a stray variable can't change a
 *   test run unseen.
 *
 *   import { registerTsHooks } from "<path to>/scripts/ts-hooks.mjs";
 *   registerTsHooks();
 *   const { thing } = await import("../src/thing.ts"); // a dynamic import, after the hooks are in
 */
import { existsSync } from "node:fs";
import { registerHooks } from "node:module";
import { fileURLToPath } from "node:url";

/** The red-control patches of this run, by file: `[from, to][]`. */
function patchesOf(env) {
  if (!env) return new Map();
  const byFile = new Map();
  for (const [file, from, to] of JSON.parse(env)) byFile.set(file, [...(byFile.get(file) ?? []), [from, to]]);
  return byFile;
}

let registered = false;

export function registerTsHooks() {
  if (registered) return;
  registered = true;
  const patches = patchesOf(process.env.NODE_MUTANT_PATCHES);
  registerHooks({
    resolve(spec, ctx, next) {
      if (spec.startsWith(".") && !/\.[cm]?[jt]s$/.test(spec) && ctx.parentURL?.endsWith(".ts")) {
        for (const ext of [".ts", "/index.ts"]) {
          const u = new URL(spec + ext, ctx.parentURL);
          if (existsSync(fileURLToPath(u))) return next(u.href, ctx);
        }
      }
      return next(spec, ctx);
    },
    load(url, ctx, next) {
      const loaded = next(url, ctx);
      const file = url.startsWith("file:") ? fileURLToPath(url) : null;
      const mine = file && patches.get(file);
      if (!mine) return loaded;
      let source = String(loaded.source);
      for (const [from, to] of mine) {
        const count = source.split(from).length - 1;
        if (count !== 1) throw new Error(`red-control patch: ${JSON.stringify(from.slice(0, 60))} is in ${file} ${count} times, not once`);
        source = source.replace(from, () => to);
        process.stderr.write(`red-control patch applied: ${file}: ${JSON.stringify(from.slice(0, 60))}\n`);
      }
      return { ...loaded, source };
    },
  });
}
