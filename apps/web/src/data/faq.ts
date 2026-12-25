// Questions and answers, shown on a page and in its FAQPage structured data (answers word for word as shown).
// A page that shows questions has its list in FAQS below, keyed by its path. An answer is one paragraph (it may hold
// <code>), opening with the direct answer, 40 to 60 words (scripts/faq.test.mjs checks the count). Facts about the
// n-uf packages come only from their READMEs and docs; facts about other libraries only from the pages the answer or
// its page cites (the comparison page's Sources, in src/data/docking-compare.ts). Tiling is named only as the shipped entry, `./tiling`, never as a topic of its own.
import { faqPage } from "./schema";

export interface QA { id?: string; q: string; a: string }

/** An answer as plain text (tags removed), for the FAQPage structured data. */
const plain = (html: string) => html.replace(/<[^>]+>/g, "").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");

/** The page's FAQPage node: exactly the questions and answers the page shows (answers as plain text). */
export const faqJsonLd = (path: string) => faqPage((FAQS[path] ?? []).map(({ q, a }) => ({ q, a: plain(a) })));

export const FAQS: Record<string, QA[]> = {
  "/": [
    {
      q: "Can I use @n-uf/motion without React?",
      a: "Yes. None of the three libraries needs React or any framework. <code>@n-uf/motion</code> has no DOM, no framework and no globals in its core: the host hands in a clock. <code>@n-uf/placement</code> and <code>@n-uf/docking</code> are pure functions over plain data with no DOM and no framework, so you can call all three from plain TypeScript or from any framework's code.",
    },
    {
      q: "Why use a layout library when CSS already lays out the page?",
      a: "CSS lays out what is already on the page. It can't tell you in advance where every pane would go after a drop, which toolbar folds into a menu on a shorter edge, or which side a popup should open on. <code>@n-uf/placement</code> returns these as plain data, so you can preview a drop and animate between layouts.",
    },
    {
      q: "Why do all animations share one clock?",
      a: "<code>@n-uf/motion</code> runs every animation step once per screen refresh, in a fixed order, from one clock. Springs, drags and layout changes in the same frame are therefore computed for the same moment. In tests you replace the clock with a fake one and advance time yourself, so no test waits for real time.",
    },
    {
      q: "What license are the n-uf libraries under, and are they stable?",
      a: "<code>@n-uf/motion</code>, <code>@n-uf/placement</code> and <code>@n-uf/docking</code> are all under PolyForm Perimeter 1.0.1, and none is stable yet. Versions are dates (YY.M.R), not semantic versions, so any release may break things, including how springs settle and how gestures are timed. Pin an exact version and read the CHANGELOG before you upgrade.",
    },
    {
      q: "How do the three libraries work together?",
      a: "Motion moves things, placement works out where they fit, and docking works out where they dock. Motion imports neither of the others. The targets from <code>targets</code> in <code>@n-uf/docking/drag</code> are what the drag intent in <code>@n-uf/motion/drag</code> takes, its <code>lanes</code> feed the landing model, and a rect from placement or docking is what <code>@n-uf/motion/layout</code> glides to. Motion and placement also work alone.",
    },
  ],
  "/window-motion/": [
    {
      q: "What is a critically damped spring?",
      a: "A spring with just enough damping to reach its target without swinging past it when it starts at rest. <code>createSpring</code> in <code>@n-uf/motion</code> is critically damped by default (<code>dampingRatio</code> 1, stiffness 300). It has no fixed duration, keeps its speed when you give it a new target and stops exactly on its target.",
    },
    {
      q: "Why does the settle never overshoot its target?",
      a: "Because <code>createSettle</code> follows <code>distance · e^(−omega·t)</code>, a curve that only approaches its target. On every new target each component gets the velocity <code>omega · distance</code> toward it from wherever it is drawn, so there is no overshoot on position and no wobble on size, however often it is retargeted.",
    },
    {
      q: "What are the settle's tempo values?",
      a: "<code>SETTLE_TEMPO</code> has three: calm 20, default 25 and quick 37, as the <code>omega</code> in 1/s. They cover 90 % of the way in 115, 92 and 62 ms, then ease in to the target. Pass one as the <code>omega</code> option of <code>createSettle</code> or <code>settleValue</code>.",
    },
    {
      q: "How do I respect prefers-reduced-motion?",
      a: "Pass the <code>reducedMotion</code> option, and targets are reached at once, with no glide and no fade. <code>prefersReducedMotion()</code> from <code>@n-uf/motion/browser</code> returns a function that reads the <code>(prefers-reduced-motion: reduce)</code> media query, which is what the option takes. <code>settleValue</code>, <code>springValue</code> and <code>createLayoutMotion</code> all accept it.",
    },
    {
      q: "Does resizing a window stretch its content?",
      a: "Not when you use <code>reveal</code>. <code>reveal(drawn, target)</code> says how to draw a window gliding at <code>drawn</code> whose content is laid out at <code>target</code>: move the element, draw the frame at its animated size and clip the content. There is no scale and no layout per frame, so content is never stretched.",
    },
  ],
  "/drag-intent/": [
    {
      q: "How do I stop a drop indicator flickering between targets?",
      a: "Feed the pointer to <code>createDragIntent</code> from <code>@n-uf/motion/drag</code> and draw what it says. It shows an indicator only once the pointer has left the item's home, a target is under it, and the pointer aims, meaning it slows down or holds still. Crossing targets at speed shows nothing.",
    },
    {
      q: "What do hysteresis and the switch delay do in drag intent?",
      a: "Hysteresis keeps the current target while the pointer stays within a 10 px margin of its hit area, unless a more precise target is under the pointer. A switch delay applies to changing targets: an aiming pointer moves the indicator only once the new target has held 150 ms. The other panels make room after 160 ms on one target.",
    },
    {
      q: "Does drag intent fix the HTML5 dragenter and dragleave problem?",
      a: "No. Drag intent is not a fix for the browser's HTML5 dragenter and dragleave events. It decides from the pointer's path when a drop indicator shows, which target it shows, when the others make room and what a release lands on. It is pure: the host feeds it the pointer once a frame and plain-data targets.",
    },
    {
      q: "Where does a dragged item land when I release it?",
      a: "On the shown target whenever one shows: the drop is what was shown. With no indicator showing, a release lands on the target under the pointer, and otherwise on nothing. <code>release(point, time, targets)</code> returns that target, or null for home, and a release over home does nothing.",
    },
    {
      q: "How is drag intent different from Pragmatic drag and drop or dnd kit?",
      a: "Pragmatic drag and drop's hitbox and dnd kit's collision detection decide which target, or which edge of it, the pointer is over. Drag intent makes that pick too, then decides from the pointer's path whether and when an indicator shows: aiming, a hold band, a switch delay. n-uf is not affiliated with <a href=\"https://github.com/atlassian/pragmatic-drag-and-drop\" target=\"_blank\" rel=\"noopener\">Pragmatic drag and drop</a> or <a href=\"https://dndkit.com/concepts/droppable\" target=\"_blank\" rel=\"noopener\">dnd kit</a>.",
    },
  ],
  "/docking-layouts/": [
    {
      q: "How do I drag a panel from one dock to another?",
      a: "Take drop targets from <code>targets(state, id)</code> in <code>@n-uf/docking/drag</code> and feed them to <code>createDragIntent</code> from <code>@n-uf/motion/drag</code>, or take <code>lanes(state, id)</code> for <code>createLandingModel</code>. Each <code>DockDrop</code> carries what a release there makes: <code>target.after(point, grab)</code> returns the new dock state and its layout, so the preview is the result. Your app draws the rects.",
    },
    {
      q: "Which docking layouts can I build?",
      a: "Any you can describe as a <code>DockState</code> from <code>@n-uf/docking</code>: edges along the window's sides (columns, docks, toolbars), the panels in them, and floats. This page lays out four: side docks with a bottom dock, the same with a full-width dock, the same with floating panels, and a navigator. Panes that share an area come from <code>./tiling</code> in <code>@n-uf/placement</code>.",
    },
    {
      q: "What gives way when a docked window runs out of room?",
      a: "The least recently used section collapses to its header when a column runs short of height. Short of width (<code>contentMin</code>), columns narrow, then the least recently used collapses to its rail. A dock with <code>giveWay</code> shrinks, then collapses to a header bar. <code>solve</code> returns coded notes such as <code>column-folded</code>; your app supplies the wording.",
    },
    {
      q: "Can I use these docking layouts in React?",
      a: "Yes, with your own rendering. <code>@n-uf/docking</code> has no React components and draws nothing: you keep a <code>DockState</code> in your state, draw the rects <code>solve</code> returns, and feed pointer samples to a drag. For a ready-made React component with tabs and splits but no floating windows, n-uf has a separate library, linked in the note under the demo.",
    },
    {
      q: "Can I use these docking layouts in Vue, Svelte or Angular?",
      a: "Yes, the same way as in React. <code>@n-uf/docking</code> is pure functions over plain data, with no DOM and no framework, so any framework can call it: keep the <code>DockState</code> in your component's state, draw the rects <code>solve</code> returns in any framework, and pass a dragged panel's <code>targets</code> to your drag code.",
    },
  ],
  "/toolbar-groups/": [
    {
      q: "What happens to toolbar groups when the toolbar runs out of room?",
      a: "They step down their forms, a row of words, then icons, then the bar's » menu, lowest <code>priority</code> first, then the one used longest ago. <code>solve</code> from <code>@n-uf/docking</code> gives each group its form and lists the menu's groups in the bar's <code>menu</code>. A higher <code>priority</code> keeps a group's full form longest.",
    },
    {
      q: "How many toolbar areas and zones can a toolbar group go in?",
      a: "Five toolbar areas, title, top, bottom, left and right, each with three zones: start, center and end. A group can also float. Insertion points cover before all, between groups, after all and an empty zone. In <code>@n-uf/docking</code> each toolbar area is a bar edge, <code>solve</code> lays them out, and your app draws the result.",
    },
    {
      q: "How do I make toolbar groups draggable?",
      a: "Take drop targets from <code>targets(state, id)</code> in <code>@n-uf/docking/drag</code> and feed them to <code>createDragIntent</code> from <code>@n-uf/motion/drag</code>, or take <code>lanes(state, id)</code> for <code>createLandingModel</code>. Every gap in every bar that accepts the group is a target, plus the float target when groups may float and the group's home. Each carries the layout a release makes: <code>target.after(point, grab).layout.items[id].rect</code>.",
    },
    {
      q: "How do I save and restore a toolbar layout?",
      a: "Use <code>storeDockState</code> and <code>readDockState</code> from <code>@n-uf/docking/storage</code>. <code>storeDockState</code> returns versioned plain data that you stringify. Pass the parsed data to <code>readDockState</code> with your starting dock state: it never throws, an unknown version gives that state back with the reason in <code>error</code>, and what it can't use is listed in <code>dropped</code>. Groups added later go where the starting state has them.",
    },
    {
      q: "How do I step through drop targets with the keyboard?",
      a: "Use <code>stops(state, id)</code> from <code>@n-uf/docking/drag</code>. It returns the group's targets in reading order, the left side, the top bars, the bottom bars, the right side and floating last, for the arrow keys and a \"Move to\" menu. Each stop is a target, so its <code>after</code> is the move. Your app handles the keys and draws the focus.",
    },
  ],
  "/docking-layout-libraries/": [
    {
      q: "Which dockview package should I install for plain JavaScript?",
      a: "Install <code>dockview</code>. The dockview-core README calls dockview-core an internal package, not a supported install target, and says <code>dockview</code> re-exports it in full. The dockview size and setup lines on this page are for dockview-core's UMD build, which is what our lab measured; we did not build the <code>dockview</code> package.",
    },
    {
      q: "Can I swap Golden Layout for @n-uf/docking without a rewrite?",
      a: "No. Golden Layout ships tabs, splitters and drop indicators, while @n-uf/docking draws nothing, so you write the panels, the tab strip and the drag yourself. Its released docs mention no popout windows, and its README says it is young and not stable. In our lab it took 89 setup lines, against 17 to 31 for the others.",
    },
    {
      q: "Is dockview free to use?",
      a: "Yes for its MIT packages: dockview, dockview-core and the React, Vue and Angular ones. dockview-enterprise is a separate commercial edition with a 30-day trial, and the licensing page lists smart guides, layout undo and redo, multi-row and pinned tabs, and auto-hide edge groups among its features. Check that page before relying on a feature from a demo.",
    },
    {
      q: "Do iframes reload when a @n-uf/docking panel moves?",
      a: "No, if your code keeps each panel's element in one container, in a fixed DOM order, and changes only its CSS position, size and z-index. Moving the element with appendChild or insertBefore, or removing it, reloads its iframes. Hide a closed panel, or one folded to a rail, with CSS instead. We tested no iframes in our lab.",
    },
    {
      q: "How big is each docking library in a bundle?",
      a: "Golden Layout was the smallest in our lab, at 32,885 bytes of gzipped JavaScript and CSS as built. @n-uf/docking came to 47,914 (with our own drawing code included), dockview-core's UMD build to 114,644, and the three React libraries to 118,953 to 148,578, or 49,878 to 79,503 once a React hello is subtracted.",
    },
  ],
};
