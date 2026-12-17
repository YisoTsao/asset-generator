import { test, expect } from "@playwright/test";
import { PerspectiveCamera, Vector3 } from "three";
import { generateMap, initialMap } from "./src/map";
test("map gates, selection and regeneration", async ({ page }) => {
  test.setTimeout(90000);
  page.on("pageerror", (error) => {
    throw error;
  });
  await page.goto("/");
  await page.getByRole("button", { name: "地圖生成" }).click();
  for (const seed of [1001, 1002, 1003]) {
    if (seed !== 1001) await page.getByText("下一個種子").click();
    const world = generateMap({ ...initialMap, seed });
    await expect(
      page.getByText("雜湊 " + world.digest, { exact: false }),
    ).toBeVisible();
    await expect(page.locator("#status")).toContainText("PASS");
    await expect(page.locator("#mapFps")).toContainText("FPS", {
      timeout: 15000,
    });
    console.log(
      seed,
      world.digest,
      world.width,
      world.error,
      world.flatness,
      await page.locator("footer").innerText(),
    );
    if (seed === 1001) {
      const canvas = page.locator("canvas");
      const rect = (await canvas.boundingBox())!;
      const camera = new PerspectiveCamera(
        38,
        rect.width / rect.height,
        0.2,
        3000,
      );
      camera.position
        .set(0.32, 1.52, 1.05)
        .multiplyScalar(240 / Math.min(1, camera.aspect));
      camera.lookAt(0, 0, 0);
      camera.updateMatrixWorld();
      const tree = world.objects.find(
        (o) => o.subtype === "tree" && o.transform.scale > 1.1,
      )!;
      const t = tree.transform;
      const pos = new Vector3(
        t.x - 120,
        t.z + 4.6 * t.scale,
        120 - t.y,
      ).project(camera);
      await canvas.click({
        position: {
          x: ((pos.x + 1) * rect.width) / 2,
          y: ((1 - pos.y) * rect.height) / 2,
        },
      });
      await expect(page.getByTestId("selection")).toContainText(tree.id);
      await page.keyboard.press("Escape");
    }
    await page.screenshot({ path: "evidence/map-" + seed + ".png" });
  }
  await page.getByLabel("淺灘數").fill("0");
  await page.getByText("套用並生成").click();
  await expect(page.locator("#status")).toContainText("FAIL · 出生連通");
  await page.screenshot({ path: "evidence/map-fail.png" });
});
