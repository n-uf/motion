/**
 * The edge stack's shapes. A stack is the items along one edge of a stage: a column (vertical, a side region) or a
 * row (horizontal, a bar). An item is a panel or a control group; it declares its forms, largest first, and the
 * solver (`fitStack`) picks one per item. Plain data in and out: no words, no time, no DOM.
 *
 * A form's kind is the host's label, the name it draws by: a known one or any string of the host's. What a solver reads is
 * said by fields: `setsCross` (it sets the stack's cross size), `body` (it shows its body: what `open` stands for),
 * `folded` (it shows only its bar: what `header` and `fold` stand for), `compact` (icons only: what `icons` stands for),
 * `menu` (no room of its own: the » entry stands for it), `ownCross` (drawn at its own size across under the stack's
 * `ownCross`: what the group kinds `row`, `stacked`, `wrap`, `icons`, `fold` stand for), `rail` (a rail's form), `panel`
 * (a panel's form: what `open`, `header` and `rail` stand for), `stepGroup` (the variants the title rule steps first:
 * default the kind), `title`, `wrap` and `hides`. The seven that a kind stands for default from its traits
 * (`FORM_KIND_TRAITS` in `kinds.ts`, all false for a kind it doesn't list); the solver reads no kind but through them (a
 * kept fit's form at the same index is matched by its kind, a label compared, never read). Panel and group kinds may be
 * mixed on one item.
 */
import { EPS } from "../geometry";
import { FORM_KIND_TRAITS, type FormTraits, type StackAxis, type StackFormKind } from "./kinds";
import { nonNeg, wrapCross, wrapFits, wrapRows, type WrapSpec } from "./wrap";

export type { FitOptions, PlacedStackItem, StackFit, StackMenu, StackNote, StackNoteCode, StackStep } from "./fit";
export { FORM_KIND_TRAITS, type FormTraits, type GroupFormKind, type KnownStackFormKind, type PanelFormKind, type StackAxis, type StackFormKind } from "./kinds";
export { wrapCross, wrapLines, wrapRows, type WrapSpec } from "./wrap";

/**
 * Along the stack: `min` is the least it is drawn while the stack fits (a stack that doesn't, the `overflow` note, draws
 * its items squeezed, under it: see `fitStack`), `natural` what it asks for; `grows` takes spare length.
 */
export interface MainSize {
  readonly min: number;
  readonly natural: number;
  readonly grows?: boolean;
}

/** One way to draw an item. A `menu` form takes no room in the stack (the » entry stands for it). */
export interface StackForm {
  readonly kind: StackFormKind;
  readonly main: MainSize;
  /**
   * Across the stack: `natural` is what this form asks for (it sets the stack's cross size when `setsCross`); `min`
   * is the least it can be drawn across (default `natural`). A form that doesn't set the cross size takes its next
   * form only when its `min` is over the stack's cross size, so a header stays in a column an open panel made
   * narrow when it has a small `min`.
   */
  readonly cross: { readonly natural: number; readonly min?: number };
  /**
   * Whether this form sets the stack's cross size (the column's width, the bar's height). Default: true for a
   * panel's `open`, false for everything else (a group never sets a column's width).
   */
  readonly setsCross?: boolean;
  /**
   * It shows its body: an open panel. Default: true for the kind `open`. It sets the cross size unless `setsCross` says
   * otherwise, and a window model reads it as the item being open.
   */
  readonly body?: boolean;
  /**
   * It shows only its bar: a panel folded to its header, a group folded to its grip and ». Default: true for the kinds
   * `header` and `fold`. A window model reads it as folded: a hand fold takes the first such form, and a float in it
   * keeps its bar's height.
   */
  readonly folded?: boolean;
  /** Icons only. Default: true for the kind `icons`. A window model's compact (icons-only) edge takes it. */
  readonly compact?: boolean;
  /**
   * Give-way order within the form's `level` (default 0): any finite number, negative included; anything else reads 0
   * (`formRank`). When the stack is too long, the step taken is the one into the next form of the lowest level, then of
   * the lowest rank, across all items (the form the item would take, not the one it leaves); ties go unkept before kept,
   * then the item used longest ago, then the later in the stack. Adding one number to every rank of a stack changes
   * nothing.
   */
  readonly rank?: number;
  /**
   * The form's level (default 0): a whole number, 0 or more; anything else reads 0 (`formLevel`). A level comes before
   * the rank in the order: every step into a form of a lower level is taken before any step into a form of a higher
   * level, whatever their ranks. It is a pin: `controlLadder` sets it from `keep` on a pinned group's partial folds, fold
   * and menu, so every group of a lower level gives way entirely before the pinned one folds a control. Room coming back
   * reads the same order backwards.
   */
  readonly level?: number;
  /**
   * A form whose length depends on the cross size it gets (meant for a column of words). With it, `main` and `cross` are
   * computed and the given ones ignored: the rows are laid once the stack's cross size is known (beside the lead, a
   * hanging indent), and `main.min` and `main.natural` are rows × `row`. It fits a cross size only when no row but the
   * last holds a single word (`formFitsCross`); below that it is too wide and takes its next form, and `cross.min` is the
   * narrowest cross where it fits (`formCrossMin`). Its one-row width (lead, words and gaps) counts as `cross.natural` only
   * with `setsCross: true`; such a setter is clamped to the stack's limits like any setter and, without `strictCross`,
   * never goes to its next form. Give-way, fits, `previous` and growth use the computed length; under `ownCross` the item
   * is drawn as wide as its rows need. A word group needs an `icons` form after it: vertical places skip `wrap` forms.
   */
  readonly wrap?: WrapSpec;
  /**
   * A grip at the form's start along the stack, this long (an icons strip's horizontal grip on top). A window model (`@n-uf/docking`)
   * reports its rect; a `wrap` form's grip is its lead cell instead.
   */
  readonly grip?: number;
  /**
   * The control ids this form leaves out, against the item's first form: a compact variant of a toolbar (a row form
   * between the full row and its wrap, smaller, its "+N" cell counted in its size) hides some controls a "+N" control
   * reaches. Any form may set it (a wrap, icons or menu form too). The ladder reads it nowhere: a variant is a form like
   * any other, taken in order, giving way and coming back by the usual rules. `@n-uf/docking` reports the chosen form's ids
   * as `hidden`.
   */
  readonly hides?: readonly string[];
  /**
   * Each shown control's tier, by control id (0 the longest), set by `controlLadder` on every row form it generates (not
   * on `fold` and `menu`): a host draws each control at its tier from it, with no knowledge of the ladder's order. It is
   * always a valid index into the control's own `tiers` (a control with fewer tiers than the group stays on its last; a
   * control with no tiers reports 0). A
   * hand-written form leaves it out. `@n-uf/docking` reports the chosen form's as the item layout's `tiers`.
   */
  readonly tiers?: Readonly<Record<string, number>>;
  /**
   * A `rail` form that draws the item's title along the rail (its name and count, turned to run along it) instead of
   * its tile. Put it just before the item's tile `rail` form: in a rail the two are steps on the ladder, the title giving
   * way to the tile by the usual rules and coming back in exact reverse. Its `main` is the title's length along the rail,
   * measured by the host. A stack offers it only with `StackInput.titles`; otherwise it is passed over like a form that
   * isn't there (never started in, stepped into or grown back to). `@n-uf/docking` offers it in a rail whose side shows
   * titles (`DockState.railModes`, default `"titles"`) and reports the side it reads from (`DockItemLayout.railTitle`).
   */
  readonly title?: boolean;
  /**
   * It has no room of its own: the » entry stands for it while the item is in it. Default: true for the kind `menu`. A
   * stack's » menu holds exactly the items in such a form (`StackMenu.items`).
   */
  readonly menu?: boolean;
  /**
   * Under `StackInput.ownCross`, it is drawn at its own `cross.natural` (clamped to the stack's cross size; a `wrap` form
   * as wide as its rows need) from the start edge, instead of across the whole stack. Default: true for the group kinds
   * (`row`, `stacked`, `wrap`, `icons`, `fold`), false for the panel kinds and a menu form. Without `ownCross` it is
   * never read.
   */
  readonly ownCross?: boolean;
  /**
   * It is a rail's form: the item's tile, or with `title` its title, in a rail. Default: true for the kind `rail`. A
   * window model reads it; the solver doesn't.
   */
  readonly rail?: boolean;
  /**
   * It is a panel's form, not a control group's. Default: true for the kinds `open`, `header` and `rail`; false for the
   * group kinds, a menu form and any other kind. A window model reads it; the solver doesn't.
   */
  readonly panel?: boolean;
  /**
   * The step group it belongs to: forms of one item with the same key are variants of one form (a toolbar's full row and
   * its compact rows). The title rule reads it: while a growing item that takes no steps holds its natural length, only
   * steps within a step group are taken (`StackItem.fixed`). Default: the form's kind.
   */
  readonly stepGroup?: string;
}

/** Whether an item takes give-way steps: a movable one, or a fixed one with `stepping`. */
export const itemSteps = (item: { readonly fixed?: boolean; readonly stepping?: boolean }): boolean => item.fixed !== true || item.stepping === true;

/** A form's rank as the solver reads it: `rank` when it is a finite number, else 0. */
export const formRank = (f: StackForm): number => (typeof f.rank === "number" && Number.isFinite(f.rank) ? f.rank : 0);
/** A form's level as the solver reads it: `level` when it is a whole number, 0 or more, else 0. */
export const formLevel = (f: StackForm): number => (typeof f.level === "number" && Number.isInteger(f.level) && f.level > 0 ? f.level : 0);

/** A form's flag: its own say, else its kind's trait, else false (a kind with no traits). */
const flag = (f: StackForm, name: keyof FormTraits): boolean => f[name] ?? FORM_KIND_TRAITS[f.kind]?.[name] ?? false;
/** Whether a form shows its body (`body`, default: the kind `open`). */
export const formBody = (f: StackForm): boolean => flag(f, "body");
/** Whether a form shows only its bar (`folded`, default: the kinds `header` and `fold`). */
export const formFolded = (f: StackForm): boolean => flag(f, "folded");
/** Whether a form is icons only (`compact`, default: the kind `icons`). */
export const formCompact = (f: StackForm): boolean => flag(f, "compact");
/** Whether a form has no room of its own, the » entry standing for it (`menu`, default: the kind `menu`). */
export const formMenu = (f: StackForm): boolean => flag(f, "menu");
/** Whether a form is drawn at its own size across under `ownCross` (`ownCross`, default: the group kinds). */
export const formOwnCross = (f: StackForm): boolean => flag(f, "ownCross");
/** Whether a form is a rail's (`rail`, default: the kind `rail`). */
export const formRail = (f: StackForm): boolean => flag(f, "rail");
/** Whether a form is a panel's (`panel`, default: the kinds `open`, `header` and `rail`). */
export const formPanel = (f: StackForm): boolean => flag(f, "panel");
/** Whether a form's words wrap: it has a `wrap` spec. Its kind says nothing here: a form named `wrap` with no spec doesn't. */
export const formWraps = (f: StackForm): boolean => f.wrap !== undefined;
/** Whether a form sets the stack's cross size: its own say, else whether it shows its body. */
export const formSetsCross = (f: StackForm): boolean => f.setsCross ?? formBody(f);
/** A form's step group (`stepGroup`, default: its kind). */
export const formStepGroup = (f: StackForm): string => f.stepGroup ?? f.kind;

/**
 * The least a form can be drawn across the stack: its `cross.min` (default its `natural`), or for a `wrap` form the
 * narrowest cross size at which its rows fit (no single word on a row but the last). A window model's size clamp and
 * column shrink read it too.
 */
export function formCrossMin(f: StackForm): number {
  if (f.wrap) return wrapCross(f.wrap).min;
  const v = f.cross.min ?? f.cross.natural;
  return Number.isFinite(v) ? v : 0;
}

/** A form's length along the stack: its `main` size, or for a `wrap` form its rows at cross size `cross` times the row height. */
export function formMain(f: StackForm, which: "min" | "natural", cross: number): number {
  if (formMenu(f)) return 0;
  if (f.wrap) return wrapRows(f.wrap, cross).rows * nonNeg(f.wrap.row);
  return nonNeg(f.main[which]);
}

/**
 * Whether a `wrap` form fits cross size `cross`: every word fits beside the lead, and no row but the last holds a single
 * word. True for any other form (their `cross.min` decides).
 */
export const formFitsCross = (f: StackForm, cross: number): boolean => (f.wrap ? wrapFits(f.wrap, cross) : true);

/**
 * The length a person asked an item to have, px along a stack, per axis: a flex basis. `column` is read by a stack that
 * runs down, `row` by one that runs across, so an item that moves to a stack of the other axis never reads a length
 * meant for this one.
 */
export interface StackLengths {
  readonly column?: number;
  readonly row?: number;
}

export interface StackItem {
  readonly id: string;
  /** Largest first. The solver starts at `from` and steps down one at a time. An item with none is left out. */
  readonly forms: readonly StackForm[];
  /** How recently it was used: the smaller, the longer ago, the sooner it gives way. */
  readonly used: number;
  /** Kept: gives way after every item that isn't. */
  readonly kept?: boolean;
  /**
   * The first form the item may take, an index into `forms` (default 0; a panel folded by hand starts at its header).
   * The solver never goes above it. `form` in the result and in the notes are indexes into `forms`, not into what is
   * left after `from`.
   */
  readonly from?: number;
  /**
   * A fixed item is a reserved room, such as the title and the window controls of a title bar. It never gives way:
   * it keeps its first allowed form (`forms[from]`) whatever the length or the cross size, so it is never in the » menu
   * unless that is the form it starts in, and it doesn't take part in `previous`'s growing back. It counts toward the
   * length like any item (the others give way around it, and a stack too short for it overflows and draws it squeezed,
   * under its least, before any item that takes steps: "never gives way" means it never leaves its form). It is never
   * dropped: `stackGaps` refuses every gap for it, and a drop beside it never squeezes it. Whether it may sit among others (or
   * first, or last) is the host's; placement lays out the items it is given. With `stepping` it keeps only the reserved
   * place and takes its steps like any item.
   */
  readonly fixed?: boolean;
  /**
   * A fixed item that still takes steps (default false; read only with `fixed`): it keeps its reserved place (never
   * dropped: `stackGaps` refuses every gap for it) but steps through its forms, into the » menu too, gives way by the
   * usual order and grows back in exact reverse: its fit is a movable item's with the same forms, `used` and `kept`. It
   * never holds for the title rule (that is a growing item that takes no steps); to have it shorten last, make it `kept`
   * or rank its forms. A drop beside it may step it, as it may a movable item, but never squeezes it under its form's
   * `main.min`.
   */
  readonly stepping?: boolean;
  /**
   * The length asked for along the stack (default none). While the item is in a form that grows (`main.grows`; a `wrap`
   * form that grows shares spare length too), the solver reads it, for the stack's axis, in place of that form's `main.natural`; the form's
   * `main.min` stays the least, a floor on the drawn size and not on the ask, and a value that isn't a finite number over
   * 0 is no asked length (a 0 asks nothing: the item reads its natural). There is no new formula: with spare length the sized items share it in proportion to their
   * lengths (one whose share would be under its least is drawn at its least, the others share the rest), short of length
   * they interpolate between their least (an ask under it reads as the least) and their length, so a stack too short for
   * all of them still trades room between them. A form that doesn't grow ignores it (the length is kept for when the item grows again), and so does a
   * stack of the other axis. A stack whose items declare none is laid out exactly as before. What gives way and in
   * which order never reads it. It is in ask units, not drawn px: with room to spare a drawn size is the ask times the
   * shared scale, or its least when that is more. `resizeBetween` and `resetBetween` write it for the pair only; `resetLengths` clears it.
   */
  readonly lengths?: StackLengths;
}

/** The cross size a stack may take. With no form setting it, the stack is a `rail` wide (default {@link DEFAULT_RAIL}). */
export interface CrossLimits {
  readonly min: number;
  readonly max: number;
  readonly rail?: number;
}

export interface StackInput {
  readonly axis: StackAxis;
  /** The stack's length along the axis. */
  readonly length: number;
  readonly cross: CrossLimits;
  /** In order, from the start of the stack. */
  readonly items: readonly StackItem[];
  /** The » menu entry's size along the stack, taken only while an item is in the menu (default {@link DEFAULT_MENU}). */
  readonly menu?: { readonly main: number };
  /**
   * The space between neighboring drawn items, px (default 0). The » entry is a neighbor of the last drawn item. It
   * counts toward the length and the rects include it, so an app draws at the solver's rects.
   */
  readonly gap?: number;
  /** Space before the first item and after the last (or after the » entry), px (default 0 each). Counts toward the length. */
  readonly pad?: { readonly start?: number; readonly end?: number };
  /**
   * Strict cross sizes (default false): a form is never drawn thinner than its `cross.min` (default its `natural`), so a
   * form that sets the cross size and has a `cross.min` over `cross.max` steps down to its next form (never into the
   * menu: with only the menu left it keeps its last drawn form and a `too-wide` note says so). Without it such a form is
   * only clamped to `cross.max`, as it always was.
   */
  readonly strictCross?: boolean;
  /**
   * Which items this stack takes (default: every item). `stackGaps` refuses every gap for an item it doesn't accept, so
   * a toolbar-only stack takes no panel and a panel-only one no group. What an item's kind is
   * stays the host's: placement only calls this, on the dragged item, and `fitStack` never does (items already in the
   * stack are laid out as given).
   */
  readonly accepts?: (item: StackItem) => boolean;
  /**
   * Groups take their own size across (default false: every item spans the stack's cross size). With it, an item whose
   * current form has the flag of the same name (`StackForm.ownCross`, by default the group kinds `row`, `stacked`, `wrap`,
   * `icons` and `fold`) is drawn `cross.natural` across (a `wrap` form as wide as its rows need), clamped to the stack's
   * cross size, from the stack's start edge across (the left of a column, the top of a bar), so a group in a side column is
   * as wide as its own form asks, not as the column. A form without the flag (by default the panel kinds `open`, `header`
   * and `rail`, and a kind of the host's own) and the » entry still span it: every open panel and header fills the column.
   * The form's `ownCross` decides, not its kind and not `setsCross`, which still decides the stack's cross size as before:
   * a group's form that sets it (words in a column: `stacked` with `setsCross: true`) widens the column to the widest such
   * group but is drawn at its own width. The stack's cross size, the forms, the notes and the lengths are as without it;
   * only the rects of the forms with the flag are narrower.
   */
  readonly ownCross?: boolean;
  /**
   * Offer the forms marked `title` (default false: they are passed over, so a stack without it lays out as if they
   * weren't declared). A rail showing titles sets it.
   */
  readonly titles?: boolean;
}

/** The width of a stack nothing open holds, px. */
export const DEFAULT_RAIL = 30;
/** The » menu entry's size along the stack, px. */
export const DEFAULT_MENU = 28;

const finite = (x: number, fallback: number): number => (Number.isFinite(x) ? x : fallback);

/**
 * The cross limits with a non-number replaced: `min` and `rail` that aren't finite become 0 and the default rail, a
 * `max` that is NaN becomes no limit (Infinity is one already), and `max` is never under `min`.
 */
export function limitsOf(input: StackInput): { readonly min: number; readonly max: number; readonly rail: number } {
  const min = Math.max(0, finite(input.cross.min, 0));
  const max = Number.isNaN(input.cross.max) ? Infinity : input.cross.max;
  return { min, max: Math.max(min, max), rail: Math.max(0, finite(input.cross.rail ?? DEFAULT_RAIL, DEFAULT_RAIL)) };
}
export const menuMain = (input: StackInput): number => Math.max(0, finite(input.menu?.main ?? DEFAULT_MENU, DEFAULT_MENU));

/** The gap and padding with a non-number or a negative one replaced by 0. */
export function spacingOf(input: StackInput): { readonly gap: number; readonly start: number; readonly end: number } {
  const px = (x: number | undefined): number => Math.max(0, finite(x ?? 0, 0));
  return { gap: px(input.gap), start: px(input.pad?.start), end: px(input.pad?.end) };
}

/**
 * The length item `item` asks for along an `axis` stack while it is in `form`, or undefined: it asks for none, the
 * value isn't a finite number over 0 (a length of 0, or under `EPS`, is no length: the item reads its natural), or the
 * form doesn't grow (a form with no `main.grows`, the menu). A `wrap` form that grows reads it like any growing form: it
 * shares spare length, so its length is one a divider drag writes.
 */
export function askedLength(item: StackItem, form: StackForm, axis: StackAxis): number | undefined {
  const v = item.lengths?.[axis];
  if (v === undefined || !Number.isFinite(v) || v <= EPS) return undefined;
  return !formMenu(form) && form.main.grows === true ? v : undefined;
}

/** `input` with `item` inserted at index `at` (clamped to the items' range). */
export function withItem(input: StackInput, item: StackItem, at: number): StackInput {
  const k = Math.min(Math.max(0, Math.floor(at)), input.items.length);
  return { ...input, items: [...input.items.slice(0, k), item, ...input.items.slice(k)] };
}
