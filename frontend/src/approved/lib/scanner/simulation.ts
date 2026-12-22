/**
 * MilliMesh scanner — simulated scanning state.
 *
 * This module is the single source of truth for the prototype. It holds no
 * presentation code: components read `SimState` (and the pure helpers in
 * presentation.ts) and never keep scanning state of their own.
 *
 * `EngineInputs` is the seam for the real measurement engine: every field is a
 * value the engine is expected to report. In the prototype the values come from
 * the autopilot and the design review panel.
 */
import type { CoinId } from "./coins";

export type Stage = "welcome" | "coin" | "prepare" | "scan" | "transition" | "complete";
export type ViewId = "palm" | "side" | "back";
export type Hand = "left" | "right";
export type ScanPhase =
  | "init-failed"
  | "searching"
  | "recognized"
  | "aligning"
  | "holding"
  | "acquiring"
  | "interrupted"
  | "view-complete";
export type Issue = "coin-obscured" | "coin-moved" | "reference-lost" | "poor-lighting" | "moving-fast";
export type Guidance =
  | "tilt-forward"
  | "tilt-back"
  | "tilt-left"
  | "tilt-right"
  | "rotate-left"
  | "rotate-right"
  | "slide-left"
  | "slide-right"
  | "slide-forward"
  | "slide-back"
  | "closer"
  | "farther"
  | "hold"
  | "neutral";
/**
 * Where the engine inputs come from. "resolve", "worsen" and "off" are the design-review simulation.
 * "engine": the live measurement engine (approved/lib/live) supplies every input; nothing is scripted. Phase timers
 * still pace what is purely presentation (the "Coin found" confirmation before guidance, the hold meter), but no timer
 * recognises a coin or completes anything. In this build (Milestone 1C, positioning only) the scan stops at
 * "Aligned. Hold still.": it never moves on to surface acquisition.
 */
export type Autopilot = "resolve" | "worsen" | "off" | "engine";
export type JumpTarget =
  | "welcome"
  | "coin"
  | "prepare"
  | "place"
  | "align"
  | "hold"
  | "swarm"
  | "recovery"
  | "view-complete"
  | "transition"
  | "complete";

export const VIEWS: readonly ViewId[] = ["palm", "side", "back"];

/** Values the measurement engine is expected to supply. */
export interface EngineInputs {
  /** Measuring tools (workers) initialised. */
  toolsReady: boolean;
  /** A coin of the selected denomination is currently recognised. */
  coinDetected: boolean;
  coinObscured: boolean;
  /** The coin moved independently of the hand. */
  coinDisplaced: boolean;
  lightingOk: boolean;
  motionSteady: boolean;
  /** Whether the engine can tell which way the phone must move. */
  poseKnown: boolean;
  /** Sideways camera position error as a fraction of the frame width; positive = phone too far right. */
  offsetX: number;
  /** Forward camera position error as a fraction of the frame width; positive = phone too far forward. */
  offsetY: number;
  /** Side-to-side tilt error in degrees; positive = the phone's left edge is too high. */
  tiltX: number;
  /** Front-to-back tilt error in degrees; positive = the phone's bottom edge is too high. */
  tiltY: number;
  /** Rotation error about the camera axis in degrees; positive = phone turned clockwise. */
  roll: number;
  /** Camera height relative to ideal (1 = ideal, <1 too close, >1 too far). */
  distance: number;
}

export type Pose = Pick<EngineInputs, "offsetX" | "offsetY" | "tiltX" | "tiltY" | "roll" | "distance">;

export interface SimState {
  stage: Stage;
  coin: CoinId;
  /** Supplied by the host application (SPLNTD). The customer scans the other hand. */
  injuredHand: Hand;
  view: ViewId;
  completed: readonly ViewId[];
  /** The view whose capture was confirmed most recently. */
  justCaptured: ViewId | null;
  inputs: EngineInputs;
  /** The correction currently being shown; kept until it is resolved so guidance does not flip-flop. */
  focus: Guidance | null;
  phase: ScanPhase;
  issue: Issue | null;
  /** A reference was established at least once in the current view. */
  hadReference: boolean;
  /** Seconds spent in the current phase. */
  phaseTime: number;
  /** 0–1 stillness confirmation before acquisition starts. */
  hold: number;
  /** 0–1 anatomical surface evidence for the current view. */
  evidence: number;
  autopilot: Autopilot;
  paused: boolean;
}

export type SimEvent =
  | { type: "start" }
  | { type: "selectCoin"; coin: CoinId }
  | { type: "confirmCoin" }
  | { type: "beginScan" }
  | { type: "continueView" }
  | { type: "retryInit" }
  | { type: "back" }
  | { type: "restart" }
  | { type: "tick"; dt: number }
  | { type: "jump"; target: JumpTarget }
  | { type: "setView"; view: ViewId }
  | { type: "setInputs"; patch: Partial<EngineInputs>; autopilot?: Autopilot }
  | { type: "setCoinPresent"; present: boolean }
  | { type: "loseReference" }
  | { type: "setAutopilot"; autopilot: Autopilot }
  | { type: "setPaused"; paused: boolean }
  | { type: "setEvidence"; value: number }
  | { type: "setHold"; value: number }
  | { type: "advance" }
  | { type: "invalidateView"; view: ViewId }
  | { type: "setInjuredHand"; hand: Hand }
  | { type: "completeView" };

/** Timing, in seconds. Mirrored in docs/scanner-handoff.md. */
export const TIMING = {
  search: 2.2,
  recognized: 1.3,
  hold: 1.8,
  acquire: 6,
  viewComplete: 1.8,
  referenceRecovery: 3,
} as const;

/** Alignment tolerances. Entering is stricter than leaving so the state does not flicker. */
export const TOLERANCE = {
  tiltEnter: 3,
  tiltExit: 6,
  rollEnter: 3,
  rollExit: 6,
  offsetEnter: 0.02,
  offsetExit: 0.05,
  distanceEnter: 0.05,
  distanceExit: 0.1,
  tiltRange: 22,
  rollRange: 22,
  offsetRange: 0.22,
  distanceRange: 0.3,
} as const;

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

export const IDEAL_POSE: Pose = { offsetX: 0, offsetY: 0, tiltX: 0, tiltY: 0, roll: 0, distance: 1 };

/** Where the simulated customer starts each view: a different mix of errors every time. */
const START_POSE: Record<ViewId, Pose> = {
  palm: { ...IDEAL_POSE, tiltX: -8, tiltY: 17, distance: 1.2 },
  side: { ...IDEAL_POSE, offsetX: 0.08, roll: 9, distance: 1.22 },
  back: { ...IDEAL_POSE, offsetY: -0.08, tiltX: 13, tiltY: -6, distance: 0.86 },
};

/** What is known before the live engine has reported anything: no coin, and no pose. */
export const ENGINE_START_INPUTS: EngineInputs = {
  toolsReady: true,
  coinDetected: false,
  coinObscured: false,
  coinDisplaced: false,
  lightingOk: true,
  motionSteady: true,
  poseKnown: false,
  ...IDEAL_POSE,
};

function freshInputs(view: ViewId, autopilot: Autopilot = "resolve"): EngineInputs {
  if (autopilot === "engine") return ENGINE_START_INPUTS;
  return {
    toolsReady: true,
    coinDetected: false,
    coinObscured: false,
    coinDisplaced: false,
    lightingOk: true,
    motionSteady: true,
    poseKnown: true,
    ...START_POSE[view],
  };
}

export const initialState: SimState = {
  stage: "welcome",
  coin: "quarter",
  injuredHand: "left",
  view: "palm",
  completed: [],
  justCaptured: null,
  inputs: freshInputs("palm"),
  focus: null,
  phase: "searching",
  issue: null,
  hadReference: false,
  phaseTime: 0,
  hold: 0,
  evidence: 0,
  autopilot: "resolve",
  paused: false,
};

export function scanHand(state: Pick<SimState, "injuredHand">): Hand {
  return state.injuredHand === "left" ? "right" : "left";
}

/** The next view still to be captured after `view`, or null when every view is complete. */
export function nextView(view: ViewId, completed: readonly ViewId[] = []): ViewId | null {
  const start = VIEWS.indexOf(view);
  for (let step = 1; step <= VIEWS.length; step++) {
    const candidate = VIEWS[(start + step) % VIEWS.length];
    if (candidate && candidate !== view && !completed.includes(candidate)) return candidate;
  }
  return null;
}

/** Each pose error relative to the given tolerance: ≤ 1 means inside it. */
function errors(inputs: EngineInputs, mode: "enter" | "exit" | "range") {
  const pick = (enter: number, exit: number, range: number) => (mode === "enter" ? enter : mode === "exit" ? exit : range);
  const tilt = pick(TOLERANCE.tiltEnter, TOLERANCE.tiltExit, TOLERANCE.tiltRange);
  const offset = pick(TOLERANCE.offsetEnter, TOLERANCE.offsetExit, TOLERANCE.offsetRange);
  return {
    offsetX: Math.abs(inputs.offsetX) / offset,
    offsetY: Math.abs(inputs.offsetY) / offset,
    tiltX: Math.abs(inputs.tiltX) / tilt,
    tiltY: Math.abs(inputs.tiltY) / tilt,
    roll: Math.abs(inputs.roll) / pick(TOLERANCE.rollEnter, TOLERANCE.rollExit, TOLERANCE.rollRange),
    distance: Math.abs(inputs.distance - 1) / pick(TOLERANCE.distanceEnter, TOLERANCE.distanceExit, TOLERANCE.distanceRange),
  };
}

export function isAligned(inputs: EngineInputs, mode: "enter" | "exit"): boolean {
  return Object.values(errors(inputs, mode)).every((error) => error <= 1);
}

/** 0 = aligned, 1 = far from aligned. Drives the gold plane and the camera softening. */
export function misalignment(inputs: EngineInputs): number {
  return clamp(Math.max(...Object.values(errors(inputs, "range"))), 0, 1);
}

/** Whether a correction is still needed, i.e. its error is outside the entry tolerance in that direction. */
function stillNeeded(inputs: EngineInputs, guidance: Guidance): boolean {
  const e = errors(inputs, "enter");
  switch (guidance) {
    case "slide-left":
      return inputs.offsetX > 0 && e.offsetX > 1;
    case "slide-right":
      return inputs.offsetX < 0 && e.offsetX > 1;
    case "slide-back":
      return inputs.offsetY > 0 && e.offsetY > 1;
    case "slide-forward":
      return inputs.offsetY < 0 && e.offsetY > 1;
    case "tilt-left":
      return inputs.tiltX > 0 && e.tiltX > 1;
    case "tilt-right":
      return inputs.tiltX < 0 && e.tiltX > 1;
    case "tilt-back":
      return inputs.tiltY > 0 && e.tiltY > 1;
    case "tilt-forward":
      return inputs.tiltY < 0 && e.tiltY > 1;
    case "rotate-left":
      return inputs.roll > 0 && e.roll > 1;
    case "rotate-right":
      return inputs.roll < 0 && e.roll > 1;
    case "closer":
      return inputs.distance > 1 && e.distance > 1;
    case "farther":
      return inputs.distance < 1 && e.distance > 1;
    default:
      return false;
  }
}

/**
 * The single correction to show, or null when none is needed. Order: position,
 * then tilt, then rotation, then height; the larger error first within a pair.
 * A correction already on screen stays until it is resolved.
 */
export function correctionFor(inputs: EngineInputs, current: Guidance | null): Guidance | null {
  if (current && stillNeeded(inputs, current)) return current;
  const e = errors(inputs, "enter");
  if (Math.max(e.offsetX, e.offsetY) > 1) {
    if (e.offsetX >= e.offsetY) return inputs.offsetX > 0 ? "slide-left" : "slide-right";
    return inputs.offsetY > 0 ? "slide-back" : "slide-forward";
  }
  if (Math.max(e.tiltX, e.tiltY) > 1) {
    if (e.tiltY >= e.tiltX) return inputs.tiltY > 0 ? "tilt-back" : "tilt-forward";
    return inputs.tiltX > 0 ? "tilt-left" : "tilt-right";
  }
  if (e.roll > 1) return inputs.roll > 0 ? "rotate-left" : "rotate-right";
  if (e.distance > 1) return inputs.distance > 1 ? "closer" : "farther";
  return null;
}

/** The instruction for the current state. Never more than one direction at a time. */
export function guidanceFor(state: SimState): Guidance {
  if (state.stage !== "scan") return "neutral";
  if (state.phase === "holding" || state.phase === "acquiring") return "hold";
  if (state.phase !== "aligning") return "neutral";
  if (!state.inputs.poseKnown) return "neutral";
  return state.focus ?? "hold";
}

function blocker(state: SimState): Issue | "absent" | null {
  const { inputs } = state;
  if (!inputs.lightingOk) return "poor-lighting";
  if (!inputs.motionSteady) return "moving-fast";
  if (inputs.coinObscured) return "coin-obscured";
  if (inputs.coinDisplaced) return "coin-moved";
  if (!inputs.coinDetected) return state.hadReference ? "reference-lost" : "absent";
  return null;
}

function toPhase(state: SimState, phase: ScanPhase, extra: Partial<SimState> = {}): SimState {
  return { ...state, ...extra, phase, phaseTime: state.phase === phase ? state.phaseTime : 0 };
}

/** Re-derives the scan phase from the engine inputs. Never advances time. */
function settle(previous: SimState): SimState {
  if (previous.stage !== "scan" || previous.phase === "view-complete") return previous;
  const state = { ...previous, focus: correctionFor(previous.inputs, previous.focus) };
  if (!state.inputs.toolsReady) return toPhase(state, "init-failed", { issue: null, hold: 0 });
  const blocked = blocker(state);
  if (blocked === "absent") return toPhase(state, "searching", { issue: null, hold: 0 });
  if (blocked) {
    const changed = state.issue !== blocked;
    return { ...toPhase(state, "interrupted", { issue: blocked, hold: 0 }), ...(changed ? { phaseTime: 0 } : {}) };
  }
  const { phase } = state;
  if (phase === "init-failed" || phase === "searching" || phase === "interrupted") {
    return toPhase(state, "recognized", { issue: null, hadReference: true, hold: 0 });
  }
  // Positioning is confirmed only while the engine can tell the pose: an unknown pose is never reported as aligned.
  if (phase === "aligning" && state.inputs.poseKnown && isAligned(state.inputs, "enter")) return toPhase(state, "holding", { hold: 0 });
  if ((phase === "holding" || phase === "acquiring") && (!state.inputs.poseKnown || !isAligned(state.inputs, "exit"))) {
    return toPhase(state, "aligning", { hold: 0 });
  }
  return state;
}

const approach = (value: number, target: number, step: number) =>
  Math.abs(value - target) <= step ? target : value + Math.sign(target - value) * step;

/** Scripted stand-in for a person following the on-screen guidance. */
function runAutopilot(state: SimState, dt: number): SimState {
  if (state.autopilot === "off" || state.autopilot === "engine" || state.stage !== "scan") return state;
  const { inputs, phase } = state;
  if (state.autopilot === "worsen") {
    if (phase !== "aligning" && phase !== "holding" && phase !== "acquiring") return state;
    const direction = inputs.tiltY < 0 ? -1 : 1;
    return { ...state, inputs: { ...inputs, tiltY: clamp(inputs.tiltY + direction * 7 * dt, -26, 26) } };
  }
  if (phase === "searching" && state.phaseTime >= TIMING.search) {
    return { ...state, inputs: { ...inputs, coinDetected: true } };
  }
  if (phase === "interrupted" && state.issue === "reference-lost" && state.phaseTime >= TIMING.referenceRecovery) {
    return { ...state, inputs: { ...inputs, coinDetected: true } };
  }
  if (phase !== "aligning") return state;
  if (!inputs.poseKnown) return { ...state, inputs: { ...inputs, poseKnown: true } };
  const move = (patch: Partial<Pose>) => ({ ...state, inputs: { ...inputs, ...patch } });
  switch (guidanceFor(state)) {
    case "slide-left":
    case "slide-right":
      return move({ offsetX: approach(inputs.offsetX, 0, 0.07 * dt) });
    case "slide-forward":
    case "slide-back":
      return move({ offsetY: approach(inputs.offsetY, 0, 0.07 * dt) });
    case "tilt-back":
    case "tilt-forward":
      return move({ tiltY: approach(inputs.tiltY, 0, 6.5 * dt) });
    case "tilt-left":
    case "tilt-right":
      return move({ tiltX: approach(inputs.tiltX, 0, 6.5 * dt) });
    case "rotate-left":
    case "rotate-right":
      return move({ roll: approach(inputs.roll, 0, 6.5 * dt) });
    case "closer":
    case "farther":
      return move({ distance: approach(inputs.distance, 1, 0.1 * dt) });
    default:
      return state;
  }
}

function enterScan(state: SimState, view: ViewId, completed: readonly ViewId[]): SimState {
  return {
    ...state,
    stage: "scan",
    view,
    completed,
    inputs: freshInputs(view, state.autopilot),
    focus: null,
    phase: "searching",
    issue: null,
    hadReference: false,
    phaseTime: 0,
    hold: 0,
    evidence: 0,
    autopilot: state.autopilot === "engine" ? "engine" : "resolve",
  };
}

function finishView(state: SimState): SimState {
  const completed = state.completed.includes(state.view) ? state.completed : [...state.completed, state.view];
  return { ...state, stage: "scan", phase: "view-complete", phaseTime: 0, issue: null, hold: 1, evidence: 1, completed, justCaptured: state.view };
}

function afterViewComplete(state: SimState): SimState {
  const next = nextView(state.view, state.completed);
  if (!next) return { ...state, stage: "complete", phaseTime: 0 };
  return { ...state, stage: "transition", view: next, phaseTime: 0 };
}

function tick(state: SimState, dt: number): SimState {
  if (state.paused || state.stage !== "scan") return state;
  let next = settle(runAutopilot(state, dt));
  // Manual mode: inputs still settle, but nothing advances on a timer.
  if (next.autopilot === "off") return next;
  next = { ...next, phaseTime: next.phaseTime + dt };
  switch (next.phase) {
    case "recognized":
      return next.phaseTime >= TIMING.recognized ? settle(toPhase(next, "aligning")) : next;
    case "holding": {
      const hold = clamp(next.hold + dt / TIMING.hold, 0, 1);
      // Live engine, positioning only: stay on "Aligned. Hold still." (surface acquisition is a later milestone).
      if (next.autopilot === "engine") return { ...next, hold };
      return hold >= 1 ? toPhase(next, "acquiring", { hold: 1 }) : { ...next, hold };
    }
    case "acquiring": {
      const evidence = clamp(next.evidence + dt / TIMING.acquire, 0, 1);
      return evidence >= 1 ? finishView(next) : { ...next, evidence };
    }
    case "view-complete":
      return next.phaseTime >= TIMING.viewComplete ? afterViewComplete(next) : next;
    default:
      return next;
  }
}

const ALIGNED = { ...IDEAL_POSE, poseKnown: true } as const;

/** Manual mode: moves one step forward, exactly as the timers would. */
function advance(state: SimState): SimState {
  if (state.stage !== "scan") return state;
  switch (state.phase) {
    case "recognized":
      return settle(toPhase(state, "aligning"));
    case "holding":
      return toPhase(state, "acquiring", { hold: 1 });
    case "acquiring":
      return finishView(state);
    case "view-complete":
      return afterViewComplete(state);
    default:
      return state;
  }
}

function jump(state: SimState, target: JumpTarget): SimState {
  const view = state.view;
  const others = state.completed.filter((done) => done !== view);
  const scan = { ...enterScan(state, view, others), autopilot: "off" as const };
  const withCoin = { ...scan, inputs: { ...scan.inputs, coinDetected: true }, hadReference: true };
  switch (target) {
    case "welcome":
    case "coin":
    case "prepare":
      return { ...state, stage: target, phaseTime: 0 };
    case "place":
      return scan;
    case "align":
      return settle({ ...withCoin, phase: "aligning" });
    case "hold":
      return { ...withCoin, inputs: { ...withCoin.inputs, ...ALIGNED }, phase: "holding" };
    case "swarm":
      return { ...withCoin, inputs: { ...withCoin.inputs, ...ALIGNED }, phase: "acquiring", hold: 1 };
    case "recovery":
      return {
        ...withCoin,
        inputs: { ...withCoin.inputs, ...ALIGNED, coinDetected: false },
        phase: "interrupted",
        issue: "reference-lost",
        evidence: 0.45,
      };
    case "view-complete":
      return finishView({ ...withCoin, inputs: { ...withCoin.inputs, ...ALIGNED } });
    case "transition": {
      const upcoming = VIEWS[VIEWS.indexOf(view) + 1] ?? "side";
      const previous = VIEWS.slice(0, VIEWS.indexOf(upcoming));
      return { ...state, stage: "transition", view: upcoming, completed: previous, justCaptured: previous.at(-1) ?? null, phaseTime: 0 };
    }
    case "complete":
      return { ...state, stage: "complete", view: "back", completed: VIEWS, justCaptured: "back", phaseTime: 0 };
  }
}

export function reduce(state: SimState, event: SimEvent): SimState {
  switch (event.type) {
    case "start":
      return { ...state, stage: "coin" };
    case "selectCoin":
      return { ...state, coin: event.coin };
    case "confirmCoin":
      return { ...state, stage: "prepare" };
    case "beginScan":
      return enterScan(state, "palm", []);
    case "continueView":
      return state.stage === "transition" ? enterScan(state, state.view, state.completed) : state;
    case "retryInit":
      return settle({ ...state, inputs: { ...state.inputs, toolsReady: true } });
    case "back":
      if (state.stage === "coin") return { ...state, stage: "welcome" };
      if (state.stage === "prepare") return { ...state, stage: "coin" };
      if (state.stage === "scan" || state.stage === "transition") return { ...state, stage: "prepare" };
      return state;
    case "restart":
      return { ...initialState, coin: state.coin, injuredHand: state.injuredHand, autopilot: state.autopilot === "engine" ? "engine" : initialState.autopilot };
    case "tick":
      return tick(state, event.dt);
    case "jump":
      return jump(state, event.target);
    case "setView":
      if (state.stage === "transition") return { ...state, view: event.view };
      if (state.stage !== "scan") return { ...state, view: event.view };
      return { ...enterScan(state, event.view, VIEWS.slice(0, VIEWS.indexOf(event.view))), autopilot: state.autopilot };
    case "setInputs":
      return settle({
        ...state,
        inputs: { ...state.inputs, ...event.patch },
        autopilot: event.autopilot ?? state.autopilot,
      });
    case "setCoinPresent":
      return settle({
        ...state,
        inputs: { ...state.inputs, coinDetected: event.present, coinObscured: false, coinDisplaced: false },
        hadReference: event.present ? state.hadReference : false,
        autopilot: "off",
      });
    case "loseReference":
      return settle({ ...state, inputs: { ...state.inputs, coinDetected: false }, hadReference: true });
    case "setAutopilot":
      return { ...state, autopilot: event.autopilot };
    case "setPaused":
      return { ...state, paused: event.paused };
    case "setEvidence":
      return { ...state, evidence: clamp(event.value, 0, 1) };
    case "setHold":
      return state.phase === "holding" ? { ...state, hold: clamp(event.value, 0, 1) } : state;
    case "advance":
      return advance(state);
    case "invalidateView": {
      // Retained evidence for a finished view is no longer valid: it must be captured again.
      const completed = state.completed.filter((view) => view !== event.view);
      if (state.stage === "complete") return { ...state, completed, justCaptured: null, stage: "transition", view: event.view, phaseTime: 0 };
      return { ...state, completed };
    }
    case "setInjuredHand":
      return { ...state, injuredHand: event.hand };
    case "completeView":
      return state.stage === "scan" ? finishView(state) : state;
  }
}
