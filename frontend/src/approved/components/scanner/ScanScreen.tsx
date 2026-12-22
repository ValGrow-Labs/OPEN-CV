import { ChevronLeft, EyeOff, Gauge, Move, RotateCcw, Search, Sun } from "lucide-react";
import type { Dispatch, ReactNode, RefObject } from "react";

import type { CameraErrorInfo } from "../../../camera/camera";
import { getCoin } from "../../lib/scanner/coins";
import type { Presentation, Tone } from "../../lib/scanner/presentation";
import type { Issue, SimEvent, SimState } from "../../lib/scanner/simulation";

import { CameraView } from "./CameraView";
import { CoinFace } from "./CoinFace";
import { PhoneGuide } from "./PhoneGuide";

const TONE_CLASS: Record<Tone, string> = {
  neutral: "text-muted-foreground",
  gold: "text-gold",
  ice: "text-ice",
  green: "text-confirm",
  alert: "text-foreground",
};

const ISSUE_ICON: Record<Issue, typeof Sun> = {
  "coin-obscured": EyeOff,
  "coin-moved": Move,
  "reference-lost": Search,
  "poor-lighting": Sun,
  "moving-fast": Gauge,
};

/** The glyph above the instruction: one idea at a time, legible without the text. */
function InstructionGlyph({ state, view }: { state: SimState; view: Presentation }) {
  const { phase } = state;
  if (phase === "aligning" || phase === "holding" || phase === "acquiring") {
    return <PhoneGuide guidance={view.guidance} showPlane={phase === "aligning"} progress={phase === "holding" ? state.hold : 1} aligned={view.target === "confirmed" || view.target === "locked"} />;
  }
  if (phase === "searching" || phase === "recognized") {
    return (
      <div className="glyph-box relative" aria-hidden="true">
        <span className={phase === "recognized" ? "absolute size-[104px] rounded-full border border-gold" : "absolute size-[104px] rounded-full border border-dashed border-foreground/60"} />
        <CoinFace coin={getCoin(state.coin)} className={phase === "recognized" ? "size-16" : "size-16 opacity-70"} />
      </div>
    );
  }
  if (phase === "interrupted") {
    const Icon = ISSUE_ICON[state.issue ?? "reference-lost"];
    return (
      <div className="glyph-box" aria-hidden="true">
        <span className="grid size-[104px] place-items-center rounded-full border border-dashed border-foreground/60">
          <Icon className="size-9 text-foreground" strokeWidth={1.1} />
        </span>
      </div>
    );
  }
  if (phase === "init-failed") {
    return (
      <div className="glyph-box" aria-hidden="true">
        <span className="grid size-[104px] place-items-center rounded-full border border-border">
          <RotateCcw className="size-9 text-foreground" strokeWidth={1.1} />
        </span>
      </div>
    );
  }
  return <div className="glyph-box" aria-hidden="true" />;
}

/**
 * The live scan screen (ported from the approved prototype). Differences: the header names the test instead of the
 * Palm / Side / Back progress (this build checks positioning on a fixture, no views are captured), and when the camera
 * or the measuring tools cannot start, the reason is shown under the approved "couldn't start" message.
 */
export function ScanScreen({
  state,
  view,
  dispatch,
  videoRef,
  stackRef,
  error,
  onRetry,
  extra,
}: {
  state: SimState;
  view: Presentation;
  dispatch: Dispatch<SimEvent>;
  videoRef: RefObject<HTMLVideoElement>;
  stackRef: RefObject<HTMLDivElement>;
  error: CameraErrorInfo | null;
  onRetry: () => void;
  /** Drawn over the screen (the diagnostics panel, when switched on). */
  extra?: ReactNode;
}) {
  const detail = state.phase === "init-failed" && error ? `${error.title}. ${error.message}` : view.detail;
  return (
    <section className="screen" style={{ paddingInline: "0.75rem" }} aria-label="Scan">
      <header className="flex items-center gap-3 px-1 pb-3 pr-12 md:pr-1">
        <button type="button" className="mm-icon-btn" aria-label="Back" onClick={() => dispatch({ type: "back" })}>
          <ChevronLeft className="size-4" strokeWidth={1.4} aria-hidden="true" />
        </button>
        <p className="mm-chip">
          <span className="size-1.5 rounded-full bg-gold" aria-hidden="true" />
          Private test · positioning only
        </p>
      </header>
      <CameraView state={state} view={view} videoRef={videoRef} stackRef={stackRef} />
      <div className="flex h-[266px] shrink-0 flex-col items-center px-3 pt-2 text-center">
        <InstructionGlyph state={state} view={view} />
        <div aria-live="polite" aria-atomic="true" className="flex flex-col items-center">
          <p className={`text-[10px] uppercase tracking-[0.22em] ${TONE_CLASS[view.tone]}`}>{view.kicker}</p>
          <h1 className="mt-1.5 font-display text-[1.65rem] font-extralight leading-tight tracking-tight text-foreground" data-testid="instruction">{view.title}</h1>
          {detail && <p className="mt-1 text-[13px] text-muted-foreground">{detail}</p>}
        </div>
        {state.phase === "acquiring" && (
          <div className="meter mt-2.5 w-40" role="progressbar" aria-label="Surface captured" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(state.evidence * 100)}>
            <span style={{ width: `${state.evidence * 100}%` }} />
          </div>
        )}
        {state.phase === "init-failed" && (error?.canRetry ?? true) && (
          <button type="button" className="mt-2 rounded-full border border-border px-5 py-1.5 text-xs text-foreground hover:border-ice/60" onClick={onRetry}>
            Try again
          </button>
        )}
      </div>
      {extra}
    </section>
  );
}
