// The seam between the measurement engine and the approved interface: turns what the coin detector reported on the
// latest camera frame into the interface's EngineInputs (approved/lib/scanner/simulation.ts). Pure (no DOM, no
// camera), so every rule here is tested on its own.
//
// What the coin alone supports, and therefore what is reported:
// * whether a coin is supported: the detector found it and it passed every acceptance gate (rim support, angular gap,
//   fit residual, blur, glare, contrast) on this frame. The denomination is not checked: any accepted coin counts.
// * where it is in the picture (offsetX, offsetY): 2D image position only.
// * how large it looks against the design's ideal size (distance): a scale estimate, not a metric depth.
// * how far it is tilted, from the ellipse's shape averaged over recent frames, without a direction.
// What it does not support, and therefore is never reported:
// * a signed tilt (tiltX, tiltY) or a rotation (roll): a circle looks the same either way round. Both stay 0, and a
//   coin that looks tilted makes the pose unknown (poseKnown false): the screen then asks for the phone to be held
//   flat without inventing a direction, and alignment cannot be confirmed.
// * a coin moved relative to its fixture or hand (coinDisplaced): there is nothing else to compare it with. Always false.
import type { PublicConfig } from "../../../api/types";
import type { CoinDetection } from "../../../vision/coinDetector";
import { smoothedTiltDeg, type CoinShape } from "../../../vision/coinTilt";
import { FIT } from "../scanner/geometry";
import { ENGINE_START_INPUTS, type EngineInputs } from "../scanner/simulation";
import { COIN_SCALE } from "../scanner/views";

export interface Size {
  width: number;
  height: number;
}

export interface Roi {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** How the camera picture is drawn in the camera box (object-fit: cover): box = video * scale + offset. */
export interface CoverMap {
  scale: number;
  offsetX: number;
  offsetY: number;
}

export function coverMap(video: Size, box: Size): CoverMap {
  const scale = Math.max(box.width / video.width, box.height / video.height);
  return { scale, offsetX: (box.width - video.width * scale) / 2, offsetY: (box.height - video.height * scale) / 2 };
}

/** The part of the camera picture the customer can see, in video pixels: the coin is searched there and nowhere else. */
export function visibleRoi(video: Size, box: Size): Roi {
  const m = coverMap(video, box);
  const x = Math.max(0, Math.floor(-m.offsetX / m.scale));
  const y = Math.max(0, Math.floor(-m.offsetY / m.scale));
  return {
    x,
    y,
    w: Math.min(video.width - x, Math.ceil(box.width / m.scale)),
    h: Math.min(video.height - y, Math.ceil(box.height / m.scale)),
  };
}

/** The stylesheet's length unit `u` (.camera-stack: min(1cqw, 1.15cqh) of the camera box), in pixels. */
export function unitPx(box: Size): number {
  return Math.min(box.width / 100, (1.15 * box.height) / 100);
}

/** The coin's apparent diameter, in camera-box pixels, with the phone where the design wants it: the size the
 *  approved prototype draws the coin at (COIN_SCALE % of the camera width per millimetre, at the target's base zoom).
 *  At that size the gold sheet, which is drawn in proportion to the coin, exactly fills the stationary target. */
export function idealCoinPx(diameterMm: number, box: Size): number {
  return ((diameterMm * COIN_SCALE) / 100) * box.width * FIT.baseScale;
}

/** Rules for turning detector results into inputs. Thresholds come from config/measurement.json where it has them. */
export interface LiveParams {
  /** Consecutive results without a supported coin before the reference counts as lost. */
  lostAfter: number;
  /** Consecutive results with the same rejection reason (or bad brightness) before that issue is reported. */
  issueAfter: number;
  /** Consecutive supported results before the reference counts as valid (diagnostics only). */
  validAfter: number;
  /** How many recent coins the tilt is averaged over (config calibration.tilt_window_frames). */
  tiltWindow: number;
  /** Tilt (degrees) below which the phone becomes level (config calibration.warn_tilt_deg)... */
  levelEnterDeg: number;
  /** ...and above which it stops being level (config calibration.max_tilt_deg). */
  levelExitDeg: number;
  /** Mean brightness of the visible picture that counts as usable light (config capture.brightness_range). */
  brightness: [number, number];
  /** The coin moving faster than this many of its own diameters a second is moving too fast (ASSUMED). */
  maxSpeedDiamPerSec: number;
}

/** The rules, from the server's configuration where it has a value; the rest are this adapter's own (marked). */
export function liveParams(config: Pick<PublicConfig, "calibration" | "capture">): LiveParams {
  return {
    lostAfter: 4, // ASSUMED: about 0.1-0.3 s of results, so one missed frame does not drop the reference
    issueAfter: 2, // ASSUMED: one rejected frame is not yet an issue worth telling the customer about
    validAfter: 3, // ASSUMED (diagnostics only)
    tiltWindow: config.calibration.tilt_window_frames,
    levelEnterDeg: config.calibration.warn_tilt_deg,
    levelExitDeg: config.calibration.max_tilt_deg,
    brightness: config.capture.brightness_range,
    maxSpeedDiamPerSec: 1.5, // ASSUMED: to be set from physical testing
  };
}

/** One detector result: the coin in full-video pixels (null when no search ran or nothing was found). */
export interface Observation {
  coin: CoinDetection | null;
  /** When the frame was grabbed (ms, performance.now()). */
  t: number;
  /** Mean brightness of the searched window, 0-255, or null when unknown. */
  brightness: number | null;
}

export interface Geometry {
  video: Size;
  box: Size;
  diameterMm: number;
}

export interface TrackState {
  inputs: EngineInputs;
  /** Consecutive supported results. */
  supportedRun: number;
  /** Consecutive results without a supported coin. */
  misses: number;
  /** Consecutive results per reportable rejection. */
  runs: { occluded: number; blurry: number; glare: number; brightness: number };
  /** Recent supported coins, for the averaged tilt. */
  recent: CoinShape[];
  /** The last supported coin, in camera-box pixels. */
  last: { x: number; y: number; diameter: number; t: number } | null;
  /** Averaged tilt in degrees, or null without recent coins. */
  tiltDeg: number | null;
  /** The phone is parallel enough to the coin (with hysteresis between levelEnterDeg and levelExitDeg). */
  level: boolean;
  /** Coin speed in diameters per second, from the last two supported coins. */
  speed: number;
  /** At least validAfter supported results in a row (diagnostics). */
  validReference: boolean;
}

export function initialTrack(): TrackState {
  return {
    inputs: ENGINE_START_INPUTS,
    supportedRun: 0,
    misses: 0,
    runs: { occluded: 0, blurry: 0, glare: 0, brightness: 0 },
    recent: [],
    last: null,
    tiltDeg: null,
    level: false,
    speed: 0,
    validReference: false,
  };
}

const bump = (count: number, on: boolean) => (on ? count + 1 : 0);

/** Rejection reasons that describe something the customer can fix (cover, blur, light), as opposed to "not a good
 *  enough circle", which only means the coin is not supported on this frame. */
const REPORTABLE = ["coin_occluded", "coin_blurry", "coin_glare", "coin_low_contrast"];

/** A rejected candidate is taken to be the supported coin (so its rejection reasons are about the coin) only when it
 *  sits where that coin was, at about its size. Anything else is some other shape in the picture. */
function isSameCoin(candidate: { x: number; y: number; diameter: number }, last: { x: number; y: number; diameter: number }): boolean {
  const ratio = candidate.diameter / last.diameter;
  return Math.hypot(candidate.x - last.x, candidate.y - last.y) <= last.diameter && ratio >= 0.6 && ratio <= 1.6;
}

export function updateTrack(prev: TrackState, obs: Observation, geo: Geometry, p: LiveParams): TrackState {
  const coin = obs.coin;
  const m = coverMap(geo.video, geo.box);
  const inBox = coin && coin.found ? { x: coin.center_x * m.scale + m.offsetX, y: coin.center_y * m.scale + m.offsetY, diameter: coin.major_axis_px * m.scale } : null;
  const supported = !!coin && coin.found && coin.accepted && coin.major_axis_px > 0;
  // Before any coin is supported, and for shapes away from it, rejections say nothing about the coin.
  const sameCoin = !supported && !!inBox && !!prev.last && isSameCoin(inBox, prev.last);
  const reasons = sameCoin && coin ? coin.reasons : [];
  const badLight = obs.brightness !== null && (obs.brightness < p.brightness[0] || obs.brightness > p.brightness[1]);
  const runs = {
    occluded: bump(prev.runs.occluded, reasons.includes("coin_occluded")),
    blurry: bump(prev.runs.blurry, reasons.includes("coin_blurry")),
    glare: bump(prev.runs.glare, reasons.includes("coin_glare") || reasons.includes("coin_low_contrast")),
    brightness: bump(prev.runs.brightness, badLight),
  };
  // The coin is still there, with something the customer can fix: not a step towards losing it.
  const explained = reasons.some((r) => REPORTABLE.includes(r));

  let { recent, last, speed } = prev;
  if (supported && inBox) {
    const here = { ...inBox, t: obs.t };
    const dt = last ? (here.t - last.t) / 1000 : 0;
    speed = last && dt > 0 ? Math.hypot(here.x - last.x, here.y - last.y) / here.diameter / dt : 0;
    last = here;
    recent = [...recent, coin].slice(-p.tiltWindow);
  } else if (!coin || !coin.found) {
    // Nothing coin-like at all: the averaged shape starts again (as the scan controller does).
    recent = [];
  }
  const misses = supported ? 0 : explained ? prev.misses : prev.misses + 1;
  const supportedRun = supported ? prev.supportedRun + 1 : 0;
  if (misses >= p.lostAfter) {
    last = null;
    speed = 0;
  }

  const tiltDeg = smoothedTiltDeg(recent);
  const level = tiltDeg !== null && tiltDeg <= (prev.level ? p.levelExitDeg : p.levelEnterDeg);

  let pose = { offsetX: 0, offsetY: 0, distance: 1 };
  if (last) {
    const u = unitPx(geo.box);
    pose = {
      // + = the phone is too far right: the coin shows left of the middle
      offsetX: -(last.x - geo.box.width / 2) / (100 * u),
      // + = the phone is too far forward: the coin shows below the middle
      offsetY: (last.y - geo.box.height / 2) / (100 * u),
      distance: idealCoinPx(geo.diameterMm, geo.box) / last.diameter,
    };
  }

  const inputs: EngineInputs = {
    toolsReady: true,
    coinDetected: last !== null,
    coinObscured: runs.occluded >= p.issueAfter,
    coinDisplaced: false,
    lightingOk: runs.glare < p.issueAfter && runs.brightness < p.issueAfter,
    motionSteady: runs.blurry < p.issueAfter && speed <= p.maxSpeedDiamPerSec,
    // Known only on a frame whose coin is supported, and only while it looks flat (its tilt has no direction).
    poseKnown: supported && level,
    tiltX: 0,
    tiltY: 0,
    roll: 0,
    ...pose,
  };

  return { inputs, supportedRun, misses, runs, recent, last, tiltDeg, level, speed, validReference: supportedRun >= p.validAfter };
}
