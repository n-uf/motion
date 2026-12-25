/**
 * Finds the file a mutant's patch belongs to, where its list names a folder (or several folders and files) instead of one
 * file: the one file there that holds the patch's text. So a module split into several, or a text moved between them,
 * leaves the lists as they are.
 *
 *   const layout = "src/tiling/layout";                     // a folder
 *   const drag = ["src/solver", "src/tiling/drag.ts"];      // several places
 *   await runMutants({ …, mutants: placed(MUTANTS) });
 *
 * A text no file there holds keeps the first place's name, so the runner reports the patch as not applied.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));

/** The TypeScript files at `path` (relative to the package): itself, or every one in the folder. */
function filesAt(path) {
  if (!statSync(join(root, path)).isDirectory()) return [path];
  return readdirSync(join(root, path)).flatMap((name) => (name.endsWith(".ts") || !name.includes(".") ? filesAt(`${path}/${name}`) : []));
}

/** `mutants` with each patch's file found (see the top of the file). Throws where two files hold the text. */
export function placed(mutants) {
  return mutants.map((m) => ({
    ...m,
    patches: m.patches.map(([where, from, to]) => {
      const places = [where].flat();
      const holding = places.flatMap(filesAt).filter((file) => readFileSync(join(root, file), "utf8").includes(from));
      if (holding.length > 1) throw new Error(`mutant ${m.n}: ${holding.join(" and ")} both hold: ${from}`);
      return [holding[0] ?? places[0], from, to];
    }),
  }));
}
