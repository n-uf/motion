/**
 * Words that wrap to a cross size: the rows they make, how wide the widest is and the narrowest cross size they fit. Pure
 * arithmetic over a `WrapSpec`; a form carries one as `StackForm.wrap`.
 */

/**
 * Words that wrap: their widths in order, the row height, the gap between words on a row (default 0) and the lead (the
 * grip's cell at the start of row one, default 0). The words wrap in their own box beside the lead, a hanging indent:
 * every row starts after it, so the grip never has a row of its own. Words flow onto a row while they fit; with two
 * words or more, every row but the last must hold at least two, or the form doesn't fit that cross size.
 */
export interface WrapSpec {
  readonly widths: readonly number[];
  readonly row: number;
  readonly gap?: number;
  readonly lead?: number;
}

/** A length with a non-number or a negative one read as 0. */
export const nonNeg = (x: number | undefined): number => (typeof x === "number" && Number.isFinite(x) ? Math.max(0, x) : 0);

/** Whether the words fit cross size `cross`: every word fits beside the lead, and no row but the last holds a single word. */
export function wrapFits(spec: WrapSpec, cross: number): boolean {
  const widest = Math.max(0, ...spec.widths.map(nonNeg));
  return cross + 1e-6 >= nonNeg(spec.lead) + widest && wrapLines(spec, cross).fits;
}

/** The widths a row can take: the lead and a run of neighboring words, narrowest first. */
function rowWidths(spec: WrapSpec): number[] {
  const gap = nonNeg(spec.gap);
  const lead = nonNeg(spec.lead);
  const widths = spec.widths.map(nonNeg);
  const out: number[] = [];
  for (let i = 0; i < widths.length; i++) {
    let run = 0;
    for (let j = i; j < widths.length; j++) {
      run += widths[j]! + (j > i ? gap : 0);
      out.push(lead + run);
    }
  }
  return out.sort((a, b) => a - b);
}

/**
 * A wrap form's rows at cross size `cross`: the word indexes per row, how wide the widest row is (the lead included),
 * and whether the form fits (with two words or more, no row but the last holds a single word). Greedy rows can leave a
 * single word on a row at one width and not at a narrower one, so when the rows at `cross` don't fit they are laid at
 * the widest narrower width that fits: a form that fits a cross size fits every wider one, and widening never turns
 * its words into icons.
 */
export function wrapLines(spec: WrapSpec, cross: number): { lines: number[][]; width: number; fits: boolean } {
  const g = greedyLines(spec, cross);
  if (g.fits) return g;
  const narrower = rowWidths(spec).filter((c) => c <= cross + 1e-6);
  for (let i = narrower.length - 1; i >= 0; i--) {
    const h = greedyLines(spec, narrower[i]!);
    if (h.fits) return h;
  }
  return g;
}

/** Rows laid greedily at cross size `cross`: each takes words while they fit, and always takes one. */
function greedyLines(spec: WrapSpec, cross: number): { lines: number[][]; width: number; fits: boolean } {
  const gap = nonNeg(spec.gap);
  const lead = nonNeg(spec.lead);
  const widths = spec.widths.map(nonNeg);
  if (widths.length === 0) return { lines: [], width: lead, fits: true };
  // A hanging indent: every row starts after the lead; a row takes words while they fit, and always takes one.
  const box = cross - lead;
  const lines: number[][] = [[]];
  let x = 0;
  let widest = 0;
  widths.forEach((w, i) => {
    const row = lines[lines.length - 1]!;
    if (row.length > 0 && x + gap + w > box + 1e-6) {
      widest = Math.max(widest, x);
      lines.push([i]);
      x = w;
    } else {
      x = row.length > 0 ? x + gap + w : w;
      row.push(i);
    }
  });
  widest = Math.max(widest, x);
  const fits = widths.length < 2 || lines.slice(0, -1).every((l) => l.length >= 2);
  return { lines, width: lead + widest, fits };
}

/** A wrap form's rows at cross size `cross`: how many, how wide the widest is, and whether it fits. */
export function wrapRows(spec: WrapSpec, cross: number): { rows: number; width: number; fits: boolean } {
  const w = wrapLines(spec, cross);
  return { rows: Math.max(1, w.lines.length), width: w.width, fits: w.fits };
}

/**
 * A wrap form's one-row width, and the narrowest cross size at which it fits: its rows hold no single word on a row but
 * the last (with one word, the lead and that word). Looked for among the widths a row can take (the lead and a run of
 * words), the narrowest that fits.
 */
export function wrapCross(spec: WrapSpec): { natural: number; min: number } {
  const gap = nonNeg(spec.gap);
  const lead = nonNeg(spec.lead);
  const widths = spec.widths.map(nonNeg);
  const natural = lead + widths.reduce((s, w) => s + w, 0) + Math.max(0, widths.length - 1) * gap;
  if (widths.length < 2) return { natural, min: natural };
  // The narrowest cross where some width no wider fits (`wrapLines` lays the rows there) and every word fits beside the lead.
  const first = rowWidths(spec).find((c) => greedyLines(spec, c).fits) ?? natural;
  const min = Math.max(lead + Math.max(...widths), first);
  return { natural, min };
}
