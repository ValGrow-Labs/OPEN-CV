import { ChevronLeft, CircleDot, ScanLine, Square, Sun } from "lucide-react";
import type { Dispatch } from "react";

import { COINS, type CoinId } from "../../lib/scanner/coins";
import type { SimEvent, SimState } from "../../lib/scanner/simulation";

import { CoinFace } from "./CoinFace";
import { MeshHero } from "./MeshHero";
import { Wordmark } from "./Wordmark";

// The approved intro screens, ported from the prototype. Differences for the Milestone 1C positioning test: the
// welcome screen says it is a private positioning test on a fixture (as the owner's own pilot build did), the coin
// screen offers only the coins the server accepts and shows their configured size, and the preparation screen sets
// up the fixture instead of a hand.

interface ScreenProps {
  state: SimState;
  dispatch: Dispatch<SimEvent>;
}

export interface CoinAvailability {
  selectable: boolean;
  /** The size the server uses for this coin (config/reference_objects.json). */
  diameterMm: number;
  reason: string | null;
}

const STEPS = ["Place the coin", "Align your phone", "Hold still"];

export function WelcomeScreen({ dispatch }: ScreenProps) {
  return (
    <section className="screen screen-enter" aria-labelledby="welcome-title">
      <MeshHero className="pointer-events-none absolute inset-x-0 top-[7%] h-[36%] w-full" />
      <div className="pointer-events-none absolute inset-x-0 top-[29%] h-[15%] bg-linear-to-b from-transparent to-background" />
      <header className="relative flex justify-center pt-3">
        <Wordmark className="text-[15px]" />
      </header>
      <div className="relative mt-auto">
        <p className="section-label"><span className="section-marker" />Capture. Compute. Create.</p>
        <h1 id="welcome-title" className="screen-title mt-4">Your hand, measured from your phone.</h1>
        <p className="screen-lead">A coin gives your camera a sense of scale. Three simple steps do the rest.</p>
        <ol className="mt-6 border-t border-border">
          {STEPS.map((step, index) => (
            <li key={step} className="flex items-baseline gap-4 border-b border-border py-2.5 text-sm text-foreground">
              <span className="font-display text-xs font-light text-muted-foreground">0{index + 1}</span>
              {step}
            </li>
          ))}
        </ol>
        <p className="mt-4 text-xs text-muted-foreground">Use a rigid fixture. No hand scans.</p>
        <button type="button" className="mm-btn mt-5" onClick={() => dispatch({ type: "start" })}>Start scan</button>
        <p className="mt-3 text-center text-[10px] uppercase tracking-[0.18em] text-muted-foreground/80">Private test · positioning only</p>
      </div>
    </section>
  );
}

function ScreenHeader({ onBack }: { onBack: () => void }) {
  return (
    <header className="grid grid-cols-[44px_1fr_44px] items-center">
      <button type="button" className="mm-icon-btn" aria-label="Back" onClick={onBack}>
        <ChevronLeft className="size-4" strokeWidth={1.4} aria-hidden="true" />
      </button>
      <Wordmark className="justify-self-center text-[11px]" />
    </header>
  );
}

export function CoinScreen({ state, dispatch, coins }: ScreenProps & { coins: Record<CoinId, CoinAvailability> }) {
  const chosen = coins[state.coin];
  return (
    <section className="screen screen-enter" aria-labelledby="coin-title">
      <ScreenHeader onBack={() => dispatch({ type: "back" })} />
      <h1 id="coin-title" className="screen-title mt-7">Select your coin</h1>
      <p className="screen-lead">Any one of these will do. Pick the one you have to hand.</p>
      <div role="radiogroup" aria-labelledby="coin-title" className="mt-6 grid min-h-0 flex-1 grid-cols-2 grid-rows-2 gap-3">
        {COINS.map((coin) => {
          const info = coins[coin.id];
          return (
            <button
              key={coin.id}
              type="button"
              role="radio"
              aria-checked={state.coin === coin.id}
              aria-disabled={!info.selectable}
              disabled={!info.selectable}
              className="coin-option disabled:cursor-not-allowed disabled:opacity-40"
              onClick={() => dispatch({ type: "selectCoin", coin: coin.id })}
            >
              <span className="coin-stage">
                <CoinFace coin={coin} className="coin-shadow" />
              </span>
              <span className="font-display text-base font-light text-foreground">{coin.name}</span>
              <span className="text-[11px] tracking-wide text-muted-foreground">{info.selectable ? `${info.diameterMm.toFixed(2)} mm` : info.reason}</span>
            </button>
          );
        })}
      </div>
      <button type="button" className="mm-btn mt-5 shrink-0 disabled:opacity-40" disabled={!chosen.selectable} onClick={() => dispatch({ type: "confirmCoin" })}>Continue</button>
    </section>
  );
}

const CUES = [
  { icon: Square, text: "Rigid, matte fixture" },
  { icon: CircleDot, text: "Coin flat on the fixture" },
  { icon: ScanLine, text: "All four fixture edges in view" },
  { icon: Sun, text: "Soft, even light" },
];

export function PrepareScreen({ dispatch }: ScreenProps) {
  return (
    <section className="screen screen-enter" aria-labelledby="prepare-title">
      <ScreenHeader onBack={() => dispatch({ type: "back" })} />
      <p className="section-label mt-6"><span className="section-marker" />Private test · positioning only</p>
      <h1 id="prepare-title" className="screen-title mt-3">Set up the fixture</h1>
      <p className="screen-lead">Rest the coin flat on the fixture. Hold your phone flat above it, camera facing down.</p>
      <div className="camera mt-5 grid place-items-center" data-testid="prepare-diagram" aria-hidden="true">
        <svg viewBox="0 0 120 150" className="h-[78%] w-auto" fill="none" strokeLinecap="round">
          {/* Generic: the fixture's base and the coin in the middle. The real fixture's layout is the owner's. */}
          <rect x="14" y="14" width="92" height="122" rx="2" className="stroke-foreground/55" strokeWidth="1" />
          <circle cx="60" cy="75" r="11" className="stroke-gold" strokeWidth="1.2" />
          <circle cx="60" cy="75" r="18" className="stroke-foreground/45" strokeWidth="0.8" strokeDasharray="2 3" />
        </svg>
        <span className="camera-tag">Fixture seen from above</span>
      </div>
      <ul className="mt-4 grid shrink-0 grid-cols-2 gap-x-4 gap-y-2.5">
        {CUES.map(({ icon: Icon, text }) => (
          <li key={text} className="flex min-w-0 items-center gap-2.5 text-[13px] text-foreground">
            <Icon className="size-4 shrink-0 text-silver" strokeWidth={1.3} aria-hidden="true" />
            {text}
          </li>
        ))}
      </ul>
      <button type="button" className="mm-btn mt-5 shrink-0" onClick={() => dispatch({ type: "beginScan" })}>Start camera</button>
    </section>
  );
}
