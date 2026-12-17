import { readFileSync } from "node:fs";
import tailwind from "@tailwindcss/vite";
import { build, type Plugin } from "vite";
const offline: Plugin = {
  name: "offline-project",
  apply: "serve",
  configureServer(server) {
    server.middlewares.use("/offline.html", async (_, res, next) => {
      try {
        const bundle = await build({
          configFile: false,
          plugins: [tailwind()],
          build: { write: false, rolldownOptions: { input: "src/main.tsx" } },
        });
        if (!("output" in bundle)) throw Error("missing bundle");
        const js = bundle.output.find((f) => f.type === "chunk");
        const css = bundle.output.find(
          (f) => f.type === "asset" && f.fileName.endsWith(".css"),
        );
        if (!js || css?.type !== "asset") throw Error("missing offline assets");
        res.setHeader("Content-Type", "text/html; charset=utf-8");
        res.end(
          '<!doctype html><html lang="zh-Hant"><head><meta charset="utf-8"><style>' +
            css.source +
            '</style></head><body><div id="root"></div><script id="app" type="module">' +
            js.code.replace(/<\/script/gi, "<\\/script") +
            "</script></body></html>",
        );
      } catch (e) {
        next(e);
      }
    });
  },
};
// GitHub Pages serves the repository root. Vite uses the editable entry for dev and both builds.
const entry: Plugin = {
  name: "editor-entry",
  transformIndexHtml: {
    order: "pre",
    handler(html, ctx) {
      return ctx.path === "/index.html"
        ? readFileSync("editor/entry.html", "utf8")
        : html;
    },
  },
};
export default {
  base: "./",
  plugins: [entry, tailwind(), offline],
  test: { include: ["src/**/*.test.ts"] },
};
