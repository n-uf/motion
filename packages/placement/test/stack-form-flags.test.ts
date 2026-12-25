/**
 * A form's kind is the host's label: `body`, `folded` and `compact` say what `open`, `header`/`fold` and `icons` stand
 * for, and default from the kind, so a form that leaves them out reads as before and one that sets them reads as the
 * kind they stand for, whatever its label. The defaults are one table, `FORM_KIND_TRAITS`; a kind it doesn't list has none.
 */
import { describe, expect, it } from "vitest";
import { FORM_KIND_TRAITS, fitStack, formBody, formCompact, formFolded, formMenu, formOwnCross, formPanel, formRail, formSetsCross, formWraps, type FormTraits, type StackForm } from "../src/stack";

const f = (kind: StackForm["kind"], extra: Partial<StackForm> = {}): StackForm => ({ kind, main: { min: 30, natural: 30 }, cross: { natural: 260 }, ...extra });

describe("the form flags", () => {
  it("default from the kind", () => {
    expect([formBody(f("open")), formBody(f("header")), formBody(f("row"))]).toEqual([true, false, false]);
    expect([formFolded(f("header")), formFolded(f("fold")), formFolded(f("open")), formFolded(f("icons"))]).toEqual([true, true, false, false]);
    expect([formCompact(f("icons")), formCompact(f("row")), formCompact(f("rail"))]).toEqual([true, false, false]);
    expect([formSetsCross(f("open")), formSetsCross(f("header")), formSetsCross(f("open", { setsCross: false }))]).toEqual([true, false, false]);
  });

  it("set by the host, they win over the kind", () => {
    expect(formBody(f("row", { body: true }))).toBe(true);
    expect(formBody(f("open", { body: false }))).toBe(false);
    expect(formFolded(f("row", { folded: true }))).toBe(true);
    expect(formFolded(f("header", { folded: false }))).toBe(false);
    expect(formCompact(f("stacked", { compact: true }))).toBe(true);
    expect(formCompact(f("icons", { compact: false }))).toBe(false);
  });

  const readers: Record<keyof FormTraits, (form: StackForm) => boolean> = { body: formBody, folded: formFolded, compact: formCompact, menu: formMenu, ownCross: formOwnCross, rail: formRail, panel: formPanel };
  const names = Object.keys(readers) as (keyof FormTraits)[];
  const traitsOf = (form: StackForm): string[] => names.filter((name) => readers[name](form));

  it("each known kind stands for its traits, and only them", () => {
    expect(Object.fromEntries(Object.keys(FORM_KIND_TRAITS).map((kind) => [kind, traitsOf(f(kind))]))).toEqual({
      open: ["body", "panel"],
      header: ["folded", "panel"],
      rail: ["rail", "panel"],
      row: ["ownCross"],
      stacked: ["ownCross"],
      wrap: ["ownCross"],
      icons: ["compact", "ownCross"],
      fold: ["folded", "ownCross"],
      menu: ["menu"],
    });
    for (const traits of Object.values(FORM_KIND_TRAITS)) expect(Object.keys(traits!).sort()).toEqual([...names].sort());
  });

  it("the table lists the known kinds and nothing an object has by nature", () => {
    for (const kind of ["toString", "constructor", "__proto__", "hasOwnProperty", "valueOf"]) {
      expect(FORM_KIND_TRAITS[kind], kind).toBeUndefined();
      expect(kind in FORM_KIND_TRAITS, kind).toBe(false);
    }
  });

  it("a kind of the host's own stands for nothing until its flags say so", () => {
    for (const kind of ["custom:card", "", "constructor", "toString", "__proto__"]) {
      expect(traitsOf(f(kind))).toEqual([]);
      for (const name of names) expect(traitsOf(f(kind, { [name]: true }))).toEqual([name]);
    }
    for (const kind of Object.keys(FORM_KIND_TRAITS)) for (const name of names) expect(readers[name](f(kind, { [name]: false }))).toBe(false);
  });

  it("a form wraps when it has a `wrap` spec, whatever its kind", () => {
    const wrap = { widths: [10, 10], row: 20 };
    expect([formWraps(f("wrap")), formWraps(f("wrap", { wrap })), formWraps(f("row", { wrap })), formWraps(f("custom:words", { wrap }))]).toEqual([false, true, true, true]);
  });

  it("a form with `body` sets the stack's cross size whatever its kind; one without doesn't", () => {
    const fit = (form: StackForm) => fitStack({ axis: "column", length: 400, cross: { min: 100, max: 400, rail: 30 }, items: [{ id: "a", used: 1, forms: [form] }] }).cross;
    expect(fit(f("open"))).toBe(260);
    expect(fit(f("row", { body: true }))).toBe(260);
    expect(fit(f("open", { body: false }))).toBe(30);
  });
});
