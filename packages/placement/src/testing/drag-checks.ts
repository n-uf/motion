/** The checks of a drag's states and layouts: home, the one layout of each place, and what a change keeps. See ./placement. */
import { EPS, overlap, type Rect } from "../../index";
import { copy, sameData } from "../harness";
import type { PlacementLayout, PlacementRefusal, PlacementSubject } from "../solver";
import type { DragRun } from "./run";

const sameRect = (a: Rect | null | undefined, b: Rect | null | undefined): boolean => (!a || !b ? !a && !b : [a.x - b.x, a.y - b.y, a.width - b.width, a.height - b.height].every((d) => Math.abs(d) <= EPS));
/** A subject in words, for a failure. */
export const nameOf = <K>(subject: PlacementSubject<K>): string => (subject.kind === "pane" ? `pane ${String(subject.pane)}` : `stack ${subject.stack.id}`);

/** Every place the solver lists on either basis, once each by key. */
function placesOf<S, K, P, L extends PlacementLayout<K>, R extends PlacementRefusal>({ solver, drag }: Pick<DragRun<S, K, P, L, R>, "solver" | "drag">): readonly P[] {
  const places = (["lift", "base"] as const).flatMap((basis) => solver.candidates(drag, basis).zones.flatMap(({ place }) => (place === null ? [] : [place])));
  return [...new Map(places.map((place) => [solver.placeKey(place), place])).values()];
}

export function checkDrag<S, K, P, L extends PlacementLayout<K>, R extends PlacementRefusal>(run: DragRun<S, K, P, L, R>): void {
  const { solver, drag, check } = run;
  const { lift, base, home, subject, area } = drag;
  const before = copy(lift.state);
  const key = subject.kind === "pane" ? subject.pane : subject.stack.active;
  const drawnAs = (state: S, pane: K): K => solver.stackOf?.(state, pane)?.active ?? pane;
  const rectIn = (layout: L, pane: K): Rect | null => layout.panes.get(pane) ?? layout.closed?.(pane) ?? null;
  const own = drawnAs(lift.state, key);
  /** Every key of a state, as its subjects name them. */
  const keysOf = (state: S): K[] => solver.subjects(state).flatMap((s) => (s.kind === "pane" ? [s.pane] : []));

  const atHome = drag.after(null);
  check("home-is-lift", atHome.state === lift.state && atHome.layout === lift.layout && atHome.refusal === null && sameRect(atHome.landing, rectIn(lift.layout, own)), () => "after(null) is not the lift");
  const alone = subject.kind === "stack" || (solver.stackOf?.(lift.state, key)?.members.length ?? 1) < 2;
  const gap = alone ? (lift.layout.panes.get(own) ?? null) : null;
  check("home-is-the-gap", sameRect(home, gap), () => `home is ${JSON.stringify(home)}, the release leaves ${JSON.stringify(gap)}`);
  if (home) {
    for (const [pane, r] of base.layout.panes) {
      if (overlap(home, r) <= EPS) continue;
      const was = lift.layout.panes.get(lift.layout.panes.has(pane) ? pane : drawnAs(lift.state, pane));
      check("home-over-changed", !was || !sameRect(was, r), () => `home lies over ${String(pane)}, which the release left where it was`);
    }
  }

  const moving = subject.kind === "pane" ? [subject.pane] : subject.stack.members;
  const wanted = new Set(keysOf(lift.state));
  const left = keysOf(base.state);
  check("subject-once", !moving.some((k) => left.includes(k)) && left.length === wanted.size - moving.length, () => `the base holds ${left.map(String).join(", ")}`);

  for (const place of placesOf(run)) {
    const name = solver.placeKey(place);
    const a = drag.after(place);
    check("nothing-changes", drag.after(place) === a, () => `${name}: after() gave another object for the same place`);
    if (a.refusal) {
      const kept = a.state === lift.state && a.layout === lift.layout && a.landing === null;
      check("one-layout", kept, () => `${name}: refused ${a.refusal!.code}, but not the lift`);
      if (a.refusal.code === "withheld") check("withheld-refused", kept && solver.preview(drag, place) === null, () => `${name}: refused withheld, but the solver gives a preview`);
      continue;
    }
    const drawn = drawnAs(a.state, key);
    const again = solver.solve(a.state, area, a.layout.order);
    check("one-layout", sameData(a.layout.panes, again.panes) && sameRect(a.layout.content, again.content) && !!a.landing && sameRect(a.landing, a.layout.panes.get(drawn)), () => `${name}: the layout or the landing is not its state's, laid out anew`);
    const keys = keysOf(a.state);
    check("subject-once", keys.length === wanted.size && keys.every((k) => wanted.has(k)) && new Set(keys).size === keys.length, () => `${name}: the state holds ${keys.map(String).join(", ")}, the lift ${[...wanted].map(String).join(", ")}`);
    if (subject.kind === "stack") {
      const members = solver.stackOf?.(a.state, key)?.members ?? [];
      const at = members.indexOf(moving[0]!);
      check("stack-moves-whole", at >= 0 && moving.every((k, i) => members[at + i] === k), () => `${name}: the stack's members are not together`);
    }
  }
  check("nothing-changes", sameData(lift.state, before), () => "the drag changed the state it was given");
}
