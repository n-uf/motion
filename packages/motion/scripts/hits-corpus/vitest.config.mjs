/**
 * The whole test corpus of the package, with every lane the landing model reads given `hits` (`run.sh`): the clauses
 * "one rect changes nothing" (`HITS=one`: `hits` is `[rect]`) and "the split does not show" (`HITS=split`: the same
 * area cut into four rects at its middle, across and along). The model is made with its lanes rewritten as they come
 * in (at creation and at `setGeometry`); nothing on disk changes. The normal test run never reads this config.
 */
import { defineConfig, mergeConfig } from "vitest/config";
import base from "../../vitest.config";

const mode = process.env.HITS;
if (mode !== "one" && mode !== "split") throw new Error("HITS=one or HITS=split");

const HELPER = `
const __hitsOf = (r) => {
  if (${JSON.stringify(mode)} === "one" || !(r.width > 0) || !(r.height > 0)) return [{ ...r }];
  const w = r.width / 2, h = r.height / 2;
  return [
    { x: r.x, y: r.y, width: w, height: h },
    { x: r.x + w, y: r.y, width: r.width - w, height: h },
    { x: r.x, y: r.y + h, width: w, height: r.height - h },
    { x: r.x + w, y: r.y + h, width: r.width - w, height: r.height - h },
  ];
};
const __withHits = (regions) => (regions ? { ...regions, lanes: regions.lanes.map((l) => (l.hits ? l : { ...l, hits: __hitsOf(l.rect) })) } : regions);
`;
const PATCHES = [
  ["  let base = options.regions;", "  let base = __withHits(options.regions);"],
  ["      base = geometry.regions;", "      base = __withHits(geometry.regions);"],
];

export default mergeConfig(base, {
  root: new URL("../..", import.meta.url).pathname,
  plugins: [
    {
      name: "hits-corpus",
      enforce: "pre",
      transform(code, id) {
        if (!id.split("?")[0].endsWith("/packages/motion/src/drag/landing.ts")) return null;
        let out = code;
        for (const [from, to] of PATCHES) {
          if (out.split(from).length !== 2) throw new Error(`hits-corpus: not in landing.ts exactly once: ${from}`);
          out = out.replace(from, to);
        }
        return { code: `${out}\n${HELPER}`, map: null };
      },
    },
  ],
});
