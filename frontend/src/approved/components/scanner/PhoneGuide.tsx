import type { Guidance } from "../../lib/scanner/simulation";

type Kind = "tilt" | "turn" | "slide" | "height" | "hold" | "neutral";
type Side = "top" | "bottom" | "left" | "right";

interface Cue {
  kind: Kind;
  /** The phone edge that has to move, lit for tilts only: a tilt moves one edge, everything else moves the whole phone. */
  edge?: Side;
  /** Arrow shaft, in the icon's 198×156 box, and the direction its head points (degrees, 0 = right, 90 = down). */
  shaft?: string;
  tip?: { x: number; y: number; angle: number };
}

const straight = (x1: number, y1: number, x2: number, y2: number): Pick<Cue, "shaft" | "tip"> => ({
  shaft: `M${x1} ${y1} L${x2} ${y2}`,
  tip: { x: x2, y: y2, angle: (Math.atan2(y2 - y1, x2 - x1) * 180) / Math.PI },
});

const CUES: Record<Guidance, Cue> = {
  "tilt-forward": { kind: "tilt", edge: "top", ...straight(62, 6, 62, 32) },
  "tilt-back": { kind: "tilt", edge: "bottom", ...straight(132, 112, 132, 138) },
  "tilt-left": { kind: "tilt", edge: "left", ...straight(60, 74, 60, 100) },
  "tilt-right": { kind: "tilt", edge: "right", ...straight(142, 42, 142, 68) },
  "rotate-left": { kind: "turn", shaft: "M112 18 Q78 12 46 38", tip: { x: 46, y: 38, angle: 142 } },
  "rotate-right": { kind: "turn", shaft: "M44 44 Q62 16 110 16", tip: { x: 110, y: 16, angle: -4 } },
  "slide-left": { kind: "slide", ...straight(158, 4, 120, 18.5) },
  "slide-right": { kind: "slide", ...straight(50, 34, 90, 18.7) },
  "slide-forward": { kind: "slide", ...straight(84, 128, 62, 98.2) },
  "slide-back": { kind: "slide", ...straight(56, 88, 78, 117.8) },
  closer: { kind: "height", ...straight(172, 20, 172, 62) },
  farther: { kind: "height", ...straight(172, 104, 172, 62) },
  hold: { kind: "hold" },
  neutral: { kind: "neutral" },
};

const SIDES: readonly Side[] = ["top", "right", "bottom", "left"];

/**
 * Animated positioning icon. A small dimensional phone moves from its current
 * (wrong) pose into the dashed target pose above the gold sheet, one correction
 * at a time, with an arrow showing the movement. Tilts light the one edge that
 * has to move; slides, turns and height changes move the whole phone.
 * `progress` (0–1) draws the stillness ring; `aligned` turns the phone green.
 */
export function PhoneGuide({ guidance, showPlane, progress, aligned }: { guidance: Guidance; showPlane: boolean; progress: number; aligned: boolean }) {
  const cue = CUES[guidance];
  const moving = cue.shaft !== undefined;
  return (
    <div className="pg" data-guide={guidance} data-kind={cue.kind} data-edge={cue.edge ?? "none"} data-moving={moving} data-aligned={aligned} data-plane={showPlane ? "on" : "off"} aria-hidden="true">
      <div className="pg-scene">
        <div className="pg-plane" />
        <div className="pg-ghost" />
        <div className="pg-phone">
          <span className="pg-slab" />
          <span className="pg-face" />
          {SIDES.map((side) => (
            <span key={side} className="pg-edge" data-side={side} />
          ))}
        </div>
      </div>
      {cue.shaft && cue.tip && (
        <svg key={guidance} viewBox="0 0 198 156" className="pg-arrow" fill="none" strokeLinecap="round" strokeLinejoin="round">
          <path d={cue.shaft} pathLength={1} className="pg-arrow-shaft" />
          <path d="M-7 -5 L0 0 L-7 5" className="pg-arrow-head" transform={`translate(${cue.tip.x} ${cue.tip.y}) rotate(${cue.tip.angle})`} />
        </svg>
      )}
      {guidance === "hold" && (
        <svg viewBox="0 0 198 156" className="absolute inset-0 h-full w-full -rotate-90">
          <circle cx="99" cy="78" r="72" fill="none" strokeWidth="1" className="stroke-border" />
          <circle
            cx="99"
            cy="78"
            r="72"
            fill="none"
            strokeWidth="1.5"
            strokeLinecap="round"
            className="stroke-ice transition-[stroke-dashoffset] duration-200 ease-linear"
            strokeDasharray="452.4"
            strokeDashoffset={452.4 * (1 - progress)}
          />
        </svg>
      )}
    </div>
  );
}
