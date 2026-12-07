import { describe, expect, it, vi } from "vitest";
import type { Measurement, ScanResponse } from "../api/types";
import { embedResult, postToHost, readEmbed } from "./embedMode";

const SELF = "https://ocv.valgrowlabs.com";
const SHOP = "https://shop.example.com";
const cfg = { embed_origins: [SHOP] };
const framed = { framed: true, opened: false };

describe("readEmbed", () => {
  it("is not embedded without ?embed=1, or outside a frame or popup", () => {
    expect(readEmbed("", cfg, SELF, framed)).toBeNull();
    expect(readEmbed(`?origin=${SHOP}`, cfg, SELF, framed)).toBeNull();
    expect(readEmbed(`?embed=1&origin=${SHOP}`, cfg, SELF, { framed: false, opened: false })).toBeNull();
  });

  it("accepts a registered shop, in a frame or a popup", () => {
    expect(readEmbed(`?embed=1&origin=${encodeURIComponent(SHOP)}`, cfg, SELF, framed)).toEqual({ origin: SHOP, mode: "frame" });
    expect(readEmbed(`?embed=1&origin=${SHOP}`, cfg, SELF, { framed: false, opened: true })).toEqual({ origin: SHOP, mode: "popup" });
    // case and a trailing slash do not matter; this site itself is always allowed (the demo page)
    expect(readEmbed(`?embed=1&origin=HTTPS://Shop.Example.com/`, cfg, SELF, framed)?.origin).toBe(SHOP);
    expect(readEmbed(`?embed=1&origin=${SELF}`, { embed_origins: [] }, SELF, framed)?.origin).toBe(SELF);
  });

  it("refuses a site that is not registered, or an address that is not an origin", () => {
    expect(readEmbed(`?embed=1&origin=https://evil.example`, cfg, SELF, framed)).toBeNull();
    expect(readEmbed(`?embed=1&origin=https://shop.example.com.evil.example`, cfg, SELF, framed)).toBeNull();
    expect(readEmbed(`?embed=1&origin=javascript:alert(1)`, cfg, SELF, framed)).toBeNull();
    expect(readEmbed(`?embed=1&origin=*`, cfg, SELF, framed)).toBeNull();
    expect(readEmbed(`?embed=1`, cfg, SELF, framed)).toBeNull();
    expect(readEmbed(`?embed=1&origin=${SHOP}`, {}, SELF, framed)).toBeNull();
  });
});

const m = (key: string, over: Partial<Measurement> = {}): Measurement =>
  ({ key, label: key, value_mm: 80.04, uncertainty_mm: 3.26, status: "valid", ...over }) as Measurement;

function response(): ScanResponse {
  return {
    status: "accepted",
    measurements: [
      m("hand_length_mm", { value_mm: 187.26 }),
      m("mcp_span_mm", { value_mm: 82.41, status: "low_confidence" }),
      m("index_length_mm", { value_mm: 91.27, crease_to_tip_mm: 71.84, crease_uncertainty_mm: 4.06, crease_status: "low_confidence" }),
      m("thumb_length_mm", { value_mm: null, status: "not_measured" }),
      m("ring_length_mm", { status: "invalid" }),
    ],
    recommendation: {
      status: "recommended",
      size: "M",
      alternative_size: "L",
      confidence_level: "low",
      chart_id: "demo-length-v1",
      manufacturer: null,
      product_model: null,
      is_demo_chart: true,
      disclaimer: "Demo chart.",
      basis: [],
      explanation: [],
      needed_measurements: [],
      plausible_sizes: [],
      by_measurement: [],
    },
  } as unknown as ScanResponse;
}

describe("embedResult", () => {
  it("gives the size, the hand and every finger, rounded, with uncertainties and statuses", () => {
    const r = embedResult(response(), true);
    expect(r.version).toBe(1);
    expect(r.unvalidated).toBe(true);
    expect(r.notice).toMatch(/unvalidated prototype/);
    expect(r.size).toMatchObject({ size: "M", alternative_size: "L", confidence: "low", is_demo_chart: true, chart_id: "demo-length-v1" });
    expect(r.hand.length).toEqual({ value_mm: 187.3, uncertainty_mm: 3.3, status: "valid" });
    expect(r.hand.knuckle_width?.status).toBe("low_confidence");
    expect(r.fingers.index.knuckle_to_tip).toEqual({ value_mm: 91.3, uncertainty_mm: 3.3, status: "valid" });
    expect(r.fingers.index.crease_to_tip).toEqual({ value_mm: 71.8, uncertainty_mm: 4.1, status: "low_confidence" });
    // not measured, invalid or missing fingers come back as null, never as a made-up number
    expect(r.fingers.thumb).toEqual({ knuckle_to_tip: null, crease_to_tip: null });
    expect(r.fingers.ring.knuckle_to_tip).toBeNull();
    expect(r.fingers.middle).toEqual({ knuckle_to_tip: null, crease_to_tip: null });
    expect(Object.keys(r.fingers)).toEqual(["thumb", "index", "middle", "ring", "little"]);
  });

  it("has no size without a recommendation, and drops the prototype wording once validated", () => {
    const r = embedResult({ ...response(), recommendation: null }, false);
    expect(r.size).toBeNull();
    expect(r.unvalidated).toBe(false);
    expect(r.notice).not.toMatch(/prototype/);
  });

  it("carries numbers only: no picture or landmark data", () => {
    const text = JSON.stringify(embedResult(response(), true));
    expect(text).not.toMatch(/landmark|image|frame|data:/i);
  });
});

describe("postToHost", () => {
  it("posts to the parent frame, or the opener, and only to the shop's origin", () => {
    const parent = { postMessage: vi.fn() };
    const opener = { postMessage: vi.fn() };
    const win = { parent, opener } as unknown as Window;
    postToHost({ origin: SHOP, mode: "frame" }, { type: "glovesize:ready" }, win);
    expect(parent.postMessage).toHaveBeenCalledWith({ source: "glovesize", type: "glovesize:ready" }, SHOP);
    postToHost({ origin: SHOP, mode: "popup" }, { type: "glovesize:close" }, win);
    expect(opener.postMessage).toHaveBeenCalledWith({ source: "glovesize", type: "glovesize:close" }, SHOP);
  });

  it("does nothing when there is no shop page to tell", () => {
    const win = {} as Window;
    (win as unknown as { parent: Window }).parent = win;
    expect(() => postToHost({ origin: SHOP, mode: "frame" }, { type: "glovesize:ready" }, win)).not.toThrow();
    expect(() => postToHost({ origin: SHOP, mode: "popup" }, { type: "glovesize:ready" }, { opener: null } as unknown as Window)).not.toThrow();
  });
});
