/** Playing landing rows: the runner over any host, and the in-memory reference host over `dockDrag()`. */
import type { Point } from "@n-uf/placement";
import { dockDrag } from "../drag";
import type { DockLaneOptions } from "../lanes";
import { solve } from "../solve";
import { landingIssues, worstTrail } from "./landing-rules";
import type { LandingCase, LandingCaseFrame, LandingCaseGuide, LandingCaseHost, LandingCaseResult, LandingRule } from "./landing-types";

/**
 * Plays every row on `host` and says what differs; a row that throws fails.
 */
export async function runLandingCases(rows: readonly LandingCase[], host: LandingCaseHost): Promise<LandingCaseResult[]> {
  const out: LandingCaseResult[] = [];
  for (const row of rows) {
    try {
      const played = await host.play(row);
      const { frames, layout, before } = played;
      const issues = landingIssues(row, frames, layout, before, played.stretchPositions);
      const over = row.moving?.trailOverSlow;
      if (over) {
        // The same path played slowly: how far the landing gets from the pointer at worst there.
        const slow = await host.play({ ...row, speed: over.slow });
        const fast = worstTrail(frames);
        const bound = worstTrail(slow.frames) + over.by;
        if (fast > bound + 0.5) issues.push(`the landing trails the pointer by ${Math.round(fast)} px, more than a slow hand's ${Math.round(bound - over.by)} px plus ${over.by}`);
      }
      const failures = issues.map((l) => `${row.id}: ${l}`);
      out.push({ id: row.id, ok: failures.length === 0, failures, skipped: null });
    } catch (e) {
      out.push({ id: row.id, ok: false, failures: [`${row.id}: ${e instanceof Error ? e.message : String(e)}`], skipped: null });
    }
  }
  return out;
}


/** One sample interval of the reference host, ms (125 Hz). */
const SAMPLE = 8;

/**
 * The in-memory reference host for landing rows: `lanes()` over the state as solved, the landing model `landing` makes
 * (`createLandingModel`), a frame every 8 ms along the path (and on through the rest, the same point again), and a
 * release that commits the spot's or the float's `after(...).state`.
 */
export function createLandingHost(o: { readonly landing: LandingRule; readonly stretchPositions?: DockLaneOptions["stretchPositions"] }): LandingCaseHost {
  return {
    play(row) {
      const s = row.state;
      const previous = solve(s);
      const own = previous.items[row.item];
      if (!own) throw new Error(`no item ${row.item}`);
      const press = row.path[0]!;
      const grab = { x: press.x - own.rect.x, y: press.y - own.rect.y };
      // `stretchPositions` left out, the library's default.
      const laneOptions: DockLaneOptions = { previous, grab, ...(o.stretchPositions ? { stretchPositions: o.stretchPositions } : {}) };
      const drag = dockDrag(s, row.item, laneOptions);
      const model = o.landing({ ...drag, preview: { mode: "placeholder", placeGuides: "near" } });
      const frames: LandingCaseFrame[] = [];
      const play = (p: Point, t: number, moving: boolean): void => {
        const f = model.update(p, t);
        const guides: LandingCaseGuide[] = drag.guides(f).map((g) => ({ id: g.id, lane: g.lane, kind: g.kind, rect: g.rect }));
        frames.push({ t, point: p, moving, region: f.region, lane: f.lane, spot: f.spot, landing: f.landing, room: f.room, guides, ...(f.pending ? { pending: f.pending } : {}) });
      };
      let t = 0;
      let at = press;
      for (let i = 1; i < row.path.length; i++) {
        const a = row.path[i - 1]!;
        const b = row.path[i]!;
        const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / row.speed / SAMPLE));
        for (let k = 1; k <= n; k++) play((at = { x: a.x + ((b.x - a.x) * k) / n, y: a.y + ((b.y - a.y) * k) / n }), (t += SAMPLE), true);
      }
      for (let r = SAMPLE; r <= (row.rest ?? 0); r += SAMPLE) play(at, (t += SAMPLE), false);
      const out = model.release(at, t);
      // The release commits its held place's layout (`after`); home commits nothing.
      const next = out && !(out.kind === "spot" && out.home) ? drag.after(out).state : s;
      return { frames, layout: solve(next, { previous }), before: previous, ...(o.stretchPositions ? { stretchPositions: o.stretchPositions } : {}) };
    },
  };
}
