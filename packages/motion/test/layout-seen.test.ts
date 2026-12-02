import { describe, expect, it } from "vitest";
import { createFakeClock, createFrameLoop, type Phase } from "../src/clock";
import { createLayoutMotion, type DrawEntry, type Drawable, type LayoutItem, type LayoutMotionOptions } from "../src/layout";
import type { Rect } from "../src/shapes";

/**
 * Layout motion settles from where an item is drawn once a frame has shown it there. A rect placed by a jump (`add`,
 * `jumpTo`) that no frame has shown yet is not a place a glide can start from: a target given then is a jump too.
 *
 * Seen: a frame of the loop has ended since the rect reached the screen (unbatched: drawn at once; batched: written by
 * a batch). `jumpTo` and `add` say "be here", and motion checks them; `hold` and `glideFrom` say "it is on screen
 * here", and motion believes them, so a drop and a FLIP still glide.
 */

const rect = (x: number, y: number, width: number, height: number): Rect => ({ x, y, width, height });
const same = (a: Rect, b: Rect): boolean =>
  Math.abs(a.x - b.x) < 0.01 && Math.abs(a.y - b.y) < 0.01 && Math.abs(a.width - b.width) < 0.01 && Math.abs(a.height - b.height) < 0.01;

/** A seeded generator (mulberry32), so every run walks the same paths. */
function seeded(seed: number): () => number {
  let s = seed >>> 0;
  return (): number => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const pick = (next: () => number, n: number): number => Math.floor(next() * n);
const randomRect = (next: () => number): Rect => rect(pick(next, 40) * 10, pick(next, 30) * 10, 60 + pick(next, 8) * 20, 40 + pick(next, 6) * 20);
function twoRects(next: () => number): [Rect, Rect] {
  const a = randomRect(next);
  let b = randomRect(next);
  while (same(a, b)) b = randomRect(next);
  return [a, b];
}

/** A layout motion on a fake clock; batched when asked, recording each batch with the count of frames ended when it was written. */
function world(options: { batched?: boolean; reduced?: boolean } = {}) {
  const clock = createFakeClock();
  const loop = createFrameLoop({ clock });
  const active: boolean[] = [];
  const written: { frame: number; ids: string[] }[] = [];
  const extra: Partial<LayoutMotionOptions> = options.batched
    ? { onDraw: (batch: readonly DrawEntry[]) => void written.push({ frame: loop.framesEnded, ids: batch.map((e) => e.id) }) }
    : {};
  const motion = createLayoutMotion({ loop, reducedMotion: options.reduced === true, onActiveChange: (on) => void active.push(on), ...extra });
  const draws: { id: string; drawn: Rect }[] = [];
  const drawable = (id: string): Drawable => ({ layOut: () => {}, draw: (frame) => void draws.push({ id, drawn: { ...frame.drawn } }) });
  return { clock, loop, motion, active, written, draws, drawable };
}

type Target = "moveTo" | "retarget" | "retarget-resize";
/** The rect a target of this kind aims at: `retarget` keeps the box's size. */
const aimOf = (item: LayoutItem, kind: Target, to: Rect): Rect => (kind === "retarget" ? rect(to.x, to.y, item.box.width, item.box.height) : to);
function give(item: LayoutItem, kind: Target, to: Rect): Rect {
  const at = aimOf(item, kind, to);
  if (kind === "moveTo") item.moveTo(at);
  else item.retarget!(at);
  return at;
}

describe("a target given before a jumped rect is seen is a jump", () => {
  it("P1: add or jumpTo, then a target before any frame: placed on the target at once, at rest", () => {
    const next = seeded(7501);
    for (let run = 0; run < 60; run++) {
      for (const batched of [false, true]) {
        for (const jump of ["add", "jumpTo"] as const) {
          for (const kind of ["moveTo", "retarget", "retarget-resize"] as const) {
            const w = world({ batched });
            const [a, b] = twoRects(next);
            const item = w.motion.add("a", w.drawable("a"), jump === "add" ? a : rect(0, 0, a.width, a.height));
            if (jump === "jumpTo") {
              w.clock.runUntilIdle();
              item.jumpTo(a);
            }
            const to = give(item, kind, b);
            expect(item.drawn, `P1 a target before the jump was seen is placed at once (${jump}, ${kind}, batched ${batched})`).toEqual(to);
            expect(item.settled, "P1 at rest").toBe(true);
            if (kind === "moveTo") expect(item.box, "P1 laid out at the target").toEqual(to);
            const from = w.draws.length;
            w.clock.runUntilIdle();
            for (const d of w.draws.slice(from)) expect(d.drawn, "P1 every later draw is the target").toEqual(to);
          }
        }
      }
    }
  });
});

describe("once seen, it settles from the drawn rect", () => {
  it("P2: a jump with nothing else moving gets a frame; after it, a target glides from the jump", () => {
    const next = seeded(7502);
    for (let run = 0; run < 40; run++) {
      for (const batched of [false, true]) {
        const w = world({ batched });
        const [a, b] = twoRects(next);
        const item = w.motion.add("a", w.drawable("a"), a);
        w.clock.runUntilIdle();
        item.jumpTo(a.x === 0 ? rect(10, 10, a.width, a.height) : rect(0, 0, a.width, a.height));
        const jumpedTo = { ...item.drawn };
        expect(w.clock.pendingFrames, "P2 a jump asks for a frame to see it").toBeGreaterThan(0);
        w.clock.frame();
        item.moveTo(b);
        expect(item.drawn, "P2 once seen, the target starts from the drawn rect").toEqual(jumpedTo);
        expect(item.settled, "P2 once seen, the target glides").toBe(false);
        w.clock.frame();
        expect(same(item.drawn, b) || same(item.drawn, jumpedTo), "P2 the next frame is on the way").toBe(false);
      }
    }
  });
});

describe("seen means a frame ended after the rect reached the screen", () => {
  const phases: Phase[] = ["input", "update", "layout", "write"];

  it("P3a: a jump between frames is not seen inside the next frame, whatever the phase; it is after that frame", () => {
    for (const phase of phases) {
      const w = world();
      const item = w.motion.add("a", w.drawable("a"), rect(0, 0, 100, 50));
      w.clock.runUntilIdle();
      item.jumpTo(rect(50, 0, 100, 50));
      w.loop.schedule(phase, () => item.moveTo(rect(300, 0, 100, 50)));
      w.clock.frame();
      expect(item.drawn.x, `P3 a target inside the first frame after the jump is a jump (${phase})`).toBe(300);
      expect(item.settled, `P3 at rest (${phase})`).toBe(true);
      w.clock.frame();
      item.moveTo(rect(0, 0, 100, 50));
      expect(item.settled, `P3 after that frame it glides (${phase})`).toBe(false);
    }
  });

  it("P3b: a jump inside a frame and a target later in the same frame: a jump, however the tasks were registered", () => {
    for (const [jumpPhase, targetPhase] of [
      ["update", "write"],
      ["layout", "write"],
      ["write", "write"],
      ["input", "layout"],
    ] as [Phase, Phase][]) {
      const w = world();
      const item = w.motion.add("a", w.drawable("a"), rect(0, 0, 100, 50));
      w.clock.runUntilIdle();
      w.motion.wake();
      w.loop.schedule(jumpPhase, () => {
        item.jumpTo(rect(50, 0, 100, 50));
        w.loop.schedule(targetPhase, () => item.moveTo(rect(300, 0, 100, 50)));
      });
      w.clock.frame();
      expect(item.drawn.x, `P3 a target later in the frame the jump was made in is a jump (${jumpPhase} then ${targetPhase})`).toBe(300);
    }
  });

  it("P3c: batched, a jump after the frame's batch was written is not seen until a later batch writes it", () => {
    const w = world({ batched: true });
    const item = w.motion.add("a", w.drawable("a"), rect(0, 0, 100, 50));
    w.clock.runUntilIdle();
    let once = false;
    w.motion.onFrame(() => {
      if (!once) {
        once = true;
        item.jumpTo(rect(50, 0, 100, 50));
      }
    });
    w.motion.wake();
    w.clock.frame();
    // The next frame: its update phase runs before the batch that writes the jump.
    w.loop.schedule("update", () => item.moveTo(rect(300, 0, 100, 50)));
    w.clock.frame();
    expect(item.drawn.x, "P3 batched: a jump not yet written is not seen").toBe(300);
    expect(item.settled, "P3 batched: at rest").toBe(true);
  });

  it("P3d: batched, flush hands the jump to the host but no frame has ended: a target right after it still jumps", () => {
    const w = world({ batched: true });
    const item = w.motion.add("a", w.drawable("a"), rect(0, 0, 100, 50));
    w.clock.runUntilIdle();
    item.jumpTo(rect(50, 0, 100, 50));
    w.motion.flush();
    item.moveTo(rect(300, 0, 100, 50));
    expect(item.drawn.x, "P3 flush is not a frame").toBe(300);
  });
});

describe("the caller's word is believed (guards)", () => {
  it("P4a: hold, then a target before any frame, glides from the held rect", () => {
    const w = world();
    const item = w.motion.add("a", w.drawable("a"), rect(0, 0, 100, 50));
    item.hold(rect(120, 40, 100, 50));
    item.moveTo(rect(300, 0, 100, 50));
    expect(item.drawn, "P4 a held rect counts as seen").toEqual(rect(120, 40, 100, 50));
    expect(item.settled, "P4 a held rect counts as seen: it glides").toBe(false);
  });

  it("P4b: glideFrom, then a new target before any frame, goes on from the drawn rect", () => {
    const w = world();
    const item = w.motion.add("a", w.drawable("a"), rect(0, 0, 100, 50));
    item.glideFrom(rect(200, 0, 100, 50), rect(0, 0, 100, 50));
    item.moveTo(rect(0, 300, 100, 50));
    expect(item.drawn, "P4 glideFrom's from counts as seen").toEqual(rect(200, 0, 100, 50));
    expect(item.settled, "P4 glideFrom's from counts as seen: it glides").toBe(false);
  });

  it("P4c: a jump, then hold at the same rect, then a target, with no frame between: a glide from that rect", () => {
    const next = seeded(7504);
    for (let run = 0; run < 40; run++) {
      for (const batched of [false, true]) {
        const w = world({ batched });
        const [a, b] = twoRects(next);
        const item = w.motion.add("a", w.drawable("a"), rect(0, 0, a.width, a.height));
        w.clock.runUntilIdle();
        item.jumpTo(a);
        item.hold(a);
        item.moveTo(b);
        expect(item.drawn, "P4 a jump then a hold at the same rect: the caller says it is on screen").toEqual(a);
        expect(item.settled, "P4 a jump then a hold at the same rect: it glides").toBe(false);
      }
    }
  });
});

describe("P5: a random walk against the rule", () => {
  it("at every target: placed at once exactly when the item's drawn rect was set by a jump no ended frame has seen", () => {
    for (let walk = 0; walk < 200; walk++) {
      const next = seeded(75050 + walk);
      const batched = walk % 2 === 1;
      const w = world({ batched });
      // Per item: the count of ended frames when its jumped rect reached the screen, null until a batch writes it,
      // "seen" once a frame has ended since (or the caller said so).
      const model = new Map<string, number | null | "seen">();
      const ended = (): number => w.loop.framesEnded;
      const reached = (id: string): void => void model.set(id, batched ? null : ended());
      let noted = 0;
      const noteBatches = (): void => {
        for (; noted < w.written.length; noted++) {
          const b = w.written[noted]!;
          for (const id of b.ids) if (model.get(id) === null) model.set(id, b.frame);
        }
      };
      const unseen = (id: string): boolean => {
        noteBatches();
        const at = model.get(id);
        if (at === undefined || at === "seen") return false;
        if (at === null || at === ended()) return true;
        model.set(id, "seen");
        return false;
      };
      const ids = ["a", "b", "c"];
      const step = (): void => {
        // Batches written since the last step first, so a later jump's mark isn't taken as written by an older batch.
        noteBatches();
        const id = ids[pick(next, ids.length)]!;
        const item = w.motion.get(id);
        const op = pick(next, 9);
        if (!item) {
          w.motion.add(id, w.drawable(id), randomRect(next));
          reached(id);
          return;
        }
        if (op <= 2) {
          const kind = (["moveTo", "retarget", "retarget-resize"] as const)[op]!;
          const to = aimOf(item, kind, randomRect(next));
          // The same target again does nothing (and says nothing about the rule).
          if (same(item.target, to) || same(item.drawn, to)) return;
          const expectJump = unseen(id);
          const before = { ...item.drawn };
          give(item, kind, to);
          if (expectJump) {
            expect(item.drawn, `P5 walk ${walk}: an unseen item is placed at once`).toEqual(to);
            reached(id);
          } else {
            expect(item.drawn, `P5 walk ${walk}: a seen item starts from the drawn rect`).toEqual(before);
          }
        } else if (op === 3) {
          item.jumpTo(randomRect(next));
          reached(id);
        } else if (op === 4) {
          item.hold(randomRect(next));
          model.set(id, "seen");
        } else if (op === 5) {
          item.glideFrom(randomRect(next), randomRect(next));
          model.set(id, "seen");
        } else if (op === 6) {
          w.motion.remove(id);
          model.delete(id);
        } else {
          w.clock.frame();
        }
      };
      for (let i = 0; i < 40; i++) step();
    }
  });
});

describe("the frame that sees a jump is a task, not a movement", () => {
  it("P6: fifty jumps between frames ask for one frame, and no movement is reported", () => {
    const w = world();
    for (let i = 0; i < 50; i++) w.motion.add(`i${i}`, w.drawable(`i${i}`), rect(i * 10, 0, 100, 50));
    expect(w.active, "P6 a jump is not a movement").toEqual([]);
    expect(w.loop.stats().queued, "P6 one frame for a burst of jumps").toBe(1);
    w.clock.frame();
    expect(w.loop.active, "P6 the frame ran and the loop is idle").toBe(false);
  });

  it("P7: dispose, or removing, holding or gliding from the last jumped item, leaves the loop with no work from it", () => {
    const w = world();
    w.motion.add("a", w.drawable("a"), rect(0, 0, 100, 50));
    w.motion.dispose();
    expect(w.loop.stats().queued, "P7 dispose cancels the frame").toBe(0);
    expect(w.loop.active, "P7 dispose leaves no frame requested").toBe(false);
    const v = world();
    v.motion.add("a", v.drawable("a"), rect(0, 0, 100, 50));
    v.motion.remove("a");
    expect(v.loop.stats().queued, "P7 removing the last jumped item cancels the frame").toBe(0);
    const h = world();
    const held = h.motion.add("a", h.drawable("a"), rect(0, 0, 100, 50));
    held.hold(rect(0, 0, 100, 50));
    expect(h.loop.stats().queued, "P7 holding the last jumped item cancels the frame").toBe(0);
    const g = world();
    const glides = g.motion.add("a", g.drawable("a"), rect(0, 0, 100, 50));
    glides.glideFrom(rect(200, 0, 100, 50), rect(0, 0, 100, 50));
    expect(g.loop.stats().queued, "P7 gliding from the last jumped item cancels the frame (the glide is a movement)").toBe(0);
    expect(g.active, "P7 the glide is reported as a movement").toEqual([true]);
  });

  it("P8: under reduced motion a jump asks for no frame (every target is a jump anyway)", () => {
    const w = world({ reduced: true });
    const item = w.motion.add("a", w.drawable("a"), rect(0, 0, 100, 50));
    item.jumpTo(rect(50, 0, 100, 50));
    expect(w.loop.stats().queued, "P8 no frame under reduced motion").toBe(0);
    item.moveTo(rect(300, 0, 100, 50));
    expect(item.drawn.x, "P8 reduced motion places at once").toBe(300);
  });

  it("P9: idle() right after a jump resolves without a frame, and a target given then is still a jump", async () => {
    const w = world();
    const item = w.motion.add("a", w.drawable("a"), rect(0, 0, 100, 50));
    w.clock.runUntilIdle();
    item.jumpTo(rect(50, 0, 100, 50));
    let resolved = false;
    const idle = w.motion.idle().then(() => {
      resolved = true;
    });
    await idle;
    expect(resolved, "P9 idle() does not wait for the frame that sees a jump").toBe(true);
    expect(w.clock.pendingFrames, "P9 that frame is still to come").toBeGreaterThan(0);
    item.moveTo(rect(300, 0, 100, 50));
    expect(item.drawn.x, "P9 a target right after idle() is still a jump").toBe(300);
    expect(item.settled, "P9 at rest").toBe(true);
  });

  it("P11: a reset of the loop's stats, before, inside or after the frame, changes nothing: no frame, a jump; after one, a glide", () => {
    for (const batched of [false, true]) {
      for (let before = 0; before <= 5; before++) {
        for (const reset of ["before the frame", "inside the frame", "after the frame, the count coming round"] as const) {
          const w = world({ batched });
          const noop = (): void => {};
          // One frame of the loop, kept busy so it runs even with nothing moving.
          const tick = (): void => {
            w.loop.schedule("input", noop);
            w.clock.frame();
          };
          const item = w.motion.add("a", w.drawable("a"), rect(0, 0, 100, 50));
          w.clock.runUntilIdle();
          w.loop.resetStats();
          for (let i = 0; i < before; i++) tick();
          item.jumpTo(rect(50, 0, 100, 50));
          const where = `(${reset}, ${before} frames before, batched ${batched})`;
          if (reset === "before the frame") {
            w.loop.resetStats();
            item.moveTo(rect(300, 0, 100, 50));
            expect(item.drawn.x, `P11 a reset is not a frame: the target is a jump ${where}`).toBe(300);
            continue;
          }
          if (reset === "inside the frame") {
            w.loop.schedule("write", () => w.loop.resetStats());
            tick();
          } else {
            tick();
            w.loop.resetStats();
            for (let i = 0; i < before; i++) tick();
          }
          item.moveTo(rect(300, 0, 100, 50));
          expect(item.drawn.x, `P11 once a frame has ended, a reset leaves the jump seen: it glides ${where}`).toBe(50);
          expect(item.settled, `P11 it glides ${where}`).toBe(false);
        }
      }
    }
  });

  it("P10: two layout motions on one loop: one's jump is its own", () => {
    const clock = createFakeClock();
    const loop = createFrameLoop({ clock });
    const none: Drawable = { layOut: () => {}, draw: () => {} };
    const first = createLayoutMotion({ loop });
    const second = createLayoutMotion({ loop });
    const b = second.add("b", none, rect(0, 0, 100, 50));
    clock.runUntilIdle();
    first.add("a", none, rect(0, 200, 100, 50));
    b.moveTo(rect(300, 0, 100, 50));
    expect(b.drawn.x, "P10 a jump in one motion makes no target in another a jump").toBe(0);
    expect(b.settled, "P10 the other motion's item glides").toBe(false);
    clock.runUntilIdle();
    first.add("c", none, rect(0, 400, 100, 50));
    expect(loop.stats().queued, "P10 the first motion's jump asks for its frame").toBe(1);
    first.remove("c");
    expect(loop.stats().queued, "P10 removing the first motion's last jumped item leaves the loop no work from it").toBe(0);
  });
});
