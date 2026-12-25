/** The defaults a state may leave out: how deep an empty edge's strip is, how wide a gap's band, how large a float. */
import type { Size } from "@n-uf/placement";

/** A drop strip's depth inside the content while an edge is empty, px. */
export const DEFAULT_STRIP = 24;
/** A gap's hit over an open item's body (a panel): a band this many px around the gap's insertion line. */
export const DEFAULT_HIT_BAND = 24;
/** A float's size when neither the item nor the call gives one, px. */
export const DEFAULT_FLOAT_SIZE: Size = { width: 280, height: 360 };
