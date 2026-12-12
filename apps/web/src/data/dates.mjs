// The day each fixed page's text last changed in substance (UTC, YYYY-MM-DD): the sitemap's lastmod and the pages'
// dateModified. A build time isn't a change date, so these are set by hand when a page's text changes; never bump
// one without a change (n-uf-seo: dates are real). Plain JS so astro.config.mjs can read it too.
//
// RELEASE_DAY is the day the three libraries went out at 26.11.54 (UTC) and the pages below took their new text:
// the home, the docking and toolbar pages, the docs index, the motion docs (the README changed in substance), the
// placement docs and the new docking docs. /drag-intent/ took its new text the same day (its demo runs the library's
// intent, its rules were corrected). Not bumped, because only a link changed: /window-motion/.
const RELEASE_DAY = "2026-11-21";

// /docking-layout-libraries/ ("Golden Layout alternatives"): the day it goes live, its datePublished. It is also the
// page's first dateModified and sitemap lastmod. The hub named 11 Dec 2026 (UTC) as the land day; the page is not a
// draft, so it goes live when its train merges. /drag-intent/'s new FAQ item ships
// with it and takes the same day. The links to the page from the home, /docking-layouts/ and /docs/docking/ bump
// nothing: only a link changed there. This is the one place for it (its sources' "read on" date is a separate fact, in src/data/docking-compare.ts).
const DOCKING_COMPARE_LIVE_DAY = "2026-12-11";

// The day the docking docs gained their Host wiring section (docs/docking.md at commit 09cd7c44) and the two docking
// pages took its facts: Vue and Svelte, touch and iframes. /docs/docking/ renders the section; /docking-layouts/ gained
// a section on drawing the layout; /docking-layout-libraries/ gained wording, a passage on iframes and a FAQ item.
// Only text changed, so only dateModified moves (the docs pages read `updated` as dateModified alone); published stays.
const DOCKING_HOST_WIRING_DAY = "2026-12-12";

/** The day each fixed page that has one went live (datePublished); the others have no date here. */
export const published = {
  "/docking-layout-libraries/": DOCKING_COMPARE_LIVE_DAY,
};

export const updated = {
  "/": "2026-12-06", // the FAQ is cut from 11 questions to 5 (before: the docking column points to hypr-tiling for a React component, 2026-12-01)
  "/window-motion/": "2026-12-06", // the spring FAQ item asks what a critically damped spring is (same day: a FAQ item gained, what a spring is; before: 2026-11-12)
  "/drag-intent/": DOCKING_COMPARE_LIVE_DAY, // ships with the comparison page, so its text goes public that day; a FAQ item gained: how drag intent differs from the hitbox and collision detection of Pragmatic drag and drop and dnd kit (before: RELEASE_DAY, when the demo ran the library's intent and the rules for band, touch lift, auto-scroll and keys were corrected)
  "/docking-layouts/": DOCKING_HOST_WIRING_DAY, // a "Drawing it" section: a snippet in plain TypeScript, the Vue and Svelte shape, the iframe rule (before: "IDE-style" in the intro, a JavaScript answer, a "Dock, float or fold" section and a Vue, Svelte and Angular FAQ item, 2026-12-06). Not bumped for the aside linking the libraries comparison: only a link
  "/docking-layout-libraries/": DOCKING_HOST_WIRING_DAY, // Vue and Svelte, touch and iframe wording, an iframe FAQ item and a Host wiring source (before: a new page, its dateModified starting at its go-live day, 2026-12-11)
  "/toolbar-groups/": RELEASE_DAY, // built-with line, about and FAQ answers changed
  // the docs pages are rendered from the docs files: bump a date when that file's text changes in substance
  "/docs/": RELEASE_DAY, // index title, description and cells
  "/docs/motion/": RELEASE_DAY, // the README changed: entries, drag and landing models, the browser entry
  "/docs/placement/": RELEASE_DAY, // new title, description and the "moved to @n-uf/docking" box
  "/docs/docking/": DOCKING_HOST_WIRING_DAY, // the Host wiring section: plain TypeScript, Vue and Svelte, touch, iframes (before: RELEASE_DAY, a new page)
};
