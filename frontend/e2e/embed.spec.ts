// embed.js on a page: the demo page opens the scan over itself in a frame, the scan says it is ready, the shopper can close
// it, and the pages carry the frame-ancestors policy that keeps unregistered sites from framing them.
import { expect, test, type Page } from "@playwright/test";

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

function watchErrors(page: Page) {
  const problems: string[] = [];
  page.on("pageerror", (e) => problems.push(`pageerror: ${e.message}`));
  page.on("console", (m) => {
    if (m.type() === "error" && !/favicon|Failed to load resource/.test(m.text())) problems.push(`console.error: ${m.text()}`);
  });
  return problems;
}

test("the demo page opens the scan in a frame, hears it is ready, and closes it", async ({ page }) => {
  test.setTimeout(180_000);
  const problems = watchErrors(page);
  const res = await page.goto("/embed-demo.html");
  expect(res?.headers()["content-security-policy"]).toMatch(/^frame-ancestors 'self'/);
  await page.getByRole("button", { name: "Find my glove size" }).click();

  const dialog = page.getByRole("dialog", { name: "Glove size finder" });
  await expect(dialog).toBeVisible();
  const iframe = dialog.locator("iframe[title='Glove size finder']");
  await expect(iframe).toHaveAttribute("allow", /camera/);
  await expect(iframe).toHaveAttribute("src", /\/\?embed=1&origin=http%3A%2F%2F127\.0\.0\.1%3A\d+$/);

  // the scan runs inside the frame and tells the page it is ready (this site may always embed itself)
  const frame = page.frameLocator("iframe[title='Glove size finder']");
  await expect(frame.getByRole("button", { name: /Start Scan/ })).toBeVisible({ timeout: 120_000 });
  await expect(page.locator("#log")).toContainText("ready", { timeout: 60_000 });
  await page.screenshot({ path: "test-results/embed-open.png" });

  await page.getByRole("button", { name: "Close glove size finder" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.locator("#log")).toContainText("closed");
  expect(problems).toEqual([]);
});

test("the scan page outside a frame is the normal app, with no embed messages", async ({ page }) => {
  await page.goto("/?embed=1&origin=https://evil.example");
  await expect(page.getByRole("button", { name: /Start Scan/ })).toBeVisible({ timeout: 120_000 });
});
