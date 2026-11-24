// QA A2：配布の画面の案内（BRG-06-011・BRG-06-013 の画面の側）を実ブラウザで押して確かめる。期待は正本から書く（G-09）。
// D-128.150：自己診断の表を見る試験は、前の「PC をつなぐ」画面（/setup/bridge/legacy）を開く。
// 前の会話の画面を開く行（E-CHAT・E-CONN・E-LIM・E-GATE・BRG-03-033〜038・CHT-27-005）は、その道が話すの画面へ送るだけになった（K-762）ので K-765 で消した。
// 本人の本物の Bridge は止めない。画面からだけ見えなくする（hideRealBridge）。
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test, type Page } from "@playwright/test";
import { API, bridgeBeat, claimBridge, hideRealBridge, loginAs, setupStep, signupViaApi } from "../_lib/api";
import { type AgentBridge } from "../_lib/agent-bridge";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "..");
const FAKE = join(ROOT, "scripts/dev/fake-claude-demo.mjs");
let bridge: AgentBridge | null = null;
const extra: (() => void)[] = [];
test.beforeEach(async ({ page }) => {
  test.setTimeout(180_000); // 本物の輪で 2〜3 往復する（1 往復 10〜30 秒）
  await hideRealBridge(page);
});
test.afterEach(() => {
  bridge?.stop();
  bridge = null;
  while (extra.length) extra.pop()!();
  process.env["KANAME_CLAUDE_BIN"] = FAKE;
  runnerMod().forgetClaude();
});

const fromLoop = () => createRequire(join(ROOT, "apps/bridge/dist/loop.js"));
const runnerMod = () => fromLoop()("./runner.js") as { forgetClaude: () => void };
/** この PC の口（38617）に、偽の Bridge の答えを返す（本物の Bridge は止めない）。checks は自己診断の中身 */
async function localBridge(page: Page, checks: () => unknown[], on: Record<string, () => unknown> = {}) {
  await page.unrouteAll({ behavior: "ignoreErrors" });
  await page.route("http://127.0.0.1:38617/**", (r) => r.abort("connectionrefused"));
  await page.route("http://localhost:38617/**", (r) => r.abort("connectionrefused"));
  const cors = {
    "access-control-allow-origin": "*",
    "access-control-allow-headers": "content-type",
    "access-control-allow-methods": "GET,POST,OPTIONS",
  };
  await page.route(
    /^http:\/\/127\.0\.0\.1:38617\/(ping|check|login-claude|login-code|login-cancel|pair)$/,
    async (r) => {
      if (r.request().method() === "OPTIONS") return r.fulfill({ status: 204, headers: cors });
      const path = new URL(r.request().url()).pathname.slice(1);
      if (path === "ping")
        return r.fulfill({
          headers: cors,
          json: { app: "kaname-bridge", version: "test", device_label: "MacBook Pro（QA）", connected: true },
        });
      if (path === "check") return r.fulfill({ headers: cors, json: { checks: checks() } });
      const h = on[path];
      return r.fulfill({ headers: cors, json: h ? h() : {} });
    },
  );
}
// ---------------------------------------------------------------- 配布（T-B-06）の画面の側
test("BRG-06-011 署名が済むまでは OS の警告が出るが手順は変えず、越え方だけを案内する（Mac は「完了」→ システム設定 → プライバシーとセキュリティ →「このまま開く」。Windows は「詳細情報」→「実行」）", async ({
  page,
}) => {
  const u = await signupViaApi();
  await setupStep(u.memberId, 1);
  await loginAs(page, u.token);
  await page.goto("/setup/bridge/legacy");
  const lead = page.locator("[data-install-lead]");
  await expect(lead.locator("li"), "手順は変えない（3 つ）").toHaveCount(3, { timeout: 15_000 });
  const w = page.locator("details[data-os-warning]");
  await expect(w.locator("summary")).toContainText("開いていません");
  await w.locator("summary").click();
  const mac = w.locator('[data-os-warning="mac"]');
  await expect(mac).toBeVisible();
  const macText = (await mac.innerText()).replace(/\s+/g, "");
  for (const k of ["完了", "システム設定", "プライバシーとセキュリティ", "このまま開く"])
    expect(macText, `Mac の越え方に「${k}」`).toContain(k);
  expect(macText.indexOf("完了"), "順番：完了 → システム設定").toBeLessThan(macText.indexOf("システム設定"));
  expect(macText.indexOf("プライバシーとセキュリティ")).toBeLessThan(macText.indexOf("このまま開く"));
  const win = (await w.locator('[data-os-warning="win"]').innerText()).replace(/\s+/g, "");
  expect(win.indexOf("詳細情報"), "Windows は 詳細情報 → 実行").toBeGreaterThanOrEqual(0);
  expect(win.indexOf("詳細情報")).toBeLessThan(win.lastIndexOf("実行"));
  const all = await w.innerText();
  expect(all, "いまの macOS では越えられない「右クリック → 開く」を案内しない").not.toContain("右クリック");
  expect(all, "コマンドは出さない").not.toMatch(/xattr|sudo|spctl|terminal|ターミナル|\$ /i);
});

test("BRG-06-013 Bridge の自己診断で無いもの（Claude Code・Chrome）は、PC の状態の画面に「できません」と理由が出る（黙って落ちない）", async ({
  page,
}) => {
  const u = await signupViaApi();
  const sid = await claimBridge(u.token);
  await setupStep(u.memberId, 6);
  await loginAs(page, u.token);
  await bridgeBeat(sid, [
    {
      name: "本人のサブスクの Claude Code がある",
      ok: false,
      detail: "この PC にありません。下の「Claude Code を入れる」で入れられます",
    },
    { name: "Chrome がある（本人のログイン済みプロファイルを使う）", ok: false, detail: "見つかりません" },
    { name: "Kaname につながる", ok: true, detail: API },
  ]);
  await localBridge(page, () => [
    { name: "本人のサブスクの Claude Code がある", ok: false, detail: "この PC にありません", fix: "install" },
    { name: "Kaname につながる", ok: true, detail: API },
  ]);
  await page.goto("/setup/bridge/legacy");
  const cc = page.locator("tr[data-check]", { hasText: "本人のサブスクの Claude Code がある" });
  await expect(cc).toHaveAttribute("data-check", "ng", { timeout: 20_000 });
  await expect(cc).toContainText("できません");
  await expect(cc).toContainText("この PC にありません");
  const ch = page.locator("tr[data-check]", { hasText: "Chrome がある" });
  await expect(ch).toHaveAttribute("data-check", "ng");
  await expect(ch).toContainText("見つかりません");
  await expect(page.locator("tr[data-check]", { hasText: "Kaname につながる" })).toHaveAttribute("data-check", "ok");
  await expect(page.locator("[data-install-claude]"), "無いものは、その場で入れる一手が出る").toBeVisible();
});
