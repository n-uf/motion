/**
 * The core entry touches no host: no DOM, no timers, no global clock. The
 * typecheck already fails on DOM and Node globals (lib ES2022, no types);
 * this catches what that misses (globalThis, Date.now, console) and keeps
 * framework imports out. Only src/browser/ may reach the host.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const root = fileURLToPath(new URL("..", import.meta.url));
const src = join(root, "src");

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? files(path) : path.endsWith(".ts") ? [path] : [];
  });
}

/** Drop comments so prose about requestAnimationFrame doesn't count. */
function code(text: string): string {
  return text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`])\/\/.*$/gm, "$1");
}

const FORBIDDEN =
  /\b(window|document|navigator|globalThis|self|requestAnimationFrame|cancelAnimationFrame|performance|setTimeout|clearTimeout|setInterval|clearInterval|queueMicrotask|matchMedia|console|process)\b|Date\.now|\bfrom\s+["'](react|react-dom|vue|svelte|solid-js)["']/;

describe("core stays host-free", () => {
  const core = files(src).filter((path) => {
    const rel = relative(src, path);
    return !rel.startsWith("browser") && !rel.includes("__tests__");
  });

  it("has source files to check", () => {
    expect(core.length).toBeGreaterThan(10);
  });

  for (const path of core) {
    it(relative(root, path), () => {
      const match = code(readFileSync(path, "utf8")).match(FORBIDDEN);
      expect(match?.[0] ?? null).toBeNull();
    });
  }

  it("index.ts doesn't export the browser adapter", () => {
    expect(code(readFileSync(join(root, "index.ts"), "utf8"))).not.toMatch(/from\s+["'][^"']*browser/);
  });

  it("the root exports the host-free core: clock (without fake clock), signals, values (without shapeEquals) and layout", async () => {
    const rootEntry: Record<string, unknown> = await import("../index");
    const omitted: Record<string, ReadonlySet<string>> = {
      clock: new Set(["createFakeClock"]),
      values: new Set(["shapeEquals"]),
    };
    for (const entry of ["clock", "signals", "values", "layout"]) {
      const mod = (await import(`../src/${entry}/index.ts`)) as Record<string, unknown>;
      const skip = omitted[entry];
      for (const [name, value] of Object.entries(mod)) {
        if (skip?.has(name)) expect(rootEntry[name], `${entry}: ${name} omitted from root`).toBeUndefined();
        else expect(rootEntry[name], `${entry}: ${name}`).toBe(value);
      }
    }
    for (const entry of ["gestures", "drag"]) {
      const mod = (await import(`../src/${entry}/index.ts`)) as Record<string, unknown>;
      for (const name of Object.keys(mod)) expect(rootEntry[name], `${entry}: ${name} not in root`).toBeUndefined();
    }
  });
});
