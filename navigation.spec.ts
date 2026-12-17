import { test, expect } from "@playwright/test";
import { generateMap, initialMap } from "./src/map";
import { styleParams, looks } from "./src/styles";
import { registry } from "./src/generator";
import { defaults } from "./src/schema";

test("style changes both shape and palette", async ({ page }) => {
  test.setTimeout(90000);
  page.on("pageerror", (e) => {
    throw e;
  });
  await page.goto("/");
  const params = defaults(registry.house.params);
  for (const [i, look] of looks.entries()) {
    const styled = styleParams("house", params, i);
    await page.getByRole("button", { name: look }).click();
    await expect(page.getByLabel("屋頂形式")).toHaveValue(
      String(styled.roofType),
    );
    await expect(page.getByLabel("牆面", { exact: true })).toHaveValue(
      styled.palette.wall,
    );
    await expect(
      page.getByRole("slider", { name: "窗列", exact: true }),
    ).toHaveValue(String(styled.windowCols));
    await expect(page.locator("#status")).toContainText("PASS");
    await page.screenshot({ path: "evidence/m6-look-" + i + ".png" });
  }
});

test("500 objects, minimap bridge, walk and fly", async ({ page }) => {
  test.setTimeout(150000);
  page.on("pageerror", (e) => {
    throw e;
  });
  const click = (name: string) =>
    page.getByRole("button", { name, exact: true }).click();
  await page.goto("/");
  await click("地圖生成");
  const density = 0.75;
  const seed = 1005;
  console.log("seed", seed);
  await page.getByLabel("種子", { exact: true }).fill(String(seed));
  await page.getByLabel("樹木密度").fill(String(density));
  await click("套用並生成");
  await expect(page.locator("#status")).toContainText("500 物件");
  await click("效能");
  const meter = page.locator("#performance");
  await expect(meter).toContainText("500 物件", { timeout: 15000 });
  console.log(
    "density",
    density,
    await page.locator("canvas").evaluate((el) => {
      const gl = el.getContext("webgl2")!;
      const ext = gl.getExtension("WEBGL_debug_renderer_info");
      return [
        ext && gl.getParameter(ext.UNMASKED_RENDERER_WEBGL),
        el.width,
        el.height,
      ];
    }),
  );
  await click("檔案與匯出");
  await page.getByLabel("陰影", { exact: true }).check();
  await click("關閉");
  for (const q of ["2", "0", "1"]) {
    await page.getByLabel("畫質").selectOption(q);
    await page.waitForTimeout(2300);
    console.log("quality", q, await meter.innerText());
  }
  await page.screenshot({ path: "evidence/m6-performance.png" });
  await page.keyboard.press("1");
  await page.waitForTimeout(600);
  const map = page.locator(".mini");
  const box = (await map.boundingBox())!;
  const cursor = page.locator("#mapCursor");
  const read = async () =>
    String(await cursor.getAttribute("data-position"))
      .split(",")
      .map(Number);
  const jump = async (x: number, y: number) =>
    map.click({
      position: { x: (box.width * x) / 240, y: box.height * (1 - y / 240) },
    });
  const ford = generateMap({ ...initialMap, seed: seed! }).terrain.fords[0];
  await jump(ford.x, ford.y);
  await page.waitForTimeout(500);
  const bridge = await read();
  expect(Math.abs(bridge[0] + 120 - ford.x)).toBeLessThan(3);
  expect(Math.abs(120 - bridge[2] - ford.y)).toBeLessThan(3);
  await page.screenshot({ path: "evidence/m6-bridge.png" });
  await click("漫遊");
  await page.keyboard.down("w");
  await page.waitForTimeout(900);
  await page.keyboard.up("w");
  await page.screenshot({ path: "evidence/m6-walk.png" });
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "自由 3" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await click("筆刷");
  await click("生成村莊");
  await expect(page.locator("#mapFps")).toContainText("FPS", {
    timeout: 15000,
  });
  await page.keyboard.press("Escape");
  await page.getByLabel("風格預設").selectOption("0");
  await expect(page.locator("#mapFps")).toContainText("FPS", {
    timeout: 15000,
  });
  await page.keyboard.press("1");
  await page.waitForTimeout(550);
  await jump(146, 120);
  await click("飛行");
  const canvas = page.locator("canvas");
  const rect = (await canvas.boundingBox())!;
  await page.mouse.move(rect.x + 414, rect.y + 180);
  await page.mouse.down();
  await page.mouse.move(rect.x + 100, rect.y + 211, { steps: 6 });
  await page.mouse.up();
  await page.keyboard.down("e");
  await page.waitForTimeout(120);
  await page.keyboard.up("e");
  for (const [i, x] of [146, 118, 90, 65].entries()) {
    if (i) {
      await page.keyboard.down("w");
      await expect
        .poll(async () => (await read())[0] + 120, { timeout: 10000 })
        .toBeLessThanOrEqual(x);
      await page.keyboard.up("w");
    }
    console.log("flight", i, await read());
    await page.screenshot({ path: "evidence/m6-flight-" + i + ".png" });
  }
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "自由 3" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
});
