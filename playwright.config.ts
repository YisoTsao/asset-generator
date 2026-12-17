export default {
  testMatch: "**/*.spec.ts",
  workers: 1,
  use: {
    channel: "chrome",
    baseURL: "http://localhost:5186",
    viewport: { width: 1360, height: 900 },
    launchOptions: {
      args: process.env.METAL_TEST
        ? ["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"]
        : ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
    },
  },
};
