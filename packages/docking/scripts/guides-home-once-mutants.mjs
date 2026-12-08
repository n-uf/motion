/**
 * The rule "Under All, home is one place, drawn once" (src/drag.ts: `guides`, src/lanes.ts: `piecesLess`, `edgeMarks`)
 * and its property (test/guides-home-once.test.ts), with its red controls: each mutant breaks one part of the rule, and
 * a named clause of the property has to fail on it. Run with the repository's mutant runner (scripts/mutants.mjs):
 *
 *   node scripts/guides-home-once-mutants.mjs                    every mutant (in the package's folder)
 *   node scripts/guides-home-once-mutants.mjs 2                  these
 *   node scripts/guides-home-once-mutants.mjs --only "<what>"    the one with this exact name
 *   node scripts/guides-home-once-mutants.mjs control            none: the property as it is, all green
 */
import { startVitest } from "vitest/node";
import { runMutants } from "../../../scripts/mutants.mjs";

const P = "test/guides-home-once.test.ts";
const lanes = "src/lanes.ts";
const drag = "src/drag.ts";

const OWN_LINE = 'if (items.length > 0 && named === pair && !isRefused((a + b) / 2)) out.push({ id: `${lane}/line/${pair}`';
const HOME = 'const isHome = !!ownPlace && g.held?.kind === "spot" && g.held.spot === ownPlace.spot;';
const HOLDS = 'const holds = !isHome && screen !== held && g.held?.kind === "spot" ? placeKeys(g.held.spot, g.lane) : null;';
const OWN = "const own = screen.marks.filter((m) => m.lane === g.lane && notHeld(m));";
const OWN_TWICE =
  'const own = screen.marks.filter((m) => m.lane === g.lane && notHeld(m)).flatMap((m) => (isHome && m.kind === "box" ? [m, { ...m, kind: "line" as const, id: m.id.replace("/box/", "/line/") }] : [m]));';
const places = "src/guide-places.ts";
const U = "test/guide-places.test.ts";
const HATCH = 'return rest.startsWith("hatch/") ? withoutPieces(name.replace(/:(before|after)$/, "")) : name;';
const PIECES = "s.replace(/(?:~[cl]?\\d+|#\\d+)+$/, \"\")";
const NOT_HELD = "const notHeld = (m: DockLaneMark): boolean => !holds || !holds.includes(placeOf(m.id, m.lane));";
const CROSSES =' && c.height > EPS : c.x < r.x + r.width - EPS && r.x < c.x + c.width - EPS && c.width > EPS;';

const MUTANTS = [
  {
    n: 1,
    what: "the own line drawn on one side",
    patches: [[lanes, OWN_LINE, 'if (items.length > 0 && (named === pair || beside === "after") && !isRefused((a + b) / 2)) out.push({ id: `${lane}/line/${pair}`']],
    by: [P, /^places only: a guide is no place of the drag/, /1\. places only/],
  },
  {
    n: 2,
    what: "home's guide cut by the landing the pointer takes there, as any other lane's",
    patches: [[drag, HOME, "const isHome = false;"]],
    by: [P, /^home once: home's guide is not drawn/, /3\. home once/],
  },
  {
    n: 3,
    what: "a line along a lane takes the room of a box",
    patches: [[lanes, CROSSES, " : c.x < r.x + r.width - EPS && r.x < c.x + c.width - EPS;"]],
    by: [P, /^home once: home's guide is not drawn/, /3\. home once/],
  },
  {
    n: 4,
    what: "the place the pointer holds drawn as a guide beside its landing (Outline)",
    patches: [[drag, HOLDS, "const holds: string[] | null = null;"]],
    by: [P, /^pointer's place: it has a guide as well as its landing/, /4\. the pointer's place is its landing \(Outline/],
  },
  {
    n: 5,
    what: "home's guide drawn a second time under another kind (one place, two guides, one rect)",
    patches: [[drag, OWN, OWN_TWICE]],
    by: [P, /^one each: a place has two guides/, /2\. one each \(Outline/],
  },
  {
    n: 6,
    what: "a striped end of the pointer's place left drawn",
    patches: [[places, HATCH, "return name;"]],
    by: [P, /^pointer's place: it has a guide as well as its landing/, /4\. the pointer's place is its landing \(Outline/],
  },
  {
    n: 7,
    what: "a refused stretch's piece (#1) is part of its place's name",
    patches: [[places, PIECES, 's.replace(/(?:~[cl]?\\d+)+$/, "")']],
    by: [U, /^#1: /, /less every piece suffix/],
  },
  {
    n: 8,
    what: "the held place matched by its lane alone: every mark of the held lane leaves",
    patches: [[drag, NOT_HELD, "const notHeld = (_m: DockLaneMark): boolean => !holds;"]],
    by: [P, /^only the pointer's place leaves: another mark is dropped/, /5\. only the pointer's place leaves \(Outline/],
  },
  {
    n: 9,
    what: "the held place matched by the item before it alone: a neighbouring place that shares it leaves too",
    patches: [[drag, NOT_HELD, 'const notHeld = (m: DockLaneMark): boolean => !holds || !holds.some((k) => k.split("|")[0] === placeOf(m.id, m.lane).split("|")[0]);']],
    by: [P, /^only the pointer's place leaves: another mark is dropped/, /5\. only the pointer's place leaves \(Outline/],
  },
];

await runMutants({ startVitest, packagePath: "packages/docking", mutants: MUTANTS.map((m) => ({ bail: 0, ...m })), property: P });
