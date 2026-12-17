import { test, expect } from "@playwright/test";
test("orbit", async ({ page }) => {
  page.on("pageerror", (e) => {
    throw e;
  });
  await page.goto("/");
  await expect(page.locator("#fps")).toContainText("FPS", { timeout: 20000 });
  const canvas = page.locator("canvas");
  const before = await canvas.screenshot();
  await page.mouse.move(400, 400);
  await page.mouse.down();
  await page.mouse.move(560, 460, { steps: 6 });
  await page.mouse.up();
  expect(await canvas.screenshot()).not.toEqual(before);
  console.log(await page.locator("footer").innerText());
  await page.screenshot({ path: "evidence/orbit.png" });
});
test("generator", async ({ page }) => {
  test.setTimeout(120000);
  await page.goto("/");
  const status = page.locator("#status");
  await expect(status).toContainText("PASS");
  const canvas = page.locator("canvas");
  const initial = await canvas.screenshot();
  await page.reload();
  await expect(status).toContainText("PASS");
  expect((await canvas.screenshot()).equals(initial)).toBe(true);
  const slider = page.getByRole("slider", { name: "樓層", exact: true });
  await slider.press("ArrowRight");
  await expect(slider).toHaveValue("3");
  expect((await canvas.screenshot()).equals(initial)).toBe(false);
  const gable = await canvas.screenshot();
  await page.locator("select").selectOption("hip");
  expect((await canvas.screenshot()).equals(gable)).toBe(false);
  await page.screenshot({ path: "evidence/house.png" });
  for (const [i, name] of [
    "住宅",
    "闊葉樹",
    "松樹",
    "水晶",
    "蘑菇",
    "草叢",
    "灌木",
    "花叢",
  ].entries()) {
    await page.getByRole("button", { name }).click();
    const input = page.getByRole("slider", {
      name: i === 0 ? "樓層" : i < 3 || i === 6 ? "樹冠數" : "莖數",
      exact: true,
    });
    if (i === 1) {
      const before = await canvas.screenshot();
      await input.press("ArrowRight");
      expect((await canvas.screenshot()).equals(before)).toBe(false);
      await page.screenshot({ path: "evidence/tree.png" });
    }
    const times = await input.evaluate((el) => {
      const slider = el as HTMLInputElement;
      const set = Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        "value",
      )!.set!;
      return Array.from({ length: 40 }, (_, index) => {
        set.call(slider, index % 2 ? slider.max : slider.min);
        slider.dispatchEvent(new Event("input", { bubbles: true }));
        return Number(
          document.querySelector<HTMLElement>("#status")!.dataset.ms,
        );
      }).sort((a, b) => a - b);
    });
    console.log(
      name,
      await page.locator("footer").innerText(),
      "p95",
      times[37],
      "max",
      times[39],
    );
    expect.soft(times[39]).toBeLessThan(16);
  }
  await page.getByLabel("三角面上限數值").fill("1");
  await page.getByLabel("三角面上限數值").press("Enter");
  await expect(status).toContainText("FAIL");
  await page.screenshot({ path: "evidence/gate.png" });
});
