import { solve, type DockState } from "@n-uf/docking";

// One flat container, the size of state.stage; every panel's element stays in it for good.
const root = document.querySelector<HTMLElement>("#window")!;
root.style.position = "relative";
const panels = new Map<string, HTMLElement>();
for (const el of root.querySelectorAll<HTMLElement>("[data-panel]")) {
  el.style.position = "absolute";
  panels.set(el.dataset.panel!, el);
}

// Call it with the new state after every change.
export function draw(state: DockState): void {
  const layout = solve(state);
  for (const [id, el] of panels) {
    const item = layout.items[id];
    // Closed, or folded to a rail or the » menu: hide it, never remove it.
    const hidden = !item || item.rail || item.tab || item.inMenu;
    el.style.display = hidden ? "none" : "";
    if (hidden) continue;
    const { x, y, width, height } = item.rect;
    // Stack floats with z-index, never by moving elements: the last in layout.floats is on top.
    const zIndex = item.floating ? `${layout.floats.indexOf(id) + 1}` : "";
    Object.assign(el.style, { left: `${x}px`, top: `${y}px`, width: `${width}px`, height: `${height}px`, zIndex });
  }
}
