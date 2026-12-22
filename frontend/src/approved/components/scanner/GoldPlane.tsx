import type { CSSProperties } from "react";

/**
 * The gold reference plane: one thin, translucent sheet lying in the coin's
 * plane, with two hairlines that pass through the coin so the sheet reads as
 * anchored to it. It has no transform of its own — it sits in the simulated
 * scene and moves, scales and distorts with the coin and the hand.
 * Presentation only: its finite edges are a communication device.
 */
export function GoldPlane({ opacity, coin, sheenX, sheenY }: {
  opacity: number;
  /** Coin position in percent of the scene. */
  coin: { x: number; y: number };
  /** Sheen position, 0–100, so the surface catches the light as the pose changes. */
  sheenX: number;
  sheenY: number;
}) {
  const style: CSSProperties & Record<`--${string}`, string> = {
    opacity,
    "--sheen-x": `${sheenX.toFixed(1)}%`,
    "--sheen-y": `${sheenY.toFixed(1)}%`,
  };
  return (
    <div className="gold-layer" style={style} data-visible={opacity > 0} aria-hidden="true">
      <div className="gold-plane" />
      <div className="gold-line gold-line-h" style={{ top: `${coin.y}%` }} />
      <div className="gold-line gold-line-v" style={{ left: `${coin.x}%` }} />
    </div>
  );
}
