/**
 * `@n-uf/motion/drag`: the drag intent model (when a drop indicator shows,
 * which target, when the others make room, what a release lands on), the lift
 * and grip rules, preview plans, and the landing model (lanes and spots), with
 * the shape the two models share (`DragModel`) and the shapes they use
 * (`Point`, `Rect`). Pure: the host feeds points and times, and draws what
 * comes back.
 *
 * See docs/motion.md, "The drag and landing model".
 */
export type { DragModel } from "./model";
export { inRect } from "./kinematics";
export {
  createDragIntent,
  DRAG_DEFAULTS,
  pickRank,
  REFUSAL_RANK,
  targetAt,
  type DragFrame,
  type DragIntent,
  type DragIntentOptions,
  type DragIntentState,
  type DragKeys,
  type DragModifiers,
  type DragTarget,
  type DragTuning,
} from "./intent";
export { isHeld, type ModifierKey, type Modifiers } from "../keys";
export {
  createLandingModel,
  LANDING_APPROACH,
  LANDING_GATES,
  LANDING_MARGINS,
  LANDING_MODIFIERS,
  LANDING_TOUCH_MARGINS,
  type LandingApproach,
  type LandingFrame,
  type LandingGates,
  type LandingGeometry,
  type LandingGuideRef,
  type LandingHeld,
  type LandingLane,
  type LandingMargins,
  type LandingModel,
  type LandingModifiers,
  type LandingOptions,
  type LandingRegion,
  type LandingRegions,
  type LandingRelease,
  type LandingSpot,
} from "./landing";
export { DRAG_PREVIEW_DEFAULT, guidesOf, PLACE_GUIDES_DEFAULT, previewPlan, type DragPreview, type PlaceGuides, type PreviewFrame, type PreviewMode, type PreviewPlan } from "./preview";
export { createGripPress, liftDecision, type GripPress, type GripRelease, type LiftDecision } from "./grip";
export { guideRects, MIN_BOX_LENGTH, type ClearRect, type GuideRectsOptions, type PlacedGuide } from "./guide-rects";
export { EDGE_SCROLL_DEFAULTS, edgeScrollDepth, edgeScrollStep, type EdgeScrollAxis, type EdgeScrollTuning } from "./edge-scroll";
export type { Point, Rect } from "../shapes";
