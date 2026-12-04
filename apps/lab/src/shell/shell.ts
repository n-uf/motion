/**
 * The lab app's shell: a persistent sidebar (Overview, Motion, Document window, Checks), and for the page the route
 * names a header (eyebrow, title, one line, the packages it runs, Reset, previous and next), its markup and its
 * module. Routes live in the hash (`#/docwin`), so a deep link survives a reload. Page modules start when
 * they are imported and keep global state, so going to another page reloads.
 */
import motionPkg from "../../../../packages/motion/package.json?raw";
import placementPkg from "../../../../packages/placement/package.json?raw";
import dockingPkg from "../../../../packages/docking/package.json?raw";
import type { LabRun } from "../shared/hooks";
import { parseRoute, registeredReset, routeHash } from "./api";
import { GROUPS, type PageDef, type View } from "./page-defs";
import { setPageList } from "./page-list";
import { PAGES, pageById } from "./pages";

// The Checks page runs every page: it reads them here (it never imports ./pages, which loads it).
setPageList(PAGES);

const version = (raw: string): string => (JSON.parse(raw) as { version: string }).version;
export const VERSIONS = { motion: version(motionPkg), placement: version(placementPkg), docking: version(dockingPkg) };

/**
 * The public build (`vite build --mode public`, served at motion.n-uf.com/lab/): it names the versions of the source
 * it runs, and shows the Checks page only when the address has `?checks` (without it, the Checks route shows the
 * overview; every page's `runAll` hook stays).
 */
const PUBLIC = import.meta.env.MODE === "public";
const withChecks = !PUBLIC || new URLSearchParams(location.search).has("checks");
/** The pages in the sidebar and the previous/next order. */
const LISTED = PAGES.filter((p) => withChecks || p.group !== "checks");

const route = parseRoute();
const page: PageDef = PUBLIC && !withChecks && route.id === "checks" ? pageById("overview")! : (pageById(route.id) ?? pageById("overview")!);
const root = document.getElementById("lab") as HTMLDivElement;

// --- markup --------------------------------------------------------------------------------------------------------

const esc = (s: string): string => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const groupTitle = (g: PageDef["group"]): string => GROUPS.find((x) => x.id === g)!.title;
const index = LISTED.indexOf(page);
const prev = index < 0 ? null : (LISTED[index - 1] ?? null);
const next = index < 0 ? null : (LISTED[index + 1] ?? null);

/** A phone: the page list is a folded menu behind its button; wider, it is the sidebar (always open). */
const phone = matchMedia("(max-width: 700px)");

function sidebar(): string {
  const groups = GROUPS.filter((g) => LISTED.some((p) => p.group === g.id)).map((g) => {
    const items = LISTED.filter((p) => p.group === g.id)
      .map((p) => `<li><a href="${routeHash(p.id)}"${p === page ? ' aria-current="page"' : ""}><span>${esc(p.nav ?? p.title)}</span></a></li>`)
      .join("");
    return `<div class="lab-group"><p class="lab-group-k">${g.title}</p><ul>${items}</ul></div>`;
  }).join("");
  return `<aside class="lab-side" aria-label="Lab pages">
    <a class="lab-brand" href="https://motion.n-uf.com/" title="The site" aria-label="n-uf motion, the site">
      <svg class="brand-mark" viewBox="0 0 24 24" aria-hidden="true"><path class="brand-target" d="M3 5h19"/><path class="brand-curve" d="M3 20C6.1 10 9.8 5 19.6 5"/><circle class="brand-dot" cx="19.6" cy="5" r="2.5"/></svg>
      <span class="wordmark"><span class="brand-ns">n-uf</span> motion</span>
      <span class="lab-badge">lab</span>
    </a>
    <details class="lab-menu"${phone.matches ? "" : " open"}>
      <summary class="lab-menu-btn"><span>Pages</span><span class="lab-menu-cur">${esc(page.nav ?? page.title)}</span></summary>
      <nav class="lab-nav">${groups}</nav>
    </details>
    <p class="lab-side-foot"><a href="https://motion.n-uf.com" target="_blank" rel="noopener">motion.n-uf.com<span class="ext-arrow">↗</span></a></p>
  </aside>`;
}

function header(): string {
  const n = PAGES.filter((p) => p.group === page.group).indexOf(page) + 1;
  return `<header class="lab-head">
    <p class="eyebrow"><span>${groupTitle(page.group)}</span>${page.group === "overview" || page.group === "checks" ? "" : `<span class="n">${String(n).padStart(2, "0")}</span>`}</p>
    <h1>${esc(page.title)}</h1>
    <p class="lead">${esc(page.line)}</p>
    <div class="lab-meta">
      ${PUBLIC
        ? `<p class="built-with" title="The packages' source this lab was built from"><span class="bw-k">Runs the source of</span><code>@n-uf/motion ${VERSIONS.motion}</code> · <code>@n-uf/placement ${VERSIONS.placement}</code> · <code>@n-uf/docking ${VERSIONS.docking}</code></p>`
        : `<p class="built-with" title="The packages' sources in this repository, not a published release"><span class="bw-k">Runs the workspace source</span><code>@n-uf/motion ${VERSIONS.motion}</code><code>@n-uf/placement ${VERSIONS.placement}</code><code>@n-uf/docking ${VERSIONS.docking}</code></p>`}
      <div class="lab-actions">
        ${!page.load ? "" : '<button type="button" class="lab-btn" id="lab-reset">↺ Reset</button>'}
        ${prev ? `<a class="lab-btn" href="${routeHash(prev.id)}" title="${esc(prev.title)}">← Previous</a>` : ""}
        ${next ? `<a class="lab-btn" href="${routeHash(next.id)}" title="${esc(next.title)}">Next →</a>` : ""}
      </div>
    </div>
    ${page.about ? `<details class="lab-about"><summary>About this page</summary><p>${page.about}</p></details>` : ""}
  </header>`;
}

function pager(): string {
  return `<nav class="pager" aria-label="Previous and next page">
    ${prev ? `<a class="prev" href="${routeHash(prev.id)}"><span class="k">Previous</span><span class="t">${esc(prev.title)}</span></a>` : "<span></span>"}
    ${next ? `<a class="next" href="${routeHash(next.id)}"><span class="k">Next</span><span class="t">${esc(next.title)}</span></a>` : ""}
  </nav>`;
}

// --- runAll: a page runs its view of its module's scenarios ---------------------------------------------------------

const matches = (v: View, name: string): boolean => (typeof v === "string" ? name.includes(v) : v(name));
type Filter = string | ((name: string) => boolean);
/** The page's view and a caller's filter, as one filter (a plain string when it can be: some modules take only that). */
function compose(view: View, filter?: Filter): Filter {
  if (filter === undefined || filter === "") return view;
  return (name: string) => matches(view, name) && matches(filter, name);
}

function wrapRunAll(): void {
  const hooks = window.__motionLab;
  // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition -- `window.__motionLab` is a global a page may or may not define; the Window type declares it always present
  if (!hooks) {
    // A page with no scenarios still answers.
    // eslint-disable-next-line @typescript-eslint/require-await -- runAll returns a promise by type; a page with no scenarios has nothing to await
    window.__motionLab = { runAll: async () => [] as LabRun[], runs: [], lastRows: () => [] };
    return;
  }
  if (!page.view || route.all) return;
  const inner = hooks.runAll;
  const view = page.view;
  hooks.runAll = (filter?: Filter) => inner(compose(view, filter));
}

// --- boot ----------------------------------------------------------------------------------------------------------

/**
 * On the public build the lab is part of the site, so its links to motion.n-uf.com become the site's own paths, in the
 * same tab, without the external-link arrow (the sidebar's and the page markup's, such as the overview's).
 */
function localSiteLinks(scope: ParentNode): void {
  if (!PUBLIC) return;
  for (const a of scope.querySelectorAll<HTMLAnchorElement>('a[href^="https://motion.n-uf.com"]')) {
    const url = new URL(a.href);
    a.setAttribute("href", url.pathname + url.search + url.hash);
    a.removeAttribute("target");
    a.removeAttribute("rel");
    a.querySelector(".ext-arrow")?.remove();
  }
}

async function boot(): Promise<void> {
  document.title = page.id === "overview" ? "n-uf motion lab" : `${page.title} · n-uf motion lab`;
  document.body.dataset.page = page.id;
  if (route.embed) document.body.classList.add("lab-embed");
  // The page's own markup is fetched first and the whole frame drawn once, so the pager and the sidebar's foot never sit
  // in the wrong place for a moment and then jump down as the content arrives (a layout shift).
  const markup = page.markup ? await page.markup() : "";
  root.innerHTML = `${route.embed ? "" : sidebar()}<main class="lab-main${page.wide ? " wide" : ""}">${route.embed ? "" : header()}<div class="lab-page" id="lab-page">${markup}</div>${route.embed ? "" : pager()}</main>`;
  const body = document.getElementById("lab-page")!;
  localSiteLinks(root);
  // The list is rendered folded or open for the width it was drawn at; crossing 700 px later folds or opens it too, so a
  // widened window never leaves the sidebar's list shut with no button to open it.
  const menu = root.querySelector<HTMLDetailsElement>(".lab-menu");
  phone.addEventListener("change", (e) => { if (menu) menu.open = !e.matches; });
  if (page.load) await page.load();
  if (page.first) {
    const f = body.querySelector(page.first);
    if (f) body.prepend(f);
  }
  wrapRunAll();
  document.getElementById("lab-reset")?.addEventListener("click", () => {
    const own = registeredReset();
    if (own) return own();
    const b = page.reset ? body.querySelector<HTMLElement>(page.reset) : null;
    if (b) b.click();
    else location.reload();
  });
  (window as Window & { __labReady?: boolean }).__labReady = true;
}

// Another page (or other flags): a fresh start, since page modules keep global state.
window.addEventListener("hashchange", () => {
  const r = parseRoute();
  if (r.id !== route.id || r.embed !== route.embed || r.all !== route.all) location.reload();
});

void boot();
