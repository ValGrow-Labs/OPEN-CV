// Embedded scan: the app opened by embed.js (frontend/public/embed.js) inside a shop's page, in an iframe or a popup. It
// tells that page when it is ready, hands it the result when a scan is accepted, and asks to be closed. Messages go only to
// the shop's own origin, and only when that origin is registered (embed_origins in /api/config, GLOVESIZE_EMBED_ORIGINS on
// the server); the server's frame-ancestors policy keeps every other site from framing the page at all.
import type { Measurement, PublicConfig, ScanResponse } from "../api/types";

export interface EmbedContext {
  /** The shop page's origin: the only place messages are sent. */
  origin: string;
  /** Opened in an iframe (the usual case) or a popup window (the fallback for browsers that refuse a camera in a frame). */
  mode: "frame" | "popup";
}

const normalise = (o: string): string | null => {
  try {
    const u = new URL(o);
    return u.protocol === "https:" || u.protocol === "http:" ? u.origin.toLowerCase() : null;
  } catch {
    return null;
  }
};

/** The embed context from the page address (`?embed=1&origin=<shop origin>`), or null when the page is not embedded, or is
 *  embedded by a site that is not registered. */
export function readEmbed(
  search: string,
  config: Pick<PublicConfig, "embed_origins">,
  selfOrigin: string,
  host: { framed: boolean; opened: boolean },
): EmbedContext | null {
  const q = new URLSearchParams(search);
  if (q.get("embed") !== "1") return null;
  const origin = normalise(q.get("origin") ?? "");
  if (!origin) return null;
  const allowed = new Set([normalise(selfOrigin), ...(config.embed_origins ?? []).map(normalise)].filter(Boolean));
  if (!allowed.has(origin)) return null;
  if (host.framed) return { origin, mode: "frame" };
  if (host.opened) return { origin, mode: "popup" };
  return null;
}

export interface EmbedValue {
  value_mm: number;
  /** One standard uncertainty (1 sigma), mm. */
  uncertainty_mm: number | null;
  status: string;
}

export interface EmbedFinger {
  /** Knuckle (joint centre) to tip, the camera's joint chain. */
  knuckle_to_tip: EmbedValue | null;
  /** Base crease to tip, an estimate from the knuckle-to-tip chain (the glove-industry definition). */
  crease_to_tip: EmbedValue | null;
}

/** What the shop page receives when a scan is accepted: numbers only, no picture. */
export interface EmbedResult {
  version: 1;
  /** True while the method is an unvalidated prototype; the shop must not present the values as exact. */
  unvalidated: boolean;
  notice: string;
  size: {
    status: string;
    size: string | null;
    alternative_size: string | null;
    closest_size: string | null;
    confidence: string | null;
    chart_id: string;
    /** True when the size comes from a demonstration chart, not the manufacturer's own: show it as an example only. */
    is_demo_chart: boolean;
    disclaimer: string | null;
  } | null;
  hand: { length: EmbedValue | null; knuckle_width: EmbedValue | null };
  fingers: Record<"thumb" | "index" | "middle" | "ring" | "little", EmbedFinger>;
}

const FINGERS = ["thumb", "index", "middle", "ring", "little"] as const;
const round1 = (v: number) => Math.round(v * 10) / 10;

function value(m: Measurement | undefined): EmbedValue | null {
  if (!m || m.value_mm == null || m.status === "not_measured" || m.status === "invalid") return null;
  return { value_mm: round1(m.value_mm), uncertainty_mm: m.uncertainty_mm == null ? null : round1(m.uncertainty_mm), status: m.status };
}

function crease(m: Measurement | undefined): EmbedValue | null {
  if (!m || m.crease_to_tip_mm == null || m.crease_status === "invalid") return null;
  return {
    value_mm: round1(m.crease_to_tip_mm),
    uncertainty_mm: m.crease_uncertainty_mm == null ? null : round1(m.crease_uncertainty_mm),
    status: m.crease_status ?? m.status,
  };
}

/** The result for the shop page, from an accepted scan. */
export function embedResult(r: ScanResponse, unvalidated: boolean): EmbedResult {
  const by = (key: string) => r.measurements.find((m) => m.key === key);
  const rec = r.recommendation;
  const fingers = {} as EmbedResult["fingers"];
  for (const f of FINGERS) fingers[f] = { knuckle_to_tip: value(by(`${f}_length_mm`)), crease_to_tip: crease(by(`${f}_length_mm`)) };
  return {
    version: 1,
    unvalidated,
    notice: unvalidated
      ? "Camera-based estimate from an unvalidated prototype. Not a guarantee of fit."
      : "Camera-based estimate. Not a guarantee of fit.",
    size: rec
      ? {
          status: rec.status,
          size: rec.size,
          alternative_size: rec.alternative_size,
          closest_size: rec.closest_size ?? null,
          confidence: rec.confidence_level,
          chart_id: rec.chart_id,
          is_demo_chart: rec.is_demo_chart,
          disclaimer: rec.disclaimer,
        }
      : null,
    hand: { length: value(by("hand_length_mm")), knuckle_width: value(by("mcp_span_mm")) },
    fingers,
  };
}

export type EmbedMessage =
  | { type: "glovesize:ready" }
  | { type: "glovesize:result"; result: EmbedResult }
  | { type: "glovesize:close" };

/** Send a message to the shop page, and only to its registered origin. */
export function postToHost(ctx: EmbedContext, message: EmbedMessage, win: Window = window): void {
  const target = ctx.mode === "frame" ? win.parent : win.opener;
  if (!target || target === win) return;
  try {
    target.postMessage({ source: "glovesize", ...message }, ctx.origin);
  } catch {
    /* the shop page has gone away: nothing to tell */
  }
}
