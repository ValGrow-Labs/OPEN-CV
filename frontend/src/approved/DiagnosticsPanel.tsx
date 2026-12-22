// Tester-only overlay, shown when the page is opened with ?diag. Live numbers from the engine, a marker button for
// protocol steps, and downloads: this run's report (milestones, every detector result, every phase change) and the
// startup log of every scan start on this device. Not part of the customer interface.
import { useState, type MutableRefObject } from "react";
import type { CoinDetection } from "../vision/coinDetector";
import type { Diagnostics } from "./lib/live/diagnostics";
import type { Size, TrackState } from "./lib/live/engineInputs";
import { clearStartups, readStartups } from "./lib/live/startupLog";
import type { SimState } from "./lib/scanner/simulation";

export interface LiveReadout {
  track: TrackState;
  ms: number;
  tracked: boolean;
  coin: CoinDetection | null;
  video: Size;
  results: number;
}

const f = (v: number | null | undefined, digits = 2) => (v === null || v === undefined || !Number.isFinite(v) ? "–" : v.toFixed(digits));

function download(name: string, data: unknown) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 1)], { type: "application/json" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

export function DiagnosticsPanel({
  state,
  readout,
  diag,
  meta,
}: {
  state: SimState;
  readout: LiveReadout | null;
  diag: Diagnostics;
  meta: MutableRefObject<Record<string, unknown>>;
}) {
  const [open, setOpen] = useState(false); // collapsed: the tester sees the screen as the customer would
  const [marker, setMarker] = useState(0);
  const [, refresh] = useState(0);
  const t = readout?.track;
  const c = readout?.coin;
  const m = diag.milestones;
  const startups = readStartups().length;

  return (
    <div className="diag" data-open={open}>
      <button type="button" className="diag-toggle" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
        Diagnostics {open ? "–" : "+"}
      </button>
      {open && (
        <div className="diag-body">
          <p>
            phase <b>{state.phase}</b>
            {state.issue ? ` · ${state.issue}` : ""}
          </p>
          <p>
            video {readout ? `${readout.video.width}×${readout.video.height}` : "–"} · results {readout?.results ?? 0}
          </p>
          <p>
            coin {c ? (c.accepted ? "accepted" : c.found ? "rejected" : "none") : "–"} {readout?.tracked ? "(tracked)" : "(full)"} · conf {f(c?.confidence)} · {f(readout?.ms, 0)} ms
          </p>
          {c && !c.accepted && c.reasons.length > 0 && <p>reasons {c.reasons.join(", ")}</p>}
          <p>
            tilt {f(t?.tiltDeg, 1)}° {t?.level ? "level" : "not level"} · speed {f(t?.speed, 2)} d/s
          </p>
          <p>
            offset {f(t?.inputs.offsetX, 3)}, {f(t?.inputs.offsetY, 3)} · distance {f(t?.inputs.distance, 3)}
          </p>
          <p>
            pose {t?.inputs.poseKnown ? "known" : "unknown"} · reference {t?.validReference ? "valid" : "not valid"}
          </p>
          <p>
            ms: camera {f(m.camera_ready, 0)} · tools {f(m.tools_ready, 0)} · candidate {f(m.first_candidate, 0)} · rim {f(m.first_supported_rim, 0)} · valid{" "}
            {f(m.valid_reference, 0)} · aligned {f(m.first_aligned, 0)}
          </p>
          <div className="diag-actions">
            <button type="button" onClick={() => setMarker(diag.mark())}>
              Mark {marker > 0 ? `(${marker})` : ""}
            </button>
            <button type="button" onClick={() => diag.download(meta.current)}>
              Run report
            </button>
            <button type="button" onClick={() => download(`m1c-startups-${new Date().toISOString().replace(/[:.]/g, "-")}.json`, { kind: "millimesh-m1c-startups", startups: readStartups() })}>
              Startups ({startups})
            </button>
            <button
              type="button"
              onClick={() => {
                if (window.confirm("Clear the startup log on this device?")) {
                  clearStartups();
                  refresh((n) => n + 1);
                }
              }}
            >
              Clear
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
