// @vitest-environment jsdom
// The embedded scan hands the accepted result to the shop page, and "Use this result" asks that page to close the scan.
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ScanResponse } from "../api/types";
import { publicConfig } from "../test/fixtures";
import { MillimeshFlow } from "../millimesh/MillimeshFlow";

// The capture step needs a camera; here it is a button that finishes with an accepted (or a rejected) scan.
vi.mock("../millimesh/CaptureStep", () => ({
  CaptureStep: ({ onDone }: { onDone: (r: unknown) => void }) => (
    <div>
      <button onClick={() => onDone(capture("accepted"))}>finish accepted</button>
      <button onClick={() => onDone(capture("rejected"))}>finish rejected</button>
    </div>
  ),
}));
vi.mock("../millimesh/fitHand", async (orig) => ({ ...(await orig<object>()), fitHand: () => null }));

function capture(status: "accepted" | "rejected") {
  const response = {
    status,
    issues: [],
    measurements: [{ key: "hand_length_mm", label: "Hand length", value_mm: 186.04, uncertainty_mm: 4.2, status: "valid" }],
    recommendation: null,
    proportions: {},
    frames_received: 30,
    frames_accepted: 28,
    frame_rejection_counts: {},
    limitations: [],
  } as unknown as ScanResponse;
  return { response, mirrored: false, frames: { palm: [], side: [], back: [] }, coverage: { palm: 100, side: 100, back: 100 } };
}

const SHOP = "https://shop.example.com";
let opener: { postMessage: ReturnType<typeof vi.fn> };

beforeEach(() => {
  opener = { postMessage: vi.fn() };
  Object.defineProperty(window, "opener", { value: opener, configurable: true });
});
afterEach(() => {
  cleanup();
  Object.defineProperty(window, "opener", { value: null, configurable: true });
});

function flow(onResult = vi.fn()) {
  render(
    <MillimeshFlow
      config={publicConfig()}
      chartId="demo-length-v1"
      reference={{ object_id: "us_quarter" }}
      onChartChange={() => {}}
      onReferenceChange={() => {}}
      initialStep="capture"
      onResult={onResult}
      onCancel={() => {}}
      embed={{ origin: SHOP, mode: "popup" }}
    />,
  );
  return onResult;
}

const sent = () => opener.postMessage.mock.calls.map(([msg, origin]) => ({ type: msg.type, origin, msg }));

describe("embedded scan", () => {
  it("says it is ready, sends the accepted result to the shop only, and closes on Use this result", () => {
    flow();
    expect(sent()).toEqual([{ type: "glovesize:ready", origin: SHOP, msg: { source: "glovesize", type: "glovesize:ready" } }]);
    fireEvent.click(screen.getByRole("button", { name: "finish accepted" }));
    const result = sent().find((s) => s.type === "glovesize:result");
    expect(result?.origin).toBe(SHOP);
    expect(result?.msg.result.hand.length).toEqual({ value_mm: 186, uncertainty_mm: 4.2, status: "valid" });
    expect(result?.msg.result.unvalidated).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: /Use this result/ }));
    expect(sent().at(-1)).toMatchObject({ type: "glovesize:close", origin: SHOP });
    expect(sent().every((s) => s.origin === SHOP)).toBe(true);
  });

  it("sends nothing for a rejected scan: the shopper sees what to correct instead", () => {
    const onResult = flow();
    fireEvent.click(screen.getByRole("button", { name: "finish rejected" }));
    expect(sent().map((s) => s.type)).toEqual(["glovesize:ready"]);
    expect(onResult).toHaveBeenCalled();
  });

  it("shows no links to the operator screens inside a shop page", () => {
    render(
      <MillimeshFlow
        config={publicConfig({ validation_mode_enabled: true })}
        chartId="demo-length-v1"
        reference={{ object_id: "us_quarter" }}
        onChartChange={() => {}}
        onReferenceChange={() => {}}
        onResult={() => {}}
        onCancel={() => {}}
        embed={{ origin: SHOP, mode: "popup" }}
      />,
    );
    expect(screen.getByRole("button", { name: /Start Scan/ })).toBeTruthy();
    expect(screen.queryByRole("link", { name: /Operator calibration/ })).toBeNull();
    expect(screen.queryByRole("link", { name: /Validation/ })).toBeNull();
  });

  it("outside a shop page the results page has no Use this result button", () => {
    render(
      <MillimeshFlow
        config={publicConfig()}
        chartId="demo-length-v1"
        reference={{ object_id: "us_quarter" }}
        onChartChange={() => {}}
        onReferenceChange={() => {}}
        initialStep="capture"
        onResult={() => {}}
        onCancel={() => {}}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "finish accepted" }));
    expect(screen.queryByRole("button", { name: /Use this result/ })).toBeNull();
    expect(opener.postMessage).not.toHaveBeenCalled();
  });
});
