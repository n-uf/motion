/**
 * A form's kind and what it stands for. The kind is the host's label, the name it draws by: any string is one. The kinds
 * this package names have traits, the defaults of a form's flags (`FORM_KIND_TRAITS`); a kind of the host's own has none,
 * so its forms say what they are by their flags. The table is the only place a kind is read for its meaning.
 */

/** `"column"` runs the stack down (its main size is a height, its cross size a width); `"row"` runs it across. */
export type StackAxis = "column" | "row";

/** How a panel draws: open (header and body), a header only, a rail icon, or an entry in the » menu. */
export type PanelFormKind = "open" | "header" | "rail" | "menu";
/**
 * How a control group draws: a row of words, the words stacked, `wrap` (the words in rows that wrap to the cross size
 * the item gets; its length follows from `StackForm.wrap`), icons only, `fold` (the group's handle with its own »,
 * in line at its place and with its own length) or an entry in the shared » menu.
 */
export type GroupFormKind = "row" | "stacked" | "wrap" | "icons" | "fold" | "menu";
/** The kinds with traits of their own (`FORM_KIND_TRAITS`). */
export type KnownStackFormKind = PanelFormKind | GroupFormKind;
/** A form's kind: one of the known ones, or any label of the host's (its flags all default to false). */
export type StackFormKind = KnownStackFormKind | (string & {});

/** What a kind stands for: the default of each flag of the same name on `StackForm`. */
export interface FormTraits {
  /** It shows its body. */
  readonly body: boolean;
  /** It shows only its bar. */
  readonly folded: boolean;
  /** Icons only. */
  readonly compact: boolean;
  /** No room of its own: the » entry stands for it. */
  readonly menu: boolean;
  /** Drawn at its own size across under `StackInput.ownCross`. */
  readonly ownCross: boolean;
  /** A rail's form: the item's tile or title in a rail. */
  readonly rail: boolean;
  /** A panel's form, not a control group's. */
  readonly panel: boolean;
}

const NONE: FormTraits = { body: false, folded: false, compact: false, menu: false, ownCross: false, rail: false, panel: false };

/**
 * The traits of each known kind. A kind that isn't here has none: every flag its form leaves out reads false. The table has
 * no prototype, since a kind is any string of the host's: `"constructor"` and `"__proto__"` are kinds it doesn't list.
 */
export const FORM_KIND_TRAITS: Readonly<Record<KnownStackFormKind, FormTraits>> & Readonly<Record<string, FormTraits | undefined>> = Object.assign(Object.create(null) as object, {
  open: { ...NONE, body: true, panel: true },
  header: { ...NONE, folded: true, panel: true },
  rail: { ...NONE, rail: true, panel: true },
  row: { ...NONE, ownCross: true },
  stacked: { ...NONE, ownCross: true },
  wrap: { ...NONE, ownCross: true },
  icons: { ...NONE, compact: true, ownCross: true },
  fold: { ...NONE, folded: true, ownCross: true },
  menu: { ...NONE, menu: true },
});
