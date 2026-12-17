import { test, expect } from "@playwright/test";
test("brush workflow", async ({ page }) => {
  test.setTimeout(90000);
  page.on("pageerror", (e) => {
    throw e;
  });
  await page.goto("/");
  await page.getByText("地圖生成", { exact: true }).click();
  await page.getByRole("button", { name: "筆刷" }).click();
  const canvas = page.locator("canvas");
  const rect = (await canvas.boundingBox())!;
  const draw = async () => {
    await page.mouse.move(
      rect.x + rect.width * 0.3,
      rect.y + rect.height * 0.45,
    );
    await page.mouse.down();
    await page.mouse.move(
      rect.x + rect.width * 0.37,
      rect.y + rect.height * 0.49,
      { steps: 6 },
    );
    await page.mouse.up();
    await expect(page.locator("#mapFps")).toContainText("FPS", {
      timeout: 15000,
    });
  };
  await draw();
  await expect(page.locator("#status")).not.toContainText("400 物件");
  await page.getByLabel("生態切換").selectOption("desert");
  await page.getByLabel("類型").selectOption("raise");
  await draw();
  await page.screenshot({ path: "evidence/m35-brush.png" });
  for (let i = 0; i < 3; i++)
    await page.getByRole("button", { name: "復原" }).click();
  await expect(page.locator("#status")).toContainText("400 物件");
  await expect(page.getByRole("button", { name: "復原" })).toBeDisabled();
});
