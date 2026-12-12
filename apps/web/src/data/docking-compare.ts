// The data of /docking-layout-libraries/ ("Golden Layout alternatives"): what the lab measured and what each library's
// own pages, npm and GitHub said on CHECKED. Every figure here is read, not estimated; the page lists the sources.
// Facts about @n-uf/docking come from its released docs (tag docking-v26.12.14), except the Host wiring facts (HOST_WIRING_CHECKED). "Not mentioned" means the pages
// read do not say it, not that the library lacks it. Maintenance is data with dates and thread numbers, never a verdict.

/** The day every source below was read (the US Pacific calendar day of the research, as in dates.mjs;
 *  in UTC it ran into 7 December, so the 26.12.14 release and the last push carry the 7th); not the page's go-live day (dates.mjs). */
export const CHECKED = "2026-12-06";

/** The day the Host wiring section of the docking docs was read (it landed after the 26.12.19 tag, so it is cited at
 *  its commit). It backs the Vue and Svelte, touch and iframe wording only; every figure still rests on CHECKED. */
export const HOST_WIRING_CHECKED = "2026-12-12";

export const fmt = (n: number) => n.toLocaleString("en-US");

/** One row of the size and setup table. `gzip` is JS + CSS as built, in bytes; `noReact` is that minus a React-only hello. */
export interface LabRow {
  name: string;
  pkg: string;
  version: string;
  license: string;
  framework: string;
  gzip: number;
  gzipNote?: string;
  noReact?: number;
  setup: string;
  drawn: string;
}

export const LAB: LabRow[] = [
  { name: "Golden Layout", pkg: "golden-layout", version: "2.6.0", license: "MIT", framework: "None", gzip: 32885, setup: "31 / 35", drawn: "Nothing" },
  { name: "dockview", pkg: "dockview-core", version: "8.11.1", license: "MIT", framework: "None (the core)", gzip: 114644,
    gzipNote: "the UMD build, which injects its CSS from the JavaScript; the ESM entry without CSS is 93,224", setup: "17 / 19", drawn: "Nothing" },
  { name: "FlexLayout", pkg: "flexlayout-react", version: "0.11.2", license: "MIT", framework: "React", gzip: 124144, noReact: 55069, setup: "28 / 32", drawn: "Nothing" },
  { name: "rc-dock", pkg: "rc-dock", version: "5.0.0", license: "Apache-2.0", framework: "React", gzip: 148578, noReact: 79503, setup: "20 / 24", drawn: "Nothing" },
  { name: "react-mosaic", pkg: "react-mosaic-component", version: "7.2.1", license: "Apache-2.0", framework: "React", gzip: 118953, noReact: 49878, setup: "25 / 29",
    drawn: "Nothing (its default toolbar icons are empty boxes without Blueprint's icon CSS)" },
  { name: "@n-uf/docking", pkg: "@n-uf/docking", version: "26.12.14", license: "PolyForm Perimeter 1.0.1 (source-available)", framework: "None", gzip: 47914,
    gzipNote: "includes our own drawing and drag code", setup: "89 / 92",
    drawn: "Everything: panel chrome, the tab strip, the main area, the drop preview and the pointer drag (we did not wire splitters)" },
];

/** What each library's own docs say, and what the lab saw when Files was dropped near the right edge (x 1270 of 1280, then 1279). */
export interface DocsRow { name: string; floating: string; popout: string; tabs: string; touch: string; observed: string }

export const DOCS_AND_DRAG: DocsRow[] = [
  { name: "Golden Layout", floating: "Not mentioned", popout: "Yes, “more limited than in the original v1”", tabs: "Yes: stacks with tabs in a header", touch: "Listed in its features",
    observed: "Docked at the right edge, full height, 637 px wide. A synthetic touch drag gave the same." },
  { name: "dockview", floating: "Yes", popout: "Yes (it needs an empty same-origin HTML page, /popout.html by default)", tabs: "Yes", touch: "“Touch & mobile support” in its README",
    observed: "At x 1270, docked beside the Doc A/B group (640 px wide); at x 1279, a full-height right column (640 px). A synthetic touch drag gave the x 1270 result." },
  { name: "FlexLayout", floating: "Yes (floating panels)", popout: "Yes (new browser windows)", tabs: "Yes", touch: "“Mobile support (iPad, Android)” in its README",
    observed: "At x 1270, docked beside the Doc A/B tabset; at x 1279, at the right edge, full height, 374 px wide. A synthetic touch drag did not dock: Files stayed where it was." },
  { name: "rc-dock", floating: "Yes (a float box)", popout: "Yes (“Popup panel as new browser window” in its README; the page we read has no API detail)", tabs: "Yes", touch: "Not mentioned",
    observed: "At x 1270, where no drop indicator was under the pointer, Files became a floating panel. Dropped on the outer compass arrow, it docked full height at the right (381 px). A synthetic touch drag on the arrow gave the same." },
  { name: "react-mosaic", floating: "Not mentioned", popout: "Not mentioned", tabs: "Yes (a tab container is a node type)", touch: "Built in (a touch backend)",
    observed: "Docked at the right edge, full height, 631 px wide. A synthetic touch drag gave the same." },
  { name: "@n-uf/docking", floating: "Yes, inside the window (the host draws them)", popout: "Not mentioned", tabs: "No tab groups for content; “tabs” are rail tabs", touch: "Not in the docking package, which takes points only; the touch rules are in @n-uf/motion, and the host wires the pointer events",
    observed: "We declared an empty right column up front as the place Files could dock. The drop preview we drew showed there; released, Files docked at the right, full height, 254 px wide. A synthetic touch drag gave the same." },
];

/** What went wrong, per library, as the lab saw it. */
export const SNAGS: { name: string; text: string }[] = [
  { name: "Golden Layout", text: "A plain script tag at the end of the body failed with an error that init() must be called; adding defer fixed it. Setting isClosable to false on the Files item stopped its tab from being dragged." },
  { name: "dockview", text: "The ESM entry of dockview-core ships no CSS, so our first build rendered unstyled; the UMD build injects the CSS from the JavaScript, and that is the build we measured." },
  { name: "FlexLayout", text: "None in the library (our first type check failed only because we had not installed @types/react)." },
  { name: "rc-dock", text: "With React 19's types and skipLibCheck off, TypeScript reports an error (TS2694) inside rc-dock's own declaration file, because React.ReactChild no longer exists; our files had none." },
  { name: "react-mosaic", text: "Its default toolbar buttons rendered as empty boxes, because we did not add Blueprint's icon CSS (Blueprint is optional per its docs)." },
  { name: "@n-uf/docking", text: "None: the type check passed and the first build rendered as intended. Of its 89 setup lines, 23 describe the state and 66 are the drawing and the drag." },
];

/** One row of the maintenance table. Data only, read on CHECKED. */
export interface MaintRow {
  name: string;
  latest: string;
  in2026: string;
  issues: string;
  prs: string;
  push: string;
  stars: string;
  weekly: string;
}

export const MAINTENANCE: MaintRow[] = [
  { name: "Golden Layout", latest: "2.6.0, 2022-09-26", in2026: "0 (32 in all)", issues: "96", prs: "9", push: "2026-09-12 (dev branch; master 2026-01-25)", stars: "6,727", weekly: "45,918" },
  { name: "dockview", latest: "8.11.1, 2026-12-03", in2026: "68 (25 of them experimental tags)", issues: "72", prs: "27", push: "2026-12-05", stars: "3,578", weekly: "1,088,152 (dockview); 1,142,926 (dockview-core)" },
  { name: "FlexLayout", latest: "0.11.2, 2026-11-16", in2026: "17", issues: "5", prs: "4", push: "2026-11-18", stars: "1,392", weekly: "183,519" },
  { name: "rc-dock", latest: "5.0.0, 2026-12-03", in2026: "9 (5 pre-release tags)", issues: "28", prs: "2", push: "2026-12-03", stars: "816", weekly: "32,764" },
  { name: "react-mosaic", latest: "7.2.1, 2026-09-28", in2026: "6 (1 beta tag)", issues: "0", prs: "1", push: "2026-09-28", stars: "4,804", weekly: "153,567" },
  { name: "@n-uf/docking", latest: "26.12.14, 2026-12-07 (01:24 UTC)", in2026: "27 (1 stage tag; the first is 2026-11-21)", issues: "not read", prs: "not read", push: "2026-12-07 (05:38 UTC; the n-uf/motion repository, which also holds @n-uf/motion and @n-uf/placement)", stars: "1", weekly: "2,553" },
];

/** A discussion thread about the project's status, by number. Described in neutral terms; its title is not quoted. */
export interface Thread { repo: string; n: number; url: string; facts: string; text: string }

const GL = "https://github.com/golden-layout/golden-layout/issues";
export const THREADS: Thread[] = [
  { repo: "Golden Layout", n: 422, url: `${GL}/422`, facts: "opened 2018-04-11, closed 2021-06-30, 86 comments",
    text: "In April 2018 the original author wrote that he had little time for the project and welcomed anyone who would maintain it. In January 2021 a member wrote that another developer, pbklink, had stepped up and that the code was moving to TypeScript; that port shipped as version 2." },
  { repo: "Golden Layout", n: 832, url: `${GL}/832`, facts: "opened 2023-02-04, open, 11 comments",
    text: "Per Bothner described his fork. On 2023-02-13 a member wrote that neither he nor pbklink had time, and offered to transfer the repository and the npm package to him if pbklink agreed. On 2023-02-26 he wrote that he was now an owner and proposed a branch for his changes." },
  { repo: "Golden Layout", n: 834, url: `${GL}/834`, facts: "opened 2023-02-20, open, 16 comments",
    text: "A proposal to merge Golden Layout with or into other docking projects (the opening post names phosphorjs, FlexLayout and dockview). Per Bothner replied that Golden Layout will not depend on React and that a React wrapper written by someone else was welcome; his last reply is dated 2023-03-21." },
  { repo: "Golden Layout", n: 888, url: `${GL}/888`, facts: "opened 2024-11-13, open, 10 comments",
    text: "The opener asked about the project's status, noting no formal release in two years. On 2024-11-28 Per Bothner replied that he works only on the dev branch, at low priority, and reviews patches for dev only; on 2024-12-15, that he will not publish an npm release from dev, which is not at the stability a release implies. A commenter suggested dockview on 2025-01-21. His latest reply is dated 2026-01-14: dockview appears to have recent commits and releases, dock-spawn-ts is another active project, he has tried neither, and he does not know whether either supports dragging between separate top-level windows, which he sees as a major feature of dev." },
  { repo: "FlexLayout", n: 58, url: "https://github.com/caplin/FlexLayout/issues/58", facts: "opened 2019-03-08, closed 2026-10-09 by a stale bot, 3 comments",
    text: "On the day it was opened, a collaborator replied that the project was still maintained, that no new features were being developed then, and that bugs and feature requests were addressed periodically. The other two comments are the stale bot's, dated 2026-09-01 and 2026-10-09." },
  { repo: "rc-dock", n: 44, url: "https://github.com/ticlo/rc-dock/issues/44", facts: "opened 2020-05-18, closed 2020-07-05, 2 comments",
    text: "On 2020-06-30 a member replied that there was no plan of making any breaking changes." },
];

/** Where the answers come from. Grouped by project; each is a page read on CHECKED, unless it has its own `checked`. */
interface Source { title: string; url: string; /** the day it was read, when not CHECKED */ checked?: string }
export interface SourceGroup { name: string; items: Source[] }

export const SOURCES: SourceGroup[] = [
  { name: "@n-uf/docking", items: [
    { title: "@n-uf/docking README at its 26.12.14 release", url: "https://github.com/n-uf/motion/blob/docking-v26.12.14/packages/docking/README.md" },
    { title: "Docking design page (docs/docking.md) at its 26.12.14 release", url: "https://github.com/n-uf/motion/blob/docking-v26.12.14/docs/docking.md" },
    { title: "Motion docs at 26.12.14 (touch lift and hold rules)", url: "https://github.com/n-uf/motion/blob/v26.12.14/docs/motion.md" },
    { title: "Docking docs: Host wiring (plain TypeScript, Vue and Svelte, touch, iframes), at commit 09cd7c44", url: "https://github.com/n-uf/motion/blob/09cd7c4419af72a397a4c707c898382b6cfeafff/docs/docking.md#host-wiring", checked: HOST_WIRING_CHECKED },
    { title: "@n-uf/docking on npm", url: "https://www.npmjs.com/package/@n-uf/docking" },
    { title: "npm weekly downloads of @n-uf/docking", url: "https://api.npmjs.org/downloads/point/last-week/@n-uf/docking" },
    { title: "n-uf/motion on GitHub", url: "https://github.com/n-uf/motion" },
  ] },
  { name: "Golden Layout", items: [
    { title: "Golden Layout site (features, installation)", url: "https://golden-layout.github.io/golden-layout" },
    { title: "Golden Layout: frameworks", url: "https://golden-layout.github.io/golden-layout/frameworks/" },
    { title: "Golden Layout: popouts", url: "https://golden-layout.github.io/golden-layout/popouts/" },
    { title: "Golden Layout: structure", url: "https://golden-layout.github.io/golden-layout/structure/" },
    { title: "Golden Layout: moving to version 2 (dropped features)", url: "https://golden-layout.github.io/golden-layout/version-2/" },
    { title: "golden-layout/golden-layout on GitHub (README, API)", url: "https://github.com/golden-layout/golden-layout" },
    { title: "Golden Layout commits on master", url: "https://github.com/golden-layout/golden-layout/commits/master" },
    { title: "Golden Layout commits on dev", url: "https://github.com/golden-layout/golden-layout/commits/dev" },
    { title: "Golden Layout releases", url: "https://github.com/golden-layout/golden-layout/releases" },
    { title: "golden-layout on npm", url: "https://www.npmjs.com/package/golden-layout" },
    { title: "npm weekly downloads of golden-layout", url: "https://api.npmjs.org/downloads/point/last-week/golden-layout" },
    { title: "Golden Layout issue 422", url: `${GL}/422` },
    { title: "Golden Layout issue 832", url: `${GL}/832` },
    { title: "Golden Layout issue 834", url: `${GL}/834` },
    { title: "Golden Layout issue 888", url: `${GL}/888` },
  ] },
  { name: "dockview", items: [
    { title: "dockview site", url: "https://dockview.dev" },
    { title: "dockview: introduction", url: "https://dockview.dev/docs/overview/introduction" },
    { title: "dockview: licensing", url: "https://dockview.dev/docs/overview/licence" },
    { title: "dockview: floating groups", url: "https://dockview.dev/docs/core/groups/floatingGroups" },
    { title: "dockview: popout groups (the /popout.html page)", url: "https://dockview.dev/docs/core/groups/popoutGroups" },
    { title: "dockview: llms.txt", url: "https://dockview.dev/llms.txt" },
    { title: "dockview/dockview on GitHub (README, license file, API)", url: "https://github.com/dockview/dockview" },
    { title: "dockview on npm", url: "https://www.npmjs.com/package/dockview" },
    { title: "dockview-core on npm (its README on the install target)", url: "https://www.npmjs.com/package/dockview-core" },
    { title: "npm weekly downloads of dockview", url: "https://api.npmjs.org/downloads/point/last-week/dockview" },
    { title: "npm weekly downloads of dockview-core", url: "https://api.npmjs.org/downloads/point/last-week/dockview-core" },
  ] },
  { name: "FlexLayout", items: [
    { title: "caplin/FlexLayout on GitHub (README, API)", url: "https://github.com/caplin/FlexLayout" },
    { title: "FlexLayout issue 58", url: "https://github.com/caplin/FlexLayout/issues/58" },
    { title: "flexlayout-react on npm", url: "https://www.npmjs.com/package/flexlayout-react" },
    { title: "npm weekly downloads of flexlayout-react", url: "https://api.npmjs.org/downloads/point/last-week/flexlayout-react" },
  ] },
  { name: "rc-dock", items: [
    { title: "rc-dock site", url: "https://ticlo.github.io/rc-dock" },
    { title: "ticlo/rc-dock on GitHub (README, API)", url: "https://github.com/ticlo/rc-dock" },
    { title: "rc-dock issue 44", url: "https://github.com/ticlo/rc-dock/issues/44" },
    { title: "rc-dock on npm", url: "https://www.npmjs.com/package/rc-dock" },
    { title: "npm weekly downloads of rc-dock", url: "https://api.npmjs.org/downloads/point/last-week/rc-dock" },
  ] },
  { name: "react-mosaic", items: [
    { title: "react-mosaic site", url: "https://nomcopter.github.io/react-mosaic/" },
    { title: "react-mosaic: llms-full.txt (searched for floating and popout)", url: "https://nomcopter.github.io/react-mosaic/llms-full.txt" },
    { title: "nomcopter/react-mosaic on GitHub (README, license, API)", url: "https://github.com/nomcopter/react-mosaic" },
    { title: "react-mosaic-component on npm", url: "https://www.npmjs.com/package/react-mosaic-component" },
    { title: "npm weekly downloads of react-mosaic-component", url: "https://api.npmjs.org/downloads/point/last-week/react-mosaic-component" },
  ] },
];
