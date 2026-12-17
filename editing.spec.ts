import { test, expect } from "@playwright/test";
test("place, change floors, drag, undo, delete", async ({ page }) => {
  test.setTimeout(90000);
  page.on("pageerror", (e) => {
    throw e;
  });
  await page.goto("/");
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await button("地圖生成").click();
  await expect(page.locator("#mapFps")).toContainText("FPS", {
    timeout: 15000,
  });
  const canvas = page.locator("canvas");
  const rect = (await canvas.boundingBox())!;
  const x = rect.x + rect.width * 0.39,
    y = rect.y + rect.height * 0.56;
  const transform = page.getByTestId("transform");
  const shot = async (name: string) => {
    await page.evaluate(
      () =>
        new Promise((r) =>
          requestAnimationFrame(() => requestAnimationFrame(r)),
        ),
    );
    console.log(
      name,
      await page.locator("footer").innerText(),
      await transform.allTextContents(),
    );
    await page.screenshot({ path: "evidence/m3-" + name + ".png" });
  };
  await button("住宅").click();
  await page.mouse.move(x, y);
  await shot("preview");
  await page.mouse.click(x, y);
  await expect(page.locator("#status")).toContainText("401 物件");
  await shot("place");
  const floors = page.getByRole("slider", { name: "樓層", exact: true });
  await floors.press("ArrowRight");
  await expect(floors).toHaveValue("3");
  await shot("floors");
  const origin = await transform.innerText();
  await page.mouse.move(x, y - 7);
  await page.mouse.down();
  await page.mouse.move(x - 84, y + 60, { steps: 5 });
  await page.mouse.up();
  await expect(transform).not.toHaveText(origin);
  await shot("move");
  await button("復原").click();
  await expect(transform).toHaveText(origin);
  await expect(floors).toHaveValue("3");
  await shot("undo");
  await button("刪除").click();
  await expect(page.locator("#status")).toContainText("400 物件");
  await expect(transform).toHaveCount(0);
  await shot("delete");
  await page.keyboard.press("Control+z");
  await expect(transform).toHaveText(origin);
  await page.keyboard.press("Control+d");
  await expect(page.locator("#status")).toContainText("402 物件");
  await page.keyboard.press("Control+z");
  await page.keyboard.press("Control+y");
  await expect(page.locator("#status")).toContainText("402 物件");
  await page.keyboard.press("Control+c");
  await page.keyboard.press("Control+v");
  await expect(page.locator("#status")).toContainText("403 物件");
  await button("建築鎖定").click();
  await expect(button("住宅")).toBeDisabled();
  await button("建築鎖定").click();
  await button("建築隱藏").click();
  await expect(button("住宅")).toBeDisabled();
  await button("建築隱藏").click();
  await page.getByRole("searchbox").fill("obj_");
  await page
    .getByRole("button", { name: /住宅 obj_/ })
    .first()
    .click();
  await page
    .getByRole("button", { name: /住宅 obj_/ })
    .last()
    .click({ modifiers: ["Shift"] });
  await expect(page.getByText("已選 2 件")).toBeVisible();
  await page.keyboard.press("Delete");
  await expect(page.locator("#status")).toContainText("401 物件");
});
test("continuous placement, rectangle selection, scale and scatter editing", async ({
  page,
}) => {
  test.setTimeout(90000);
  page.on("pageerror", (e) => {
    throw e;
  });
  await page.goto("/");
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await button("地圖生成").click();
  await expect(page.locator("#mapFps")).toContainText("FPS", {
    timeout: 15000,
  });
  const canvas = page.locator("canvas");
  const rect = (await canvas.boundingBox())!;
  const x = rect.x + rect.width / 2,
    y = rect.y + rect.height / 2;
  await page.getByLabel("格線吸附").selectOption("2");
  await button("住宅").click();
  await page.keyboard.down("Shift");
  await page.mouse.click(x - 110, y);
  await page.mouse.click(x + 120, y);
  await page.keyboard.up("Shift");
  await page.keyboard.press("Escape");
  await expect(page.locator("#status")).toContainText("402 物件");
  await page.keyboard.down("Shift");
  await page.mouse.move(rect.x + 6, rect.y + 6);
  await page.mouse.down();
  await page.mouse.move(rect.x + rect.width - 6, rect.y + rect.height - 6, {
    steps: 4,
  });
  await page.mouse.up();
  await page.keyboard.up("Shift");
  await expect(page.getByText("已選 402 件")).toBeVisible();
  await page.keyboard.press("Escape");
  await page.getByRole("searchbox").fill("scatter_0");
  await page.getByRole("button", { name: /闊葉樹 scatter_0/ }).click();
  const scale = page.getByRole("slider", { name: /縮放/ });
  const initial = await scale.inputValue();
  await scale.press("ArrowRight");
  await expect(scale).not.toHaveValue(initial);
  await page.keyboard.press("e");
  await page.screenshot({ path: "evidence/m3-scatter.png" });
  await page.keyboard.press("Control+z");
  await page.keyboard.press("Control+z");
  await expect(scale).toHaveValue(initial);
});
