// The approved MilliMesh interface on the live engine (m1c.html): Chrome's fake camera plays synthetic coin videos
// through the real camera -> OpenCV.js coin worker -> engine inputs -> approved interface path. Each case is a
// picture whose coin is placed so the expected guidance is known in advance. These are synthetic checks of the
// software path only: they say nothing about a physical iPhone, which is what Milestone 1C has to establish.
import { chromium, expect, test, type Browser, type Page } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = fileURLToPath(new URL(".", import.meta.url));
const MEDIA = resolve(__dirname, ".media", "m1c");
const BACKEND = resolve(__dirname, "../../backend");
const PYTHON =
  process.env.GLOVESIZE_PYTHON ?? resolve(BACKEND, process.platform === "win32" ? ".venv/Scripts/python.exe" : ".venv/bin/python");

// A phone-sized page and a portrait camera, as on an iPhone held upright.
const VIEWPORT = { width: 390, height: 844 };
const VIDEO = { width: 720, height: 1280 };
const QUARTER_MM = 24.26;
// The design's ideal coin size: COIN_SCALE (0.39 % of the camera width per mm) at the target's base zoom (1.18).
const idealCoinBoxPx = (boxWidth: number) => ((QUARTER_MM * 0.39) / 100) * boxWidth * 1.18;

function collectErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  return errors;
}

function makeVideo(name: string, opts: { center: [number, number]; diameter: number; tilt?: number }): string {
  mkdirSync(MEDIA, { recursive: true });
  const out = resolve(MEDIA, `${name}.y4m`);
  const args = ["-m", "scripts.make_fake_camera_video", out, "--frames", "20", "--size", String(VIDEO.width), String(VIDEO.height)];
  args.push("--center", String(opts.center[0]), String(opts.center[1]), "--diameter", opts.diameter.toFixed(2));
  if (opts.tilt) args.push("--tilt", String(opts.tilt));
  execFileSync(PYTHON, args, { cwd: BACKEND, stdio: "ignore" });
  return out;
}

async function launchWith(video: string): Promise<Browser> {
  return chromium.launch({
    channel: process.env.E2E_CHANNEL ?? "chrome",
    headless: true,
    args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream", `--use-file-for-fake-video-capture=${video}`],
  });
}

/** Welcome -> coin (the quarter is chosen first) -> fixture set-up -> camera. */
async function toCamera(page: Page): Promise<void> {
  await page.goto("/m1c.html?diag");
  await expect(page.getByText("Private test · positioning only")).toBeVisible();
  await page.getByRole("button", { name: "Start scan" }).click();
  await expect(page.getByRole("heading", { name: "Select your coin" })).toBeVisible();
  await expect(page.getByRole("radio", { name: /Quarter/ })).toHaveAttribute("aria-checked", "true");
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("heading", { name: "Set up the fixture" })).toBeVisible();
  await page.getByRole("button", { name: "Start camera" }).click();
  await expect(page.getByTestId("camera")).toBeVisible();
  // The tester's diagnostics start collapsed; open them to read the engine's numbers.
  await page.getByRole("button", { name: /Diagnostics/ }).click();
}

/** The camera box's size in CSS pixels, and how a portrait camera picture is scaled into it (object-fit: cover). */
async function cameraBox(page: Page) {
  const box = await page.locator(".camera-stack").evaluate((el) => ({ width: el.clientWidth, height: el.clientHeight }));
  const scale = Math.max(box.width / VIDEO.width, box.height / VIDEO.height);
  return { box, scale };
}

/** The camera box at this page size, measured once from the page itself. */
let measured: Awaited<ReturnType<typeof cameraBox>> | null = null;
async function measure(baseURL: string): Promise<NonNullable<typeof measured>> {
  if (measured) return measured;
  const browser = await launchWith(makeVideo("measure", { center: [-400, -400], diameter: 60 }));
  try {
    const context = await browser.newContext({ baseURL, viewport: VIEWPORT, permissions: ["camera"] });
    const page = await context.newPage();
    await toCamera(page);
    measured = await cameraBox(page);
    return measured;
  } finally {
    await browser.close();
  }
}

async function runCase(baseURL: string, video: string, check: (page: Page, errors: string[]) => Promise<void>): Promise<void> {
  const browser = await launchWith(video);
  try {
    const context = await browser.newContext({ baseURL, viewport: VIEWPORT, permissions: ["camera"] });
    const page = await context.newPage();
    const errors = collectErrors(page);
    const sent: string[] = [];
    page.on("request", (r) => {
      if (r.method() !== "GET") sent.push(`${r.method()} ${r.url()}`);
    });
    await toCamera(page);
    await check(page, errors);
    expect(sent, "the positioning test sends nothing").toEqual([]);
    expect(errors).toEqual([]);
  } finally {
    await browser.close();
  }
}

const instruction = (page: Page) => page.getByTestId("instruction");

test.describe("MilliMesh positioning test on the live engine (synthetic camera)", () => {
  test.use({ viewport: VIEWPORT });

  test("a centred coin of the ideal size is recognised, aligned and confirmed, and stays confirmed", async ({ baseURL }) => {
    const { box, scale } = await measure(baseURL!);
    const diameter = idealCoinBoxPx(box.width) / scale;
    await runCase(baseURL!, makeVideo("aligned", { center: [VIDEO.width / 2, VIDEO.height / 2], diameter }), async (page) => {
      await expect(instruction(page)).toHaveText("Aligned. Hold still.");
      await expect(page.getByTestId("fit-target")).toHaveAttribute("data-state", "confirmed");
      await expect(page.locator('.fit-edge[data-lit="true"]')).toHaveCount(4);
      // Positioning only: it never moves on to capturing the surface.
      await page.waitForTimeout(4000);
      await expect(instruction(page)).toHaveText("Aligned. Hold still.");
      await expect(page.getByText(/coin accepted/)).toBeVisible();
      await page.screenshot({ path: "test-results/m1c-aligned.png" });
    });
  });

  test("a coin off to the left asks to slide left, and never confirms", async ({ baseURL }) => {
    const { box, scale } = await measure(baseURL!);
    const diameter = idealCoinBoxPx(box.width) / scale;
    const left = VIDEO.width / 2 - (0.15 * box.width) / scale;
    await runCase(baseURL!, makeVideo("left", { center: [left, VIDEO.height / 2], diameter }), async (page) => {
      await expect(instruction(page)).toHaveText("Slide left");
      await expect(page.getByTestId("fit-target")).toHaveAttribute("data-state", "guide");
      await page.waitForTimeout(2000);
      await expect(instruction(page)).toHaveText("Slide left");
      await page.screenshot({ path: "test-results/m1c-slide-left.png" });
    });
  });

  test("a coin that looks too large asks to move farther away", async ({ baseURL }) => {
    const { box, scale } = await measure(baseURL!);
    const diameter = (1.5 * idealCoinBoxPx(box.width)) / scale;
    await runCase(baseURL!, makeVideo("close", { center: [VIDEO.width / 2, VIDEO.height / 2], diameter }), async (page) => {
      await expect(instruction(page)).toHaveText("Move farther away");
      await expect(page.getByText("Raise your phone away from the coin.")).toBeVisible();
    });
  });

  test("a tilted coin gives no invented direction and never confirms", async ({ baseURL }) => {
    const { box, scale } = await measure(baseURL!);
    const diameter = idealCoinBoxPx(box.width) / scale;
    await runCase(baseURL!, makeVideo("tilted", { center: [VIDEO.width / 2, VIDEO.height / 2], diameter, tilt: 30 }), async (page) => {
      await expect(instruction(page)).toHaveText("Reposition your phone");
      await expect(page.getByText("Hold it flat above the coin.")).toBeVisible();
      await page.waitForTimeout(2000);
      await expect(instruction(page)).not.toHaveText(/Aligned|Tilt/);
      await expect(page.locator('.fit-edge[data-lit="true"]')).toHaveCount(0);
    });
  });

  test("with no coin in view it keeps asking for the coin, whatever coin-like shapes the background has", async ({ baseURL }) => {
    await runCase(baseURL!, makeVideo("empty", { center: [-400, -400], diameter: 60 }), async (page) => {
      // The detector is running (it may reject creases in the background as candidates)...
      await expect(page.getByText(/results \d{2,}/)).toBeVisible();
      // ...and none of that is reported as a problem with a coin.
      await expect(instruction(page)).toHaveText("Place the coin");
      await page.waitForTimeout(2000);
      await expect(instruction(page)).toHaveText("Place the coin");
      await expect(page.getByTestId("fit-target")).toHaveAttribute("data-state", "hidden");
    });
  });
});
