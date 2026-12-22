/**
 * Puzzle-fit geometry. One camera pose drives the whole simulated scene — the
 * photograph, the coin and the gold reference plane move together — while the
 * alignment target stays fixed in the viewport. Lengths are in `u`, the unit
 * the stylesheet defines on `.camera-stack`.
 *
 * The target is a positioning aid only. Matching it does not establish camera
 * pose, depth or measurement accuracy; the engine's own criteria decide that.
 */
import type { EngineInputs } from "./simulation";

export const FIT = {
  /** Half-size of the gold plane (and of the target before the base zoom). */
  halfWidth: 27,
  halfHeight: 33,
  /** Zoom applied to the scene and the target at the ideal pose, so tilting never shows the photograph's edge. */
  baseScale: 1.18,
  /** CSS perspective distance. */
  perspective: 130,
  /** Visual gain on tilt so the perspective change reads clearly at phone size. */
  tiltGain: 1.25,
  /** How far, in `u`, a gold edge may sit from its target line and still count as fitted. */
  edgeTolerance: 2.4,
} as const;

export interface ScenePose {
  /** Translation in `u`. */
  x: number;
  y: number;
  scale: number;
  /** Degrees, CSS rotateZ / rotateX / rotateY. */
  rotate: number;
  rotateX: number;
  rotateY: number;
}

export type EdgeId = "top" | "right" | "bottom" | "left";
export type EdgeFit = Record<EdgeId, boolean>;
export const EDGES: readonly EdgeId[] = ["top", "right", "bottom", "left"];

/** How the simulated camera pose appears on screen. */
export function scenePose(inputs: EngineInputs): ScenePose {
  return {
    x: -inputs.offsetX * 100,
    y: inputs.offsetY * 100,
    scale: FIT.baseScale / inputs.distance,
    rotate: -inputs.roll,
    rotateX: inputs.tiltY * FIT.tiltGain,
    rotateY: inputs.tiltX * FIT.tiltGain,
  };
}

const rad = (degrees: number) => (degrees * Math.PI) / 180;

/** Projects a point of the plane to the viewport, mirroring the CSS transform. */
function project(pose: ScenePose, px: number, py: number): { x: number; y: number } {
  const ry = rad(pose.rotateY);
  const rx = rad(pose.rotateX);
  const rz = rad(pose.rotate);
  // rotateY, then rotateX, then rotateZ, then scale and translate.
  const x1 = px * Math.cos(ry);
  const z1 = -px * Math.sin(ry);
  const y2 = py * Math.cos(rx) - z1 * Math.sin(rx);
  const z2 = py * Math.sin(rx) + z1 * Math.cos(rx);
  const x3 = x1 * Math.cos(rz) - y2 * Math.sin(rz);
  const y3 = x1 * Math.sin(rz) + y2 * Math.cos(rz);
  const depth = FIT.perspective / (FIT.perspective - z2 * pose.scale);
  return { x: (x3 * pose.scale + pose.x) * depth, y: (y3 * pose.scale + pose.y) * depth };
}

/** Distance, in `u`, of each projected gold edge from its stationary target line. */
export function edgeDeviation(inputs: EngineInputs): Record<EdgeId, number> {
  const pose = scenePose(inputs);
  const w = FIT.halfWidth;
  const h = FIT.halfHeight;
  const tl = project(pose, -w, -h);
  const tr = project(pose, w, -h);
  const br = project(pose, w, h);
  const bl = project(pose, -w, h);
  const targetW = w * FIT.baseScale;
  const targetH = h * FIT.baseScale;
  return {
    top: Math.max(Math.abs(tl.y + targetH), Math.abs(tr.y + targetH)),
    right: Math.max(Math.abs(tr.x - targetW), Math.abs(br.x - targetW)),
    bottom: Math.max(Math.abs(bl.y - targetH), Math.abs(br.y - targetH)),
    left: Math.max(Math.abs(tl.x + targetW), Math.abs(bl.x + targetW)),
  };
}

/**
 * Which gold edges currently sit on their target lines. Unless the pose is
 * accepted (`aligned`), the four are never all reported as fitted, so partial
 * alignment cannot look like confirmation.
 */
export function edgeFit(inputs: EngineInputs, aligned: boolean): EdgeFit {
  if (aligned) return { top: true, right: true, bottom: true, left: true };
  const deviation = edgeDeviation(inputs);
  const fit: EdgeFit = {
    top: deviation.top <= FIT.edgeTolerance,
    right: deviation.right <= FIT.edgeTolerance,
    bottom: deviation.bottom <= FIT.edgeTolerance,
    left: deviation.left <= FIT.edgeTolerance,
  };
  if (EDGES.every((edge) => fit[edge])) {
    const worst = EDGES.reduce((a, b) => (deviation[b] > deviation[a] ? b : a));
    fit[worst] = false;
  }
  return fit;
}
