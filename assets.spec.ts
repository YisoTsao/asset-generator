import { test, expect } from "@playwright/test";
import { props, names } from "./src/schema";
test("asset variants", async ({ page }) => {
  test.setTimeout(180000);
  page.on("pageerror", (e) => {
    throw e;
  });
  await page.goto("/");
  for (const type of [...props, "car", "human"]) {
    await page.getByRole("button", { name: names[type], exact: true }).click();
    for (const seed of [11, 22, 33]) {
      const field = page.getByLabel("隨機種子數值");
      await field.fill(String(seed));
      await field.press("Enter");
      if (type === "human")
        await page
          .getByLabel("姿勢")
          .selectOption(seed === 11 ? "walk" : seed === 22 ? "wave" : "sit");
      await expect(page.locator("#status")).toContainText("PASS");
      await expect(field).toHaveValue(String(seed));
      await page.evaluate(
        () =>
          new Promise((r) =>
            requestAnimationFrame(() => requestAnimationFrame(r)),
          ),
      );
      console.log(type, seed, await page.locator("#status").textContent());
      await page.screenshot({
        path: "evidence/m4-" + type + "-" + seed + ".png",
      });
    }
  }
});
