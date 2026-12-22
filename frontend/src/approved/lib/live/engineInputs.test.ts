import { describe, expect, it } from "vitest";
import type { CoinDetection } from "../../../vision/coinDetector";
import { correctionFor, initialState, reduce, type SimState } from "../scanner/simulation";
import { coverMap, idealCoinPx, initialTrack, updateTrack, visibleRoi, type LiveParams, type TrackState } from "./engineInputs";

const PARAMS: LiveParams = {
  lostAfter: 4,
  issueAfter: 2,
  validAfter: 3,
  tiltWindow: 7,
  levelEnterDeg: 8,
  levelExitDeg: 12,
  brightness: [50, 225],
  maxSpeedDiamPerSec: 1.5,
};

// A phone in portrait: 720 x 1280 video shown in a 390 x 520 camera box.
const VIDEO = { width: 720, height: 1280 };
const BOX = { width: 390, height: 520 };
const QUARTER = 24.26;
const GEO = { video: VIDEO, box: BOX, diameterMm: QUARTER };

/** A coin seen at box position (bx, by) with the given apparent diameter in box pixels, converted to video pixels. */
function coinAt(bx: number, by: number, diameterBoxPx: number, extra: Partial<CoinDetection> = {}): CoinDetection {
  const m = coverMap(VIDEO, BOX);
  const d = diameterBoxPx / m.scale;
  return {
    found: true,
    accepted: true,
    center_x: (bx - m.offsetX) / m.scale,
    center_y: (by - m.offsetY) / m.scale,
    major_axis_px: d,
    minor_axis_px: d,
    angle_deg: 0,
    edge_support: 0.95,
    max_angular_gap_deg: 10,
    fit_residual_px: 0.3,
    edge_width_px: 1.5,
    glare_fraction: 0,
    contrast: 0.4,
    n_edge_points: 200,
    confidence: 0.9,
    method: "test",
    reasons: [],
    candidates: [],
    ...extra,
  };
}

const ideal = () => idealCoinPx(QUARTER, BOX);
const centre = { x: BOX.width / 2, y: BOX.height / 2 };

function feed(coins: Array<CoinDetection | null>, start: TrackState = initialTrack(), t0 = 0, brightness = 120): TrackState {
  let s = start;
  coins.forEach((coin, i) => {
    s = updateTrack(s, { coin, t: t0 + i * 50, brightness }, GEO, PARAMS);
  });
  return s;
}

describe("video to camera-box geometry", () => {
  it("maps a portrait video that covers a 3:4 box, cropping top and bottom", () => {
    const m = coverMap(VIDEO, BOX);
    expect(m.scale).toBeCloseTo(390 / 720);
    expect(m.offsetX).toBeCloseTo(0);
    expect(m.offsetY).toBeLessThan(0);
    const roi = visibleRoi(VIDEO, BOX);
    expect(roi.x).toBe(0);
    expect(roi.w).toBe(720);
    expect(roi.h).toBeLessThan(1280);
    expect(roi.y + roi.h).toBeLessThanOrEqual(1280);
  });

  it("searches only the visible middle of a landscape webcam picture", () => {
    const roi = visibleRoi({ width: 1920, height: 1080 }, BOX);
    expect(roi.h).toBe(1080);
    expect(roi.w).toBeLessThan(1920);
    expect(roi.x).toBeGreaterThan(0);
  });
});

describe("engine inputs from the coin detector", () => {
  it("reports nothing before a coin has been supported", () => {
    const s = feed([null, null]);
    expect(s.inputs.coinDetected).toBe(false);
    expect(s.inputs.poseKnown).toBe(false);
  });

  it("puts a centred coin of the ideal size at the ideal pose", () => {
    const s = feed([coinAt(centre.x, centre.y, ideal()), coinAt(centre.x, centre.y, ideal())]);
    expect(s.inputs.coinDetected).toBe(true);
    expect(s.inputs.poseKnown).toBe(true);
    expect(s.inputs.offsetX).toBeCloseTo(0, 6);
    expect(s.inputs.offsetY).toBeCloseTo(0, 6);
    expect(s.inputs.distance).toBeCloseTo(1, 6);
    expect(correctionFor(s.inputs, null)).toBeNull();
  });

  it("turns position and apparent size into the design's corrections", () => {
    const left = feed([coinAt(centre.x - 60, centre.y, ideal())]);
    expect(left.inputs.offsetX).toBeGreaterThan(0); // the phone is too far right
    expect(correctionFor(left.inputs, null)).toBe("slide-left");

    const low = feed([coinAt(centre.x, centre.y + 60, ideal())]);
    expect(low.inputs.offsetY).toBeGreaterThan(0); // the phone is too far forward
    expect(correctionFor(low.inputs, null)).toBe("slide-back");

    const big = feed([coinAt(centre.x, centre.y, ideal() * 1.4)]);
    expect(big.inputs.distance).toBeLessThan(1);
    expect(correctionFor(big.inputs, null)).toBe("farther");

    const small = feed([coinAt(centre.x, centre.y, ideal() * 0.7)]);
    expect(correctionFor(small.inputs, null)).toBe("closer");
  });

  it("never reports a signed tilt, a rotation or a displaced coin: the coin alone cannot tell them", () => {
    const tilted = coinAt(centre.x + 30, centre.y, ideal(), { minor_axis_px: (ideal() * 0.9) / coverMap(VIDEO, BOX).scale, angle_deg: 35 });
    const s = feed([tilted, tilted, tilted]);
    expect(s.inputs.tiltX).toBe(0);
    expect(s.inputs.tiltY).toBe(0);
    expect(s.inputs.roll).toBe(0);
    expect(s.inputs.coinDisplaced).toBe(false);
  });

  it("does not know the pose while the coin looks tilted, so it can never confirm alignment", () => {
    const scale = coverMap(VIDEO, BOX).scale;
    // minor / major = 0.9 is about 26 degrees of tilt
    const tilted = coinAt(centre.x, centre.y, ideal(), { minor_axis_px: (ideal() * 0.9) / scale });
    const s = feed([tilted, tilted, tilted]);
    expect(s.tiltDeg).toBeGreaterThan(20);
    expect(s.inputs.coinDetected).toBe(true);
    expect(s.inputs.poseKnown).toBe(false);
  });

  it("keeps a level reading inside the exit band but needs the entry band to become level", () => {
    const scale = coverMap(VIDEO, BOX).scale;
    const ratio = (deg: number) => Math.cos((deg * Math.PI) / 180);
    const at = (deg: number) => coinAt(centre.x, centre.y, ideal(), { minor_axis_px: (ideal() * ratio(deg)) / scale });
    const levelThen10 = feed([at(0), at(0), ...Array(7).fill(at(10))]);
    expect(levelThen10.level).toBe(true); // was level, 10 < 12
    const startAt10 = feed(Array(7).fill(at(10)));
    expect(startAt10.level).toBe(false); // never level, 10 > 8
  });

  it("withdraws pose support on the first unsupported frame and loses the reference only after several", () => {
    const ok = coinAt(centre.x, centre.y, ideal());
    const one = feed([ok, ok, null]);
    expect(one.inputs.coinDetected).toBe(true);
    expect(one.inputs.poseKnown).toBe(false);
    const lost = feed([ok, ok, null, null, null, null]);
    expect(lost.inputs.coinDetected).toBe(false);
  });

  it("reports an occluded coin once the detector says so twice in a row", () => {
    const ok = coinAt(centre.x, centre.y, ideal());
    const occluded = coinAt(centre.x, centre.y, ideal(), { accepted: false, reasons: ["coin_occluded"] });
    expect(feed([ok, occluded]).inputs.coinObscured).toBe(false);
    expect(feed([ok, occluded, occluded]).inputs.coinObscured).toBe(true);
  });

  it("ignores rejected coin-like shapes before any coin was supported: they are not the coin", () => {
    // Found in an empty picture (a crease, a shadow): rejected, low confidence, with reasons that would mean
    // "uncover the coin" or "find softer light" if they were about the coin.
    const junk = coinAt(80, 90, ideal() * 0.8, { accepted: false, confidence: 0.08, reasons: ["coin_occluded", "coin_low_contrast"] });
    const s = feed([junk, junk, junk, junk]);
    expect(s.inputs.coinDetected).toBe(false);
    expect(s.inputs.coinObscured).toBe(false);
    expect(s.inputs.lightingOk).toBe(true);
  });

  it("ignores a rejected shape away from the supported coin, and loses the coin as usual", () => {
    const ok = coinAt(centre.x, centre.y, ideal());
    const elsewhere = coinAt(centre.x + 150, centre.y + 150, ideal(), { accepted: false, reasons: ["coin_occluded"] });
    const s = feed([ok, elsewhere, elsewhere, elsewhere, elsewhere]);
    expect(s.inputs.coinObscured).toBe(false);
    expect(s.inputs.coinDetected).toBe(false);
  });

  it("keeps saying the coin is covered for as long as it stays covered, instead of calling it lost", () => {
    const ok = coinAt(centre.x, centre.y, ideal());
    const occluded = coinAt(centre.x + 3, centre.y, ideal() * 0.97, { accepted: false, reasons: ["coin_occluded"] });
    const s = feed([ok, ...Array(12).fill(occluded)]);
    expect(s.inputs.coinObscured).toBe(true);
    expect(s.inputs.poseKnown).toBe(false);
    // and once it is fully hidden, it is lost
    expect(feed([null, null, null, null], s).inputs.coinDetected).toBe(false);
  });

  it("maps blur to moving too fast, and glare or darkness to poor lighting", () => {
    const ok = coinAt(centre.x, centre.y, ideal());
    const blurry = coinAt(centre.x, centre.y, ideal(), { accepted: false, reasons: ["coin_blurry"] });
    expect(feed([ok, blurry, blurry]).inputs.motionSteady).toBe(false);
    const glare = coinAt(centre.x, centre.y, ideal(), { accepted: false, reasons: ["coin_glare"] });
    expect(feed([ok, glare, glare]).inputs.lightingOk).toBe(false);
    expect(feed([ok, ok, ok], initialTrack(), 0, 20).inputs.lightingOk).toBe(false);
  });

  it("treats a coin racing across the picture as moving too fast", () => {
    const s = feed([coinAt(100, centre.y, ideal()), coinAt(300, centre.y, ideal())]); // 200 px in 50 ms
    expect(s.inputs.motionSteady).toBe(false);
  });

  it("counts a reference as valid after a few supported frames in a row (diagnostics)", () => {
    const ok = coinAt(centre.x, centre.y, ideal());
    expect(feed([ok, ok]).validReference).toBe(false);
    expect(feed([ok, ok, ok]).validReference).toBe(true);
  });
});

describe("the approved flow driven by the engine", () => {
  const live: SimState = { ...initialState, autopilot: "engine" };
  const scan = (s: SimState) => reduce(reduce(reduce(reduce(s, { type: "start" }), { type: "confirmCoin" }), { type: "beginScan" }), { type: "tick", dt: 0.1 });
  const set = (s: SimState, t: TrackState) => reduce(s, { type: "setInputs", patch: t.inputs });
  const wait = (s: SimState, seconds: number) => {
    let next = s;
    for (let i = 0; i < seconds * 10; i++) next = reduce(next, { type: "tick", dt: 0.1 });
    return next;
  };

  it("starts searching with no pose and nothing scripted", () => {
    const s = wait(scan(live), 5);
    expect(s.stage).toBe("scan");
    expect(s.phase).toBe("searching");
    expect(s.autopilot).toBe("engine");
  });

  it("goes from a recognised coin to aligned, and stays there (positioning only)", () => {
    const ok = coinAt(centre.x, centre.y, ideal());
    let s = set(scan(live), feed([ok]));
    expect(s.phase).toBe("recognized");
    s = wait(s, 1.5);
    expect(s.phase).toBe("holding");
    s = wait(s, 10);
    expect(s.phase).toBe("holding");
    expect(s.hold).toBe(1);
  });

  it("withdraws the confirmation as soon as one frame loses support", () => {
    const ok = coinAt(centre.x, centre.y, ideal());
    let track = feed([ok, ok]);
    let s = wait(set(scan(live), track), 1.5);
    expect(s.phase).toBe("holding");
    track = updateTrack(track, { coin: null, t: 1000, brightness: 120 }, GEO, PARAMS);
    s = set(s, track);
    expect(s.phase).toBe("aligning");
  });

  it("shows guidance, not confirmation, while the coin is off-centre", () => {
    const off = coinAt(centre.x - 60, centre.y, ideal());
    const s = wait(set(scan(live), feed([off])), 1.5);
    expect(s.phase).toBe("aligning");
    expect(s.focus).toBe("slide-left");
  });
});
