// The MILLIMESH "Surface Swarm" scan: the live customer scan flow. Seven steps: Start, Select a Reference Coin, Allow Camera
// Access, the three capture screens (Palm, Side, Back) and the simple results page (the fitted 3D hand and the numbers). What it hands on is exactly what the old
// scan screen handed on: a ScanResponse from the existing pipeline (measurements, recommendation) for the measurements screen.
import { useCallback, useEffect, useMemo, useState } from "react";
import type { PublicConfig, ReferenceSelection, ScanResponse } from "../api/types";
import { embedResult, postToHost, type EmbedContext } from "../embed/embedMode";
import type { ScanTimingBreakdown } from "../scan/scanController";
import { hasSavedReference, markCoinConfirmed, referenceLabel } from "../ui/settings";
import { CaptureStep, type CaptureResult } from "./CaptureStep";
import { fitHand, type FittedHand } from "./fitHand";
import { orderedViews } from "./phases";
import { SimpleResults } from "./SimpleResults";
import { CameraStep, CoinStep, StartStep } from "./steps";

export type FlowStep = "start" | "coin" | "camera" | "capture" | "recon";

interface Props {
  config: PublicConfig;
  chartId: string;
  reference: ReferenceSelection;
  onChartChange: (id: string) => void;
  onReferenceChange: (sel: ReferenceSelection) => void;
  /** "capture" starts straight at the camera (a rescan: the coin is already chosen). */
  initialStep?: FlowStep;
  onResult: (r: ScanResponse, mirrored: boolean, timing?: ScanTimingBreakdown) => void;
  /** Leave the scan (the close button): back to the start, or to the measurements already on screen. */
  onCancel: () => void;
  /** Embedded in a shop's page (embed.js): the accepted result is handed to that page, which closes the scan. */
  embed?: EmbedContext | null;
}

export function MillimeshFlow({ config, chartId, reference, onChartChange, onReferenceChange, initialStep = "start", onResult, onCancel, embed = null }: Props) {
  const [step, setStep] = useState<FlowStep>(initialStep);
  const [scanKey, setScanKey] = useState(0);
  const [recon, setRecon] = useState<{ result: CaptureResult; fit: FittedHand | null } | null>(null);
  const views = useMemo(() => orderedViews(config), [config]);
  const diameter = referenceLabel(config, reference).diameter;

  useEffect(() => {
    if (embed) postToHost(embed, { type: "glovesize:ready" });
  }, [embed]);

  const onDone = useCallback(
    (result: CaptureResult) => {
      // A scan the pipeline refused goes straight to the page that says what to correct: no model is shown for it. An accepted
      // scan lands on the simple results page (the fitted 3D hand, when the views could be fitted, and the numbers).
      if (result.response.status === "accepted") {
        const fit = fitHand({ palm: result.frames.palm, side: result.frames.side, back: result.frames.back, referenceDiameterMm: diameter });
        setRecon({ result, fit });
        setStep("recon");
        // The shop page gets the result at once; "Use this result" then closes the scan. A rescan sends a new one.
        if (embed) postToHost(embed, { type: "glovesize:result", result: embedResult(result.response, !config.calibration_validated) });
        return;
      }
      onResult(result.response, result.mirrored, result.timing);
    },
    [diameter, onResult, embed, config.calibration_validated],
  );

  if (step === "start") {
    return <StartStep config={config} chartId={chartId} onChartChange={onChartChange} onStart={() => setStep("coin")} embedded={!!embed} />;
  }
  if (step === "coin") {
    return (
      <CoinStep
        config={config}
        previous={hasSavedReference() ? reference : null}
        onBack={() => setStep("start")}
        onContinue={(sel) => {
          onReferenceChange(sel);
          markCoinConfirmed(sel);
          setStep("camera");
        }}
      />
    );
  }
  if (step === "camera") {
    return <CameraStep onAllow={() => setStep("capture")} onNotNow={() => setStep("start")} />;
  }
  if (step === "recon" && recon) {
    return (
      <SimpleResults
        fit={recon.fit}
        response={recon.result.response}
        unvalidated={!config.calibration_validated}
        onMore={() => onResult(recon.result.response, recon.result.mirrored, recon.result.timing)}
        onDone={embed ? () => postToHost(embed, { type: "glovesize:close" }) : undefined}
        onRescan={() => {
          setRecon(null);
          setScanKey((k) => k + 1);
          setStep("capture");
        }}
      />
    );
  }
  return (
    <CaptureStep
      key={scanKey}
      config={config}
      chartId={chartId}
      reference={reference}
      views={views}
      // A scan opened from the start goes back to the start; a rescan goes back to the screen it came from.
      onCancel={() => (initialStep === "capture" ? onCancel() : setStep("start"))}
      onBack={() => setStep(initialStep === "capture" ? "start" : "camera")}
      onDone={onDone}
    />
  );
}
