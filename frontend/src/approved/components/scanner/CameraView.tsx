import type { CSSProperties, RefObject } from "react";

import { getCoin } from "../../lib/scanner/coins";
import { FIT } from "../../lib/scanner/geometry";
import type { Presentation } from "../../lib/scanner/presentation";
import type { SimState } from "../../lib/scanner/simulation";
import { COIN_SCALE } from "../../lib/scanner/views";

import { FitTarget } from "./FitTarget";
import { GoldPlane } from "./GoldPlane";

const STACK_STYLE: CSSProperties & Record<`--${string}`, string> = {
  "--fit-w": String(FIT.halfWidth * 2),
  "--fit-h": String(FIT.halfHeight * 2),
  "--fit-scale": String(FIT.baseScale),
  "--fit-perspective": String(FIT.perspective),
};

/**
 * Live camera presentation (ported from the approved prototype's CameraView).
 *
 * The camera picture is the real preview and is never moved. What moves is the gold sheet and the coin ring, which
 * share one transform computed from the coin the engine supports: its position in the picture and its apparent size
 * (approved/lib/live/engineInputs.ts). At the ideal pose the coin sits in the middle and the sheet exactly fills the
 * stationary target. Tilt and rotation are not measured, so the sheet is never tilted or turned. The softening is a
 * CSS filter on the preview only: the engine reads sharp, unmodified frames from the video element itself.
 *
 * Unlike the simulation there is no drawn coin (the real coin is in the picture) and no simulated shake, dimming or
 * motion blur (the real picture already shows them).
 */
export function CameraView({
  state,
  view,
  videoRef,
  stackRef,
}: {
  state: SimState;
  view: Presentation;
  videoRef: RefObject<HTMLVideoElement>;
  stackRef: RefObject<HTMLDivElement>;
}) {
  const { pose } = view;
  const coinWidth = getCoin(state.coin).diameterMm * COIN_SCALE;
  const sceneTransform = [
    `translate3d(calc(${pose.x.toFixed(2)} * var(--u)), calc(${pose.y.toFixed(2)} * var(--u)), 0)`,
    `scale(${pose.scale.toFixed(3)})`,
    `rotateZ(${pose.rotate.toFixed(2)}deg)`,
    `rotateX(${pose.rotateX.toFixed(2)}deg)`,
    `rotateY(${pose.rotateY.toFixed(2)}deg)`,
  ].join(" ");
  const ringState = view.coin === "absent" ? "none" : view.coin;

  return (
    <div className="camera" data-phase={state.phase} data-target={view.target} data-live="true" data-testid="camera">
      <div ref={stackRef} className="camera-stack" style={STACK_STYLE}>
        <video
          ref={videoRef}
          className="camera-video"
          playsInline
          muted
          autoPlay
          aria-label="Live camera preview"
          style={{ filter: view.blur > 0.05 ? `blur(${view.blur.toFixed(1)}px)` : undefined }}
        />
        <div className="camera-scene" style={{ transform: sceneTransform }} data-testid="gold-scene">
          <GoldPlane opacity={view.planeOpacity} coin={{ x: 50, y: 50 }} sheenX={42} sheenY={22} />
        </div>
        <div className="camera-scene" style={{ transform: sceneTransform }}>
          <div className="camera-anchor" style={{ left: "50%", top: "50%" }}>
            {view.showPlacementGuide && <div className="coin-guide" style={{ width: `${coinWidth * 1.7}cqw` }} />}
            <div key={ringState} className="coin-ring" data-state={ringState} style={{ width: `${coinWidth * 1.7}cqw` }} />
          </div>
        </div>
        <FitTarget state={view.target} edges={view.edges} />
      </div>
      <div className="camera-vignette" />
      {view.target === "confirmed" && <div className="camera-sweep" aria-hidden="true" />}
      <span className="camera-tag">Live camera · positioning only</span>
    </div>
  );
}
