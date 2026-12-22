// The live reference engine for the approved interface: the rear camera and OpenCV.js coin search, with no hand.
//
// Built from the existing engine, not a new one: the same camera opening and error wording (camera/camera.ts), the
// same coin worker with its page fallback (vision/coinEngine.ts), the same detector, acceptance gates and parameters
// (vision/coinDetector.ts, config coin_detection), and the same tracking policy as the scan controller
// (scan/scanController.ts requestCoin/onCoin): refine the last coin, run a full search at least every
// live_scan.full_coin_search_every results and whenever tracking fails, keep a coin for tracking only while it is
// accepted or at least live_scan.track_min_confidence. What differs: no hand, so no palm mask and no palm-based search
// window. The coin is searched in the part of the picture the customer can see.
//
// Frames are read from the <video> element itself, never from what is drawn on screen, so the preview's softening
// (a CSS filter) never reaches the detector: it always gets the sharp, unmodified camera frame.
import type { PublicConfig } from "../../../api/types";
import { describeCameraError, openCamera, stopStream, type CameraErrorInfo } from "../../../camera/camera";
import { getCoinEngine, type CoinEngine } from "../../../vision/coinEngine";
import type { CoinDetection, RgbaImage } from "../../../vision/coinDetector";
import { meanBrightness } from "../../../vision/frameAnalysis";
import { visibleRoi, type Roi, type Size } from "./engineInputs";

export interface EngineResult {
  /** The coin in full-video pixels, or null when the search failed. */
  coin: CoinDetection | null;
  /** True when the coin was refined from the previous one, false after a full search. */
  tracked: boolean;
  /** Frame grabbed (performance.now()). */
  t: number;
  /** Grab to result, ms. */
  ms: number;
  brightness: number;
  roi: Roi;
  video: Size;
}

export interface EngineReady {
  cameraMs: number;
  toolsMs: number;
  engineKind: CoinEngine["kind"];
  video: Size;
  /** What the camera actually delivers (resolution, frame rate, which camera). */
  settings: MediaTrackSettings | null;
}

export interface EngineCallbacks {
  onReady(info: EngineReady): void;
  onResult(result: EngineResult): void;
  onError(error: CameraErrorInfo): void;
}

const TOOLS_FAILED: CameraErrorInfo = {
  kind: "unknown",
  title: "The measuring tools could not load",
  message: "Check your connection and try again.",
  canRetry: true,
};

export class LiveReferenceEngine {
  private stream: MediaStream | null = null;
  private engine: CoinEngine | null = null;
  private running = false;
  private stopped = false;
  private busy = false;
  private generation = 0;
  private trackedCoin: CoinDetection | null = null;
  private framesSinceFullSearch = 0;
  private readonly canvas = document.createElement("canvas");

  constructor(
    private readonly video: HTMLVideoElement,
    private readonly config: PublicConfig,
    private readonly cb: EngineCallbacks,
    /** The camera box's size in CSS pixels, read on every search (it changes with rotation and resizing). */
    private readonly getBox: () => Size,
  ) {}

  async start(): Promise<void> {
    const t0 = performance.now();
    try {
      this.stream = await openCamera("environment");
    } catch (err) {
      if (!this.stopped) this.cb.onError(describeCameraError(err));
      return;
    }
    if (this.stopped) {
      stopStream(this.stream);
      return;
    }
    const v = this.video;
    v.muted = true;
    v.playsInline = true;
    v.srcObject = this.stream;
    try {
      await v.play();
    } catch {
      // Autoplay of a muted inline video is allowed; a rejection here is retried by the frame loop's own play below.
    }
    await waitForSize(v);
    const cameraMs = performance.now() - t0;
    if (this.stopped) return;

    try {
      this.engine = await getCoinEngine();
    } catch (err) {
      console.error("coin engine failed to load", err);
      if (!this.stopped) this.cb.onError(TOOLS_FAILED);
      return;
    }
    if (this.stopped) return;
    const track = this.stream.getVideoTracks()[0];
    this.cb.onReady({
      cameraMs,
      toolsMs: performance.now() - t0,
      engineKind: this.engine.kind,
      video: { width: v.videoWidth, height: v.videoHeight },
      settings: track?.getSettings?.() ?? null,
    });
    this.running = true;
    this.schedule();
  }

  stop(): void {
    this.stopped = true;
    this.running = false;
    this.generation += 1;
    stopStream(this.stream);
    this.stream = null;
    this.video.srcObject = null;
  }

  private schedule(): void {
    const v = this.video as HTMLVideoElement & { requestVideoFrameCallback?: (cb: () => void) => number };
    if (typeof v.requestVideoFrameCallback === "function") v.requestVideoFrameCallback(() => this.tick());
    else requestAnimationFrame(() => this.tick());
  }

  private tick(): void {
    if (!this.running) return;
    if (this.video.paused) void this.video.play().catch(() => undefined);
    if (!this.busy) {
      try {
        this.search();
      } catch (err) {
        console.error("coin search could not start", err);
      }
    }
    this.schedule();
  }

  private grab(roi: Roi): RgbaImage {
    const c = this.canvas;
    if (c.width !== roi.w || c.height !== roi.h) {
      c.width = roi.w;
      c.height = roi.h;
    }
    const ctx = c.getContext("2d", { willReadFrequently: true })!;
    ctx.drawImage(this.video, roi.x, roi.y, roi.w, roi.h, 0, 0, roi.w, roi.h);
    const img = ctx.getImageData(0, 0, roi.w, roi.h);
    return { data: img.data, width: roi.w, height: roi.h };
  }

  private search(): void {
    const engine = this.engine;
    const video = { width: this.video.videoWidth, height: this.video.videoHeight };
    const box = this.getBox();
    if (!engine || !video.width || !video.height || box.width <= 0 || box.height <= 0) return;
    const roi = visibleRoi(video, box);
    if (roi.w < 16 || roi.h < 16) return;

    const image = this.grab(roi);
    const brightness = meanBrightness(image.data);
    const ls = this.config.live_scan;
    const seed = this.trackedCoin && this.framesSinceFullSearch < ls.full_coin_search_every ? this.trackedCoin : null;
    const generation = this.generation;
    const t = performance.now();
    this.busy = true;
    engine
      .run({
        image,
        params: this.config.coin_detection,
        diameterRange: null,
        palm: null,
        palmGrow: null,
        seed: seed ? { ...seed, center_x: seed.center_x - roi.x, center_y: seed.center_y - roi.y } : null,
        trackMinConfidence: ls.track_min_confidence,
      })
      .then((res) => {
        if (generation !== this.generation || !this.running) return;
        const coin = res.coin;
        if (coin.found) {
          coin.center_x += roi.x;
          coin.center_y += roi.y;
        }
        this.trackedCoin = coin.found && (coin.accepted || coin.confidence >= ls.track_min_confidence) ? coin : null;
        this.framesSinceFullSearch = res.tracked ? this.framesSinceFullSearch + 1 : 0;
        this.cb.onResult({ coin, tracked: res.tracked, t, ms: performance.now() - t, brightness, roi, video });
      })
      .catch((err) => {
        console.error("coin search failed", err);
        if (generation !== this.generation || !this.running) return;
        this.trackedCoin = null;
        this.cb.onResult({ coin: null, tracked: false, t, ms: performance.now() - t, brightness, roi, video });
      })
      .finally(() => {
        if (generation === this.generation) this.busy = false;
      });
  }
}

function waitForSize(v: HTMLVideoElement): Promise<void> {
  if (v.videoWidth > 0) return Promise.resolve();
  return new Promise((resolve) => {
    const done = () => {
      v.removeEventListener("loadedmetadata", done);
      resolve();
    };
    v.addEventListener("loadedmetadata", done);
    setTimeout(done, 5000);
  });
}
