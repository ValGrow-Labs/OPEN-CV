// The approved MilliMesh interface on the live engine, for Milestone 1C: physical iPhone verification of coin
// recognition, reference tracking and puzzle-fit alignment on a rigid fixture. Positioning only: no hand is scanned,
// nothing is measured or sent. Served as its own page (m1c.html) so its stylesheet never touches the rest of the app.
import { useEffect, useMemo, useReducer, useRef, useState, type Dispatch } from "react";
import type { PublicConfig } from "../api/types";
import { fetchConfig } from "../api/client";
import type { CameraErrorInfo } from "../camera/camera";
import { ScreenWakeLock } from "../camera/wakeLock";
import { customerSelectable } from "../millimesh/coins";
import { CoinScreen, PrepareScreen, WelcomeScreen, type CoinAvailability } from "./components/scanner/IntroScreens";
import { ScanScreen } from "./components/scanner/ScanScreen";
import { DiagnosticsPanel, type LiveReadout } from "./DiagnosticsPanel";
import { Diagnostics } from "./lib/live/diagnostics";
import { initialTrack, liveParams, updateTrack, type Size } from "./lib/live/engineInputs";
import { LiveReferenceEngine } from "./lib/live/referenceEngine";
import { saveStartup } from "./lib/live/startupLog";
import { COINS, type CoinId } from "./lib/scanner/coins";
import { present, type Presentation } from "./lib/scanner/presentation";
import { ENGINE_START_INPUTS, initialState, reduce, type SimEvent, type SimState } from "./lib/scanner/simulation";

const TICK_MS = 100;
const LIVE_INITIAL: SimState = { ...initialState, autopilot: "engine" };

/** The design's coins and the server's reference objects they correspond to. */
const SERVER_ID: Record<CoinId, string> = { quarter: "us_quarter", nickel: "us_nickel", dime: "us_dime", penny: "us_penny" };

declare const __BUILD_COMMIT__: string;
export const BUILD_COMMIT = typeof __BUILD_COMMIT__ === "string" ? __BUILD_COMMIT__ : "dev";

function coinAvailability(config: PublicConfig): Record<CoinId, CoinAvailability> {
  const out = {} as Record<CoinId, CoinAvailability>;
  for (const coin of COINS) {
    const o = config.reference_objects.objects.find((r) => r.id === SERVER_ID[coin.id]);
    out[coin.id] = o
      ? { selectable: customerSelectable(o), diameterMm: o.diameter_mm, reason: customerSelectable(o) ? null : "Not available yet" }
      : { selectable: false, diameterMm: coin.diameterMm, reason: "Not available yet" };
  }
  return out;
}

export function ReferenceApp() {
  const [config, setConfig] = useState<PublicConfig | null>(null);
  const [configError, setConfigError] = useState<string | null>(null);
  const [state, dispatch] = useReducer(reduce, LIVE_INITIAL);
  const showDiag = useMemo(() => new URLSearchParams(window.location.search).has("diag"), []);
  const diag = useMemo(() => new Diagnostics(), []);

  useEffect(() => {
    fetchConfig().then(setConfig, (err) => setConfigError(err instanceof Error ? err.message : String(err)));
  }, []);

  // Presentation pacing only (the "Coin found" confirmation, the hold meter): the engine decides everything else.
  const running = state.stage === "scan";
  useEffect(() => {
    if (!running) return;
    const timer = window.setInterval(() => dispatch({ type: "tick", dt: TICK_MS / 1000 }), TICK_MS);
    return () => window.clearInterval(timer);
  }, [running]);

  const view = present(state, "fixture");

  // Every change of phase goes into the run's record: when the confirmation was shown and when it was withdrawn.
  useEffect(() => {
    if (state.stage !== "scan") return;
    diag.event("phase", { phase: state.phase, issue: state.issue, guidance: view.guidance });
    if (state.phase === "holding") diag.milestone("first_aligned");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.stage, state.phase, state.issue, view.guidance]);

  const coins = useMemo(() => (config ? coinAvailability(config) : null), [config]);

  return (
    <div className="flex min-h-svh bg-background" data-hydrated="true">
      <main className="flex min-w-0 flex-1 flex-col items-center justify-center md:py-5">
        <div className="mb-4 hidden md:block">
          <p className="mm-chip">
            <span className="size-1.5 rounded-full bg-gold" aria-hidden="true" />
            Live engine · private positioning test
          </p>
        </div>
        <div className="device" data-stage={state.stage} data-testid="device">
          {configError ? (
            <Unavailable message={configError} />
          ) : !config || !coins ? (
            <Loading />
          ) : (
            <>
              {state.stage === "welcome" && <WelcomeScreen state={state} dispatch={dispatch} />}
              {state.stage === "coin" && <CoinScreen state={state} dispatch={dispatch} coins={coins} />}
              {state.stage === "prepare" && <PrepareScreen state={state} dispatch={dispatch} />}
              {state.stage === "scan" && (
                <LiveScan state={state} view={view} dispatch={dispatch} config={config} diameterMm={coins[state.coin].diameterMm} diag={diag} showDiag={showDiag} />
              )}
            </>
          )}
        </div>
      </main>
    </div>
  );
}

function LiveScan({
  state,
  view,
  dispatch,
  config,
  diameterMm,
  diag,
  showDiag,
}: {
  state: SimState;
  view: Presentation;
  dispatch: Dispatch<SimEvent>;
  config: PublicConfig;
  diameterMm: number;
  diag: Diagnostics;
  showDiag: boolean;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const stackRef = useRef<HTMLDivElement>(null);
  const [attempt, setAttempt] = useState(0);
  const [error, setError] = useState<CameraErrorInfo | null>(null);
  const [readout, setReadout] = useState<LiveReadout | null>(null);
  const meta = useRef<Record<string, unknown>>({});
  const coin = state.coin;

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    const runId = `${Date.now().toString(36)}-${attempt}`;
    const startedAt = new Date().toISOString();
    diag.reset();
    diag.event("scan_start", { coin, diameterMm, attempt });
    setError(null);
    meta.current = {
      build: BUILD_COMMIT,
      run: runId,
      startedAt,
      coin: { id: coin, serverId: SERVER_ID[coin], diameterMm },
      device: { userAgent: navigator.userAgent, screen: { w: screen.width, h: screen.height, dpr: devicePixelRatio } },
      params: liveParams(config),
      config: {
        coin_detection_accept: config.coin_detection.accept,
        full_coin_search_every: config.live_scan.full_coin_search_every,
        track_min_confidence: config.live_scan.track_min_confidence,
      },
    };
    const log = (extra: Record<string, unknown> = {}) =>
      saveStartup({ run: runId, startedAt, build: BUILD_COMMIT, coin, milestones: { ...diag.milestones }, ...extra });
    log();

    const lock = new ScreenWakeLock();
    void lock.acquire();
    const params = liveParams(config);
    const getBox = (): Size => {
      const el = stackRef.current;
      return el ? { width: el.clientWidth, height: el.clientHeight } : { width: 0, height: 0 };
    };
    let track = initialTrack();
    let lastReadout = 0;
    dispatch({ type: "setInputs", patch: ENGINE_START_INPUTS });

    const engine = new LiveReferenceEngine(
      video,
      config,
      {
        onReady: (info) => {
          diag.milestoneAt("camera_ready", info.cameraMs);
          diag.milestoneAt("tools_ready", info.toolsMs);
          diag.event("engine", { kind: info.engineKind, video: info.video, settings: info.settings });
          meta.current = { ...meta.current, engine: info };
          log({ engineKind: info.engineKind, video: info.video });
        },
        onError: (e) => {
          diag.event("init_failed", e);
          setError(e);
          log({ initFailed: e.kind });
          dispatch({ type: "setInputs", patch: { toolsReady: false } });
        },
        onResult: (r) => {
          track = updateTrack(track, { coin: r.coin, t: r.t, brightness: r.brightness }, { video: r.video, box: getBox(), diameterMm }, params);
          const c = r.coin;
          diag.record({
            t: diag.since(r.t),
            ms: Math.round(r.ms * 10) / 10,
            tracked: r.tracked,
            found: !!c?.found,
            accepted: !!c?.accepted,
            confidence: c ? Math.round(c.confidence * 1000) / 1000 : 0,
            reasons: c?.reasons ?? ["search_failed"],
            ...(c?.found
              ? { cx: round2(c.center_x), cy: round2(c.center_y), major: round2(c.major_axis_px), minor: round2(c.minor_axis_px), angle: round2(c.angle_deg) }
              : {}),
            brightness: Math.round(r.brightness),
          });
          if (c?.found) diag.milestone("first_candidate");
          if (c?.found && c.accepted) diag.milestone("first_supported_rim");
          if (track.validReference && diag.milestones.valid_reference === undefined) {
            diag.milestone("valid_reference");
            log();
          }
          dispatch({ type: "setInputs", patch: track.inputs });
          if (showDiag && r.t - lastReadout > 200) {
            lastReadout = r.t;
            setReadout({ track, ms: r.ms, tracked: r.tracked, coin: c, video: r.video, results: diag.records.length });
          }
        },
      },
      getBox,
    );
    void engine.start();
    return () => {
      engine.stop();
      void lock.release();
      diag.event("scan_stop");
      log({ stopped: true });
    };
  }, [attempt, config, coin, diameterMm, diag, dispatch, showDiag]);

  const retry = () => {
    diag.event("retry");
    dispatch({ type: "retryInit" });
    setAttempt((a) => a + 1);
  };

  return (
    <ScanScreen
      state={state}
      view={view}
      dispatch={dispatch}
      videoRef={videoRef}
      stackRef={stackRef}
      error={error}
      onRetry={retry}
      extra={showDiag ? <DiagnosticsPanel state={state} readout={readout} diag={diag} meta={meta} /> : null}
    />
  );
}

const round2 = (v: number) => Math.round(v * 100) / 100;

function Loading() {
  return (
    <section className="screen grid place-items-center" aria-busy="true">
      <p className="text-[10px] uppercase tracking-[0.22em] text-muted-foreground">Loading</p>
    </section>
  );
}

function Unavailable({ message }: { message: string }) {
  return (
    <section className="screen justify-center text-center" role="alert">
      <h1 className="screen-title">The scanner couldn&rsquo;t start</h1>
      <p className="screen-lead">The measuring service did not answer. Check your connection and try again.</p>
      <p className="mt-3 text-[11px] text-muted-foreground/80">{message}</p>
      <button type="button" className="mm-btn mt-6" onClick={() => window.location.reload()}>Try again</button>
    </section>
  );
}
