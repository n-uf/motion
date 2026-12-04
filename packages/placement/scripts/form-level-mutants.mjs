/**
 * A form's level and rank (src/stack/model.ts, src/stack/layout.ts, src/stack/ladder.ts) and their red controls: each
 * mutant breaks one part of the rule, and a named assertion has to fail on it. Run with the repository's mutant runner
 * (scripts/mutants.mjs):
 *
 *   node scripts/form-level-mutants.mjs            every mutant (in the package's folder)
 *   node scripts/form-level-mutants.mjs 2 9        these
 *   node scripts/form-level-mutants.mjs control    none: the tests as they are, all green
 */
import { startVitest } from "vitest/node";
import { runMutants } from "../../../scripts/mutants.mjs";

const LEVEL = "test/stack-level.test.ts";
const CROSS = "test/stack-cross-reverse.test.ts";
const model = "src/stack/model.ts";
const layout = "src/stack/layout.ts";
const ladder = "src/stack/ladder.ts";

const ORDER = "const formOrder = (fa: StackForm, fb: StackForm): number => formLevel(fa) - formLevel(fb) || formRank(fa) - formRank(fb);";
const KEPT_AFTER = "  const order = formOrder(fa, fb);\n  if (order !== 0) return order;\n  const ka = items[a]!.kept ? 1 : 0;\n  const kb = items[b]!.kept ? 1 : 0;\n  if (ka !== kb) return ka - kb;\n";

const MUTANTS = [
  {
    n: 1,
    what: "the order ignores the level",
    patches: [[layout, ORDER, "const formOrder = (fa: StackForm, fb: StackForm): number => formRank(fa) - formRank(fb);"]],
    by: [LEVEL, /seed \d+: level by level/],
  },
  {
    n: 2,
    what: "a level is 1000 added to the rank (a priority of 1000 or more carries a step past a pin)",
    patches: [[layout, ORDER, "const formOrder = (fa: StackForm, fb: StackForm): number => formRank(fa) + 1000 * formLevel(fa) - formRank(fb) - 1000 * formLevel(fb);"]],
    // (killed first by the order itself; "the promise, as drawn" is red on it too)
    by: [LEVEL, /seed \d+: level by level/],
  },
  {
    n: 3,
    what: "kept comes before the level",
    patches: [[layout, KEPT_AFTER, "  const ka = items[a]!.kept ? 1 : 0;\n  const kb = items[b]!.kept ? 1 : 0;\n  if (ka !== kb) return ka - kb;\n  const order = formOrder(fa, fb);\n  if (order !== 0) return order;\n"]],
    by: [LEVEL, /seed \d+: level by level/],
  },
  {
    n: 4,
    what: "a negative level is read as it is",
    patches: [[model, "Number.isInteger(f.level) && f.level > 0 ? f.level : 0", "Number.isInteger(f.level) ? f.level : 0"]],
    by: [LEVEL, /one reading: level -1/],
  },
  {
    n: 5,
    what: "a fraction is read as a level",
    patches: [[model, "Number.isInteger(f.level) && f.level > 0 ? f.level : 0", "Number.isFinite(f.level) && f.level > 0 ? f.level : 0"]],
    by: [LEVEL, /one reading: level 0\.5/],
  },
  {
    n: 8,
    what: "the ladder's tier steps carry the pin too",
    patches: [[ladder, "{ kind: \"row\", rank: tierRank(t, i), tiers: tiersOf(all) }", "{ kind: \"row\", rank: tierRank(t, i), ...pin, tiers: tiersOf(all) }"]],
    by: [LEVEL, /the ladder's pin is its level|tier steps carry no level/],
  },
  {
    n: 9,
    what: "the ladder still adds the pin to the rank, as 26.12.2 did",
    patches: [[ladder, "rank: 4 * RANK_TIER + k / n, ...pin", "rank: 4 * RANK_TIER + k / n + level * 1000, ...pin"]],
    by: [LEVEL, /the ladder's ranks at every level/],
  },
  {
    n: 10,
    what: "the column's menu is not pinned",
    patches: [[ladder, "{ kind: \"menu\", main: { min: 0, natural: 0 }, cross: { natural: 0 }, ...pin },", "{ kind: \"menu\", main: { min: 0, natural: 0 }, cross: { natural: 0 } },"]],
    by: [LEVEL, /the ladder's column menu/],
  },
  {
    n: 11,
    what: "the menu's grow-back check reads the rank only",
    patches: [[layout, "formOrder(form(i), form(j)) >= 0", "formRank(form(i)) - formRank(form(j)) >= 0"]],
    by: [LEVEL, /grows back level by level, with no history/],
  },
  {
    n: 12,
    what: "an overflowed bar squeezes by rank only",
    patches: [[layout, "const order = [...group].sort((a, b) => givesWayBefore(items, a, form(a), b, form(b)));", "const order = [...group].sort((a, b) => formRank(form(a)) - formRank(form(b)));"]],
    by: [LEVEL, /squeezed level by level/],
  },
  {
    n: 18,
    what: "the rank comes before the level",
    patches: [[layout, ORDER, "const formOrder = (fa: StackForm, fb: StackForm): number => formRank(fa) - formRank(fb) || formLevel(fa) - formLevel(fb);"]],
    by: [LEVEL, /seed \d+: level by level/],
  },
  {
    n: 20,
    what: "a batch into the » takes any stuck item, whatever its level",
    patches: [[layout, "(j >= 0 && formLevel(items[i]!.forms[j]!) <= open ? j : -1)", "j"]],
    by: [LEVEL, /seed \d+: level by level/],
  },
  {
    n: 24,
    what: "a previous fit is dropped once any form has a level",
    patches: [[layout, "if (!previous || previous.need === undefined) return fresh;", "if (!previous || previous.need === undefined || input.items.some((it) => it.forms.some((f) => f.level !== undefined))) return fresh;"]],
    by: [LEVEL, /seed \d+: (a level change alone keeps every form|and with no overflow, the whole fit)|the higher level grows back first, with no history/],
  },
  {
    n: 25,
    what: "growing back with no history reads the order by rank only",
    patches: [[layout, "const comesBefore = (a: number, b: number): boolean => givesWayBefore(items, b, items[b]!.forms[at[b]!]!, a, items[a]!.forms[at[a]!]!) < 0;", "const comesBefore = (a: number, b: number): boolean => formRank(items[b]!.forms[at[b]!]!) - formRank(items[a]!.forms[at[a]!]!) < 0;"]],
    by: [LEVEL, /the higher level grows back first, with no history/],
  },
  {
    n: 26,
    what: "a growing title's hold takes same-kind steps of every level (hold first): a pinned group folds a control before the title shrinks",
    patches: [[layout, "sameKind(i, to[i]!) && formLevel(items[i]!.forms[to[i]!]!) <= low ? to[i]! : -1", "sameKind(i, to[i]!) ? to[i]! : -1"]],
    by: [LEVEL, /pin first: the title shrank before|seed \d+: level by level/],
  },
  {
    n: 28,
    what: "a title's hold ends at its level's first kind change: a levelled title shrinks before a step of a lower level that changes a form's kind",
    patches: [[layout, "if (low >= top && menuBatch(below) === null) {", "if (menuBatch(below) === null) {"]],
    by: [LEVEL, /the title \(level \d\) shrank while/],
  },
  // (27 and 29 read the hold of a step from its level; a step records its hold now, and an older history has no levels)
  {
    n: 30,
    what: "a fit starts with the title held whatever its history: a walk down holds a title that has shrunk again",
    patches: [[layout, "hold = idx.some(holds) && !hist.some((s) => s.held === false);", "hold = idx.some(holds);"]],
    by: [LEVEL, /exact reverse beside a title|at 70, from 85: as fresh/],
  },
  {
    n: 31,
    what: "growing back reads a step's kind, not its recorded hold: a step taken after the shrink is tried with the title held",
    patches: [[layout, "s.held ?? formStepGroup(", "formStepGroup("]],
    by: [LEVEL, /exact reverse(, with levels| beside a title)|at 85, from 70: the icons|out of the », as fresh/],
  },
  {
    n: 32,
    what: "a step records no hold",
    patches: [[layout, ", ...(idx.some(holds) ? { held: hold } : {}) });", " });"]],
    by: [LEVEL, /exact reverse(, with levels| beside a title)|at 85, from 70: the icons|out of the », as fresh/],
  },
  {
    n: 33,
    what: "a title shrinks before a batch into the » of a lower level",
    patches: [[layout, "if (low >= top && menuBatch(below) === null) {", "if (low >= top) {"]],
    by: [LEVEL, /the level-0 batch went into the » before the level-1 title shrank/],
  },
  {
    n: 34,
    what: "a history without holds (an older version's) reads every step as taken while the title held",
    patches: [[layout, "s.held ?? formStepGroup(forms(s)[s.from]!) === formStepGroup(forms(s)[s.to]!);", "s.held ?? true;"]],
    by: [LEVEL, /from an older history/],
  },
  {
    n: 35,
    what: "growing back refuses any form too wide across, though the way down keeps one whose next form is the »",
    patches: [[layout, "changed.every((j) => !stepsAcross(j, c0))) return true;", "changed.every((j) => !tooWide(j, c0))) return true;"]],
    by: [CROSS, /exact reverse with a form too wide across|back up as fresh/],
  },
];

await runMutants({ startVitest, packagePath: "packages/placement", mutants: MUTANTS, property: LEVEL });
