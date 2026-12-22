import type { ViewId } from "./simulation";

export interface ViewSpec {
  image: string;
  alt: string;
  /** Simulated coin position, in percent of the photograph. Final placement is an engineering decision. */
  coin: { x: number; y: number };
  /** How to reach this pose from the previous one. */
  pose: string;
  /** Where the coin rests, or null where placement is still to be confirmed by engineering. */
  coinCue: string | null;
  /** Direction the fingers point in the photograph, in degrees clockwise from straight up. */
  heading: number;
}

export const VIEW_SPECS: Record<ViewId, ViewSpec> = {
  palm: {
    image: "/hand/hand-palm.jpg",
    alt: "An open hand, palm up, on a dark surface",
    coin: { x: 52.5, y: 61.5 },
    pose: "Open your hand, palm up, and let it relax.",
    coinCue: "Rest the coin flat near the centre of your palm.",
    heading: 0,
  },
  side: {
    image: "/hand/hand-side.jpg",
    alt: "A hand reaching in from the left, seen obliquely from the thumb side: thumb and index finger in an open C, with the middle, ring and little fingers separated and staggered above",
    // Placeholder only, so the simulated reference has somewhere to sit. Not an instruction.
    coin: { x: 40, y: 31 },
    pose: "Turn your hand so your thumb faces the camera. Curve thumb and index into an open C and let the other fingers spread naturally.",
    coinCue: null,
    heading: 90,
  },
  back: {
    image: "/hand/hand-back.jpg",
    alt: "A hand lying palm down, showing the back of the hand",
    coin: { x: 47, y: 58.5 },
    pose: "Lay your hand flat, palm down, fingers relaxed.",
    coinCue: "Rest the coin flat on the back of your hand.",
    heading: 0,
  },
};

/** Coin width as a percentage of the photograph's width, per millimetre of diameter. */
export const COIN_SCALE = 0.39;

/**
 * Which way the hand appears to swing in the pose demonstration when it moves
 * from one view to another: 1 clockwise, -1 anticlockwise, 0 when the fingers
 * keep pointing the same way and the hand only turns over.
 */
export function poseTurn(from: ViewId, to: ViewId): -1 | 0 | 1 {
  const change = VIEW_SPECS[to].heading - VIEW_SPECS[from].heading;
  return change > 0 ? 1 : change < 0 ? -1 : 0;
}
