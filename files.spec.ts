import { test, expect } from "@playwright/test";
import { readFileSync, writeFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { unzipSync } from "three/addons/libs/fflate.module.js";
import { hash } from "./src/map";
test("v2 and exports", async ({ page, context }) => {
  test.setTimeout(180000);
  const dir = mkdtempSync(tmpdir() + "/asset-check-");
  console.log(dir);
  page.on("pageerror", (e) => {
    throw e;
  });
  const click = (name: string) =>
    page.getByRole("button", { name, exact: true }).click();
  async function download(label: string) {
    const promise = page.waitForEvent("download", { timeout: 30000 });
    await click(label);
    const d = await promise;
    const path = dir + "/" + d.suggestedFilename();
    await d.saveAs(path);
    const bytes = readFileSync(path);
    console.log(label, bytes.length);
    return bytes;
  }
  await page.goto(process.env.EDITOR_URL ?? "/");
  await click("地圖生成");
  await click("住宅");
  await page.locator("canvas").click({ position: { x: 320, y: 360 } });
  await expect(page.locator("#status")).toContainText("401 物件");
  await click("檔案與匯出");
  await page.getByLabel("天氣").selectOption("snow");
  const data = await download("下載 map.json");
  await page.evaluate(() => {
    let value = "";
    Object.defineProperty(navigator, "clipboard", {value: {
      writeText: async (text:string) => {value = text},
      readText: async () => value
    }});
  });
  await click("複製 JSON");
  await expect(page.locator("footer")).toContainText("已複製 JSON");
  expect(
    (await page.evaluate(() => navigator.clipboard.readText())) ===
      data.toString(),
  ).toBe(true);
  const json = JSON.parse(data.toString());
  expect(json.version).toBe(2);
  await page.getByLabel("匯出範圍").selectOption("selected");
  await download("匯出標準 GLB");
  await page.getByLabel("匯出範圍").selectOption("all");
  for (const label of ["匯出標準 GLB", "匯出 GPU 實例化 GLB"]) {
    const bytes = await download(label);
    const gltf = JSON.parse(
      bytes.subarray(20, 20 + bytes.readUInt32LE(12)).toString(),
    );
    expect(
      gltf.nodes.some((o: { name: string }) => o.name === "door"),
    ).toBeTruthy();
    expect(!!gltf.extensionsUsed?.includes("EXT_mesh_gpu_instancing")).toBe(
      label.includes("GPU"),
    );
  }
  const image = await download("下載 PNG");
  expect(image.readUInt32BE(16)).toBe(1920);
  const zip = unzipSync(await download("下載專案 ZIP"));
  expect(Buffer.from(zip["map.json"]).equals(data)).toBe(true);
  writeFileSync(dir + "/index.html", zip["index.html"]);
  await page.reload();
  await click("地圖生成");
  await click("檔案與匯出");
  const input = page.locator('input[accept=".json"]');
  await input.setInputFiles(dir + "/map.json");
  await expect(page.locator("#status")).toContainText("401 物件");
  await expect(page.getByLabel("天氣")).toHaveValue("snow");
  const restored = await download("下載 map.json");
  console.log("roundtrip", hash(json), hash(JSON.parse(restored.toString())));
  expect(restored.equals(data)).toBe(true);
  await page.screenshot({ path: "evidence/m5-restored.png" });
  for (const [bad, message] of [
    ["{", "有效的 JSON"],
    ['{"version":1}', "舊版"],
  ]) {
    await input.setInputFiles({
      name: "bad.json",
      mimeType: "application/json",
      buffer: Buffer.from(bad),
    });
    await expect(page.locator("footer")).toContainText(message);
    await expect(page.locator("#status")).toContainText("401 物件");
  }
  await page.screenshot({ path: "evidence/m5-error.png" });
  await page
    .locator('input[accept=".glb"]')
    .setInputFiles(dir + "/selection.glb");
  await expect(page.locator("footer")).toContainText("點擊地形");
  await page.locator("canvas").click({ position: { x: 220, y: 350 } });
  await expect(page.locator("#status")).toContainText("402 物件");
  await page.screenshot({ path: "evidence/m5-import.png" });
  await click("檔案與匯出");
  const modelData = JSON.parse((await download("下載 map.json")).toString());
  expect(modelData.imports[0].fileName).toBe("selection.glb");
  expect(modelData.objects.at(-1).params.fileName).toBe("selection.glb");
  const offline = await context.newPage();
  offline.on("pageerror", (e) => {
    throw e;
  });
  await context.setOffline(true);
  await offline.goto("file://" + dir + "/index.html");
  await expect(offline.locator("#status")).toContainText("401 物件", {
    timeout: 15000,
  });
  await expect(offline.locator("#mapFps")).toContainText("FPS", {
    timeout: 15000,
  });
  await offline.screenshot({ path: "evidence/m5-offline.png" });
});
