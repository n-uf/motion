/**
 * One layout for a drag's held frame and its commit, over any solver: `placementDrag(state, subject, options)` gives the
 * drag's base (the state with the subject released, laid out), its home (the gap the release leaves), `after(place)`, the
 * one layout of each held place, and its hit (./hit). See docs/placement.md, Entry: solver.
 */
import type { PlacementBasis, PlacementDrag, PlacementDragOptions, PlacementHit, PlacementHitOptions, PlacementLaid, PlacementLayout, PlacementPreview, PlacementRefusal, PlacementSubject } from "./types";
import { placementHit } from "./hit";

/**
 * The panes to keep open first in the base: those open at the lift, in its order, then the rest of its order. What stays
 * in the subject's old place (`mates`) stands where the subject (`own`) did, so that slot closes or stays open as it did.
 */
function openFirst<K>(lift: PlacementLayout<K>, own: K, mates: readonly K[]): readonly K[] {
  const order = lift.order ?? [];
  const open = [...order.filter((key) => lift.panes.has(key)), ...lift.panes.keys(), ...order];
  return [...new Set([...open.flatMap((key) => (key === own ? [key, ...mates] : [key])), ...mates])];
}

/**
 * The drag of `subject` in `state`. The core owns what every model shares: the lift, the base, home, one remembered
 * preview per place, and the hit. The solver owns its geometry, its places, the change each makes and its refusals.
 *
 * - `after(null)` is home: the lift itself. `after(place)` is the solver's preview, or the lift refused `"withheld"` where
 *   it gives none.
 * - `home` is the subject's lift rect when the release takes an open pane away: a pane alone or a whole stack. A member
 *   torn out of a stack that stays drawn leaves no gap, nor does a subject drawn closed.
 *
 * Throws when the subject is not drawn in `state` (neither it nor the stack it is in): a drag has nothing to lift.
 */
export function placementDrag<S, K, P, L extends PlacementLayout<K>, R extends PlacementRefusal>(
  state: S,
  subject: PlacementSubject<K>,
  options: PlacementDragOptions<S, K, P, L, R>,
): PlacementDrag<S, K, P, L, R> {
  const { solver, area, scroll } = options;
  const key = subject.kind === "pane" ? subject.pane : subject.stack.active;
  const stack = solver.stackOf?.(state, key) ?? null;
  const own = stack?.active ?? key;
  const mates = subject.kind === "pane" ? (stack?.members ?? []).filter((member) => member !== key) : [];

  const lift: PlacementLaid<S, K, L> = { state, layout: solver.solve(state, area) };
  const open = lift.layout.panes.get(own);
  const landing = open ?? lift.layout.closed?.(own);
  if (!landing) {
    const what = subject.kind === "pane" ? `pane ${String(subject.pane)}` : `stack ${subject.stack.id}`;
    throw new Error(`placementDrag: the subject (${what}) is not drawn: neither open nor closed, nor a member of a drawn stack`);
  }
  const released = solver.release(state, subject);
  const base: PlacementLaid<S, K, L> = { state: released, layout: solver.solve(released, area, openFirst(lift.layout, own, mates)) };
  const taken = mates.length === 0 && !base.layout.panes.has(own) && !base.layout.closed?.(own);
  const home = taken && open ? { ...open } : null;

  const homePreview: PlacementPreview<S, K, L, R> = { ...lift, refusal: null, landing };
  const previews = new Map<string, PlacementPreview<S, K, L, R>>();
  const hits = new Map<PlacementBasis, PlacementHit<S, K, P, L, R>>();
  const drag: PlacementDrag<S, K, P, L, R> = {
    subject,
    area,
    lift,
    base,
    home,
    ...(scroll ? { scroll } : {}),
    after(place) {
      if (place === null) return homePreview;
      const id = solver.placeKey(place);
      let preview = previews.get(id);
      if (!preview) previews.set(id, (preview = solver.preview(drag, place) ?? { ...lift, refusal: { code: "withheld" }, landing: null }));
      return preview;
    },
    hit(basis: PlacementBasis, hitOptions?: PlacementHitOptions) {
      let hit = hits.get(basis);
      if (!hit) hits.set(basis, (hit = placementHit(drag, solver, basis, hitOptions)));
      return hit;
    },
  };
  return drag;
}
