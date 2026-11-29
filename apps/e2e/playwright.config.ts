import { defineConfig, devices } from "@playwright/test";
import { welcomeSeenState } from "../web/tests/_lib/welcome-seen";

// 流れ（L2・journeys/plan.json の J-xx）を staging で最後まで通す（T-I-09〜17）。BASE_URL は staging の Vercel Preview。ローカルでは流さない（規約 test-ladder §5）
export default defineConfig({
  testDir: "./journeys",
  timeout: 60_000,
  expect: { timeout: 15_000 }, // next dev は初回描画が遅い。実機の待ちを既定 5 秒から上げる
  fullyParallel: false,
  reporter: [["list"], ["html", { open: "never" }], ["json", { outputFile: "test-results/report.json" }]],
  // ようこそ（K-1338）を通しで出さない：製品の「見た」の記録と同じ cookie を置く（../web/tests/_lib/welcome-seen.ts）
  use: {
    baseURL: process.env["BASE_URL"] ?? "http://127.0.0.1:3123",
    trace: "retain-on-failure",
    storageState: welcomeSeenState(process.env["BASE_URL"]),
  },
  workers: 1,
  projects: [
    {
      name: "chromium",
      use: {
        ...devices["Desktop Chrome"],
        ...(process.env["PW_CHANNEL"] ? { channel: process.env["PW_CHANNEL"] } : {}),
      },
    },
  ],
});
