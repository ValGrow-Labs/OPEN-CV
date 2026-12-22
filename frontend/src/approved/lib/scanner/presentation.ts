/**
 * Pure mapping from simulation state to what the customer sees. Every visual
 * (gold plane, camera softening, coin indicator, instruction, swarm) reads from
 * here so feedback can never contradict the displayed state.
 */
import { edgeFit, scenePose, type EdgeFit, type ScenePose } from "./geometry";
import { VIEW_SPECS } from "./views";
import { guidanceFor, isAligned, misalignment, TIMING, type Guidance, type Issue, type SimState, type ViewId } from "./simulation";

export type CoinVisual = "absent" | "recognized" | "tracked" | "retained" | "obscured" | "moved";
export type Tone = "neutral" | "gold" | "ice" | "green" | "alert";
/**
 * The stationary alignment target: hidden, guiding (edges light one by one),
 * confirmed (the green success moment) or locked (quietly held during capture).
 */
export type TargetVisual = "hidden" | "guide" | "confirmed" | "locked";

export interface Presentation {
  guidance: Guidance;
  /** How the simulated camera pose appears: applied to photograph, coin and gold plane alike. */
  pose: ScenePose;
  /** 0–1 opacity of the gold reference plane. 0 whenever no valid reference exists. */
  planeOpacity: number;
  /** UI-only softening of the camera preview, in pixels. */
  blur: number;
  target: TargetVisual;
  /** Which target edges the gold plane currently meets. All four only when positioning is confirmed. */
  edges: EdgeFit;
  coin: CoinVisual;
  /** Dashed placement guide shown only while no coin is recognised. */
  showPlacementGuide: boolean;
  /** Blue evidence layer: hidden, live, or dimmed while acquisition is paused. */
  swarm: "hidden" | "live" | "paused";
  tone: Tone;
  kicker: string;
  title: string;
  detail: string;
}

export const VIEW_LABEL: Record<ViewId, string> = { palm: "Palm", side: "Side", back: "Back" };

const PLACE_DETAIL: Record<ViewId, string> = {
  palm: "Flat, near the centre of your palm.",
  // Side-view coin placement is pending engineering confirmation: no placement is instructed.
  side: "Keep the coin and every fingertip in view.",
  back: "Flat on the back of your hand.",
};

/** Each correction names the physical movement, so the wording never stands alone as "tilt back". */
const GUIDANCE_COPY: Record<Guidance, { title: string; detail: string }> = {
  "tilt-forward": { title: "Tilt forward", detail: "Lower the top edge of your phone." },
  "tilt-back": { title: "Tilt back", detail: "Lower the bottom edge of your phone." },
  "tilt-left": { title: "Tilt left", detail: "Lower the left edge of your phone." },
  "tilt-right": { title: "Tilt right", detail: "Lower the right edge of your phone." },
  "rotate-left": { title: "Turn left", detail: "Rotate your phone, keeping it flat." },
  "rotate-right": { title: "Turn right", detail: "Rotate your phone, keeping it flat." },
  "slide-left": { title: "Slide left", detail: "Keep your phone flat as you move it." },
  "slide-right": { title: "Slide right", detail: "Keep your phone flat as you move it." },
  "slide-forward": { title: "Slide forward", detail: "Away from you, keeping your phone flat." },
  "slide-back": { title: "Slide back", detail: "Toward you, keeping your phone flat." },
  closer: { title: "Move closer", detail: "Lower your phone toward your hand." },
  farther: { title: "Move farther away", detail: "Raise your phone away from your hand." },
  hold: { title: "Hold still", detail: "" },
  neutral: { title: "Reposition your phone", detail: "Hold it flat above your hand." },
};

/**
 * What the coin rests on. "hand" is the approved customer wording. "fixture" is the Milestone 1C positioning test
 * (a rigid fixture, no hand): only the lines that would otherwise mention a hand change.
 */
export type Subject = "hand" | "fixture";

const FIXTURE_PLACE_DETAIL = "Flat on the fixture, in the middle of the view.";
const FIXTURE_GUIDANCE_COPY: Partial<Record<Guidance, { title: string; detail: string }>> = {
  closer: { title: "Move closer", detail: "Lower your phone toward the coin." },
  farther: { title: "Move farther away", detail: "Raise your phone away from the coin." },
  neutral: { title: "Reposition your phone", detail: "Hold it flat above the coin." },
};

const ISSUE_COPY: Record<Issue, { title: string; detail: string }> = {
  "coin-obscured": { title: "Uncover the coin", detail: "Keep the whole coin in view." },
  "coin-moved": { title: "The coin moved", detail: "Rest it flat again and keep it still." },
  "reference-lost": { title: "Find the coin again", detail: "Bring the coin back into view." },
  "poor-lighting": { title: "Find softer light", detail: "Even light, without strong shadows." },
  "moving-fast": { title: "Slow down", detail: "Move your phone gently." },
};

const NO_EDGES: EdgeFit = { top: false, right: false, bottom: false, left: false };
const ALL_EDGES: EdgeFit = { top: true, right: true, bottom: true, left: true };

export function present(state: SimState, subject: Subject = "hand"): Presentation {
  const guidance = guidanceFor(state);
  const guidanceCopy = (subject === "fixture" && FIXTURE_GUIDANCE_COPY[guidance]) || GUIDANCE_COPY[guidance];
  const placeDetail = subject === "fixture" ? FIXTURE_PLACE_DETAIL : PLACE_DETAIL[state.view];
  const base: Presentation = {
    guidance,
    pose: scenePose(state.inputs),
    planeOpacity: 0,
    blur: 0,
    target: "hidden",
    edges: NO_EDGES,
    coin: "absent",
    showPlacementGuide: false,
    swarm: "hidden",
    tone: "neutral",
    kicker: "",
    title: "",
    detail: "",
  };
  if (state.stage !== "scan") return base;
  const resuming = state.evidence > 0;
  const m = misalignment(state.inputs);
  const planeTarget = 0.34 + 0.56 * m;
  const blurTarget = 1.5 + 14.5 * m;
  const edges = edgeFit(state.inputs, isAligned(state.inputs, "enter"));

  switch (state.phase) {
    case "init-failed":
      return { ...base, tone: "alert", kicker: "Not started", title: "The scanner couldn't start", detail: "Nothing was captured. Try again." };
    case "searching":
      // No placement is suggested where the coin's position for the view is still undecided.
      return { ...base, showPlacementGuide: VIEW_SPECS[state.view].coinCue !== null, kicker: "Step 1", title: "Place the coin", detail: placeDetail };
    case "recognized": {
      // Confirmation first; the provisional plane only fades in afterwards.
      const reveal = Math.min(1, Math.max(0, (state.phaseTime - TIMING.recognized * 0.45) / (TIMING.recognized * 0.55)));
      return {
        ...base,
        coin: "recognized",
        planeOpacity: planeTarget * reveal,
        blur: blurTarget * reveal,
        target: reveal > 0 ? "guide" : "hidden",
        swarm: resuming ? "paused" : "hidden",
        tone: "gold",
        kicker: resuming ? "Reference restored" : "Step 1",
        title: "Coin found",
        detail: "Keep it still.",
      };
    }
    case "aligning":
      return {
        ...base,
        coin: "tracked",
        planeOpacity: planeTarget,
        blur: blurTarget,
        target: "guide",
        // With no reliable direction the edges stay unlit rather than suggest a correction.
        edges: guidance === "neutral" ? NO_EDGES : edges,
        swarm: resuming ? "paused" : "hidden",
        tone: "gold",
        kicker: resuming ? "Realign your phone" : "Align your phone",
        ...guidanceCopy,
      };
    case "holding":
      // Positioning confirmed. This is not capture: the view is only complete after acquisition.
      return { ...base, coin: "retained", target: "confirmed", edges: ALL_EDGES, swarm: resuming ? "paused" : "hidden", tone: "green", kicker: "Phone in position", title: "Aligned. Hold still.", detail: "" };
    case "acquiring":
      return { ...base, coin: "retained", target: "locked", edges: ALL_EDGES, swarm: "live", tone: "ice", kicker: "Capturing surface", title: "Hold still", detail: "" };
    case "interrupted": {
      const issue = state.issue ?? "reference-lost";
      const coin: CoinVisual =
        issue === "coin-obscured" ? "obscured" : issue === "coin-moved" ? "moved" : issue === "reference-lost" ? "absent" : "retained";
      return {
        ...base,
        coin,
        showPlacementGuide: issue === "reference-lost" && VIEW_SPECS[state.view].coinCue !== null,
        swarm: resuming ? "paused" : "hidden",
        tone: "alert",
        kicker: resuming ? "Paused — your progress is kept" : "Paused",
        ...ISSUE_COPY[issue],
      };
    }
    case "view-complete":
      return { ...base, coin: "retained", swarm: "live", tone: "green", kicker: "Complete", title: `${VIEW_LABEL[state.view]} captured`, detail: "" };
  }
}
