// What a Milestone 1C test run records: when each startup step finished, every coin-detector result (numbers only,
// never pixels), every change of scan phase, and markers the tester adds. Downloaded as one JSON report per run.
// Times are milliseconds since the scan started (the camera was asked for).

export interface DiagRecord {
  /** Frame grabbed, ms since start. */
  t: number;
  /** Detector time for this frame (grab to result), ms. */
  ms: number;
  tracked: boolean;
  found: boolean;
  accepted: boolean;
  confidence: number;
  reasons: string[];
  /** Coin centre and ellipse in full-video pixels (when found). */
  cx?: number;
  cy?: number;
  major?: number;
  minor?: number;
  angle?: number;
  brightness: number | null;
}

export interface DiagEvent {
  t: number;
  type: string;
  detail?: unknown;
}

/** Firsts the protocol times (ms since start), each recorded once. */
export type Milestone = "camera_ready" | "tools_ready" | "first_candidate" | "first_supported_rim" | "valid_reference" | "first_aligned";

const MAX_RECORDS = 20000;

export interface Stats {
  n: number;
  median: number | null;
  p95: number | null;
  max: number | null;
}

/** Nearest-rank statistics (the protocol's rule). */
export function stats(values: number[]): Stats {
  if (values.length === 0) return { n: 0, median: null, p95: null, max: null };
  const sorted = [...values].sort((a, b) => a - b);
  const rank = (q: number) => sorted[Math.min(sorted.length - 1, Math.max(0, Math.ceil(q * sorted.length) - 1))];
  return { n: sorted.length, median: rank(0.5), p95: rank(0.95), max: sorted[sorted.length - 1] };
}

export class Diagnostics {
  private t0 = performance.now();
  readonly events: DiagEvent[] = [];
  readonly records: DiagRecord[] = [];
  readonly milestones: Partial<Record<Milestone, number>> = {};
  private markers = 0;
  droppedRecords = 0;

  /** Start a new run: everything recorded so far is cleared. */
  reset(): void {
    this.t0 = performance.now();
    this.events.length = 0;
    this.records.length = 0;
    for (const k of Object.keys(this.milestones) as Milestone[]) delete this.milestones[k];
    this.markers = 0;
    this.droppedRecords = 0;
  }

  /** ms since start for a performance.now() time. */
  since(at: number = performance.now()): number {
    return Math.round((at - this.t0) * 10) / 10;
  }

  event(type: string, detail?: unknown): void {
    this.events.push({ t: this.since(), type, detail });
  }

  milestone(m: Milestone): void {
    if (this.milestones[m] === undefined) {
      this.milestones[m] = this.since();
      this.event(m);
    }
  }

  /** A milestone measured elsewhere, given as ms since start. */
  milestoneAt(m: Milestone, ms: number): void {
    if (this.milestones[m] === undefined) {
      this.milestones[m] = Math.round(ms * 10) / 10;
      this.events.push({ t: this.milestones[m]!, type: m });
    }
  }

  /** A numbered marker the tester adds (for example at the start of each protocol step). */
  mark(): number {
    this.markers += 1;
    this.event("marker", { n: this.markers });
    return this.markers;
  }

  record(r: DiagRecord): void {
    if (this.records.length >= MAX_RECORDS) {
      this.droppedRecords += 1;
      return;
    }
    this.records.push(r);
  }

  summary() {
    const n = this.records.length;
    const accepted = this.records.filter((r) => r.accepted).length;
    const found = this.records.filter((r) => r.found).length;
    const tracked = this.records.filter((r) => r.tracked);
    const full = this.records.filter((r) => !r.tracked);
    return {
      results: n,
      found,
      accepted,
      acceptRate: n ? accepted / n : null,
      detectorMs: stats(this.records.map((r) => r.ms)),
      trackedMs: stats(tracked.map((r) => r.ms)),
      fullSearchMs: stats(full.map((r) => r.ms)),
      droppedRecords: this.droppedRecords,
    };
  }

  report(meta: Record<string, unknown>) {
    return {
      kind: "millimesh-m1c-run",
      version: 1,
      createdAt: new Date().toISOString(),
      note: "Physical test diagnostics. Numbers only: no images are recorded. Times are ms since the scan started.",
      ...meta,
      milestones: this.milestones,
      summary: this.summary(),
      events: this.events,
      records: this.records,
    };
  }

  download(meta: Record<string, unknown>): void {
    const blob = new Blob([JSON.stringify(this.report(meta), null, 1)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `m1c-run-${new Date().toISOString().replace(/[:.]/g, "-")}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  }
}
