// 受け取って返す（D-090・T-B-03）を画面から押して確かめる。テストの名前に正本の行 ID を持つ（op_gate.py）。
// Bridge の役は、本物の口（x-bridge-session）を叩いて演じる。画面から見える振る舞いは実物と同じ。
// 止まったものは自動で再開しない。止まったら理由だけを出し、次に送る文で決まる（D-104.15 で D-090.5 を改めた）。
// D-128.150：「PC をつなぐ」の前の画面は /setup/bridge/legacy に移した（K-89・K-90・K-91 が使う）。その画面の部品（data-state・data-wake・
//   data-download など）を見る試験は legacy を開く。PC をつなぐ・生きている知らせ・受け取るは K-57 の契約の口（/api/v1/bridge/*）。
//   Bridge の口は PC の印（"kpc_…"）、DB の行は sessions の id（deviceRowId で引く・K-57 で分けた・D-128.137）
import { existsSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import {
  API,
  admin,
  bridgeAsleep,
  bridgeBeat,
  claimBridge,
  deviceRowId,
  loginAs,
  hideRealBridge,
  setupStep,
  signupViaApi,
} from "../_lib/api";

// 偽の Bridge で演じるので、この PC の本物は止めておく（港と「入っている」判定がぶつかる）
// 「起こす」を試すと kaname-bridge:// で本物が立ち上がる。次のテストに持ち越さない（G-10）
// 本物の Bridge は止めない（本人の仕事が死ぬ）。画面からだけ見えなくする
test.beforeEach(({ page }) => hideRealBridge(page));

/** 「この PC に Bridge が入っていない人」を演じるテストは、本当に入っている PC では作れない。
 *  起こす（kaname-bridge://）を押すと本物が立ち上がってしまうため。黙って通さず、理由つきで止める */
const BRIDGE_APP = "/Applications/Kaname Bridge.app";
/** 「まだ配布していない」を演じるテストは、配布物を置いてある環境では作れない（BRIDGE_RELEASE_DIR に .dmg がある）。黙って通さず理由つきで止める */
const needsNoRelease = async (): Promise<void> => {
  let served: boolean;
  try {
    // 受け取りの口（downloadBridgeRelease・K-57）はログインした人の口。404 は「まだ配布していない」（E-CONN-014）
    const u = await signupViaApi();
    const r = await fetch(`${API}/api/v1/bridge/releases/mac/file`, {
      headers: { authorization: `Bearer ${u.token}` },
      redirect: "manual",
    });
    served = r.status !== 404;
  } catch {
    served = false;
  }
  test.skip(
    served,
    "この環境には配布物が置いてあるので「まだ配布していない」を作れない（BLOCKED：BRIDGE_RELEASE_DIR を外した環境か staging で流す）",
  );
};

const needsNoBridge = (): void => {
  test.skip(
    existsSync(BRIDGE_APP),
    "この PC には Bridge が入っているので「入っていない人」を作れない（BLOCKED：入っていない PC か staging で流す）",
  );
};

/** はじめの設定を通した人が、この PC をつないだ状態で会話モードを開く */
async function connected(page: Page) {
  const u = await signupViaApi();
  const sid = await claimBridge(u.token); // PC の印（Bridge の口に載せる）
  const row = await deviceRowId(sid); // その PC の sessions の行（DB の時刻を動かすとき）
  await setupStep(u.memberId, 6); // アプリの枠の画面（会話モード）に入れる
  await loginAs(page, u.token);
  return { u, sid, row };
}
test("BRG-03-019 BRG-03-023 切れている間：経過は人の言葉で出し、やることを 1 つだけ出す（次の段へ逃がさない）", async ({
  page,
}) => {
  const { row } = await connected(page);
  await admin("update sessions set last_seen_at = now() - interval '25 hours' where id = $1", [row]);
  await page.goto("/setup/bridge/legacy");
  const box = page.locator('[data-state="slp"]');
  await expect(box).toContainText("昨日", { timeout: 15_000 }); // 87853 秒 のような機械の数字を見せない
  await expect(box, "秒でそのまま出さない").not.toContainText(/\d{4,} 秒/);
  await expect(page.locator("[data-wake]"), "やることは ボタン 1 つで起こす").toBeVisible();
  await expect(box, "つないだ端末の名前を言う").toContainText("MacBook Pro（QA）");
  // 本文の中に「次の段へ行く道」を置かない（上の手順バーは進み具合の表示なので別）
  await expect(
    box.getByRole("link", { name: /話す|書いておく/ }),
    "段 1 を通していない人を次の段へ逃がさない",
  ).toHaveCount(0);
});

test("BRG-03-026 「接続を確かめる」は、この PC の Bridge を見に行って、見つからなければそう言う", async ({ page }) => {
  const { row } = await connected(page);
  await bridgeAsleep(row);
  await page.goto("/setup/bridge/legacy");
  await expect(page.locator('[data-state="slp"]')).toBeVisible({ timeout: 15_000 });
  const watching = page.locator("[data-watching]");
  await expect(watching, "見ていることを言う").toContainText("見つかりません");
  const before = await watching.innerText();
  await page.getByRole("button", { name: /接続を確かめる|確かめています/ }).click();
  // 押した結果が変わる（時刻が進む）＝押しても何も起きない、にならない
  await expect.poll(async () => (await watching.innerText()) !== before, { timeout: 15_000 }).toBe(true);
});

test("BRG-03-014 起きたら渡せる状態に戻り、Bridge が返した自己診断がそのまま出る", async ({ page }) => {
  needsNoBridge();
  const { sid, row } = await connected(page);
  await bridgeAsleep(row);
  await bridgeBeat(sid, [
    { name: "本人のサブスクの Claude Code がある", ok: true, detail: "/opt/homebrew/bin/claude" },
    { name: "Chrome がある（本人のログイン済みプロファイルを使う）", ok: false, detail: "見つかりません" },
  ]);
  await page.goto("/setup/bridge/legacy");
  await expect(page.locator("[data-connected]")).toContainText("いま仕事を渡せます");
  await expect(page.locator('[data-check="ok"]')).toHaveCount(1);
  await expect(page.locator('[data-check="ng"]'), "できない項目を隠さない").toHaveCount(1);
  await expect(page.locator('[data-check="ng"]')).toContainText("見つかりません");
});
test("BRG-03-021 確かめ終わる前に手順やダウンロードを出さない（一瞬出てから入れ替わるのを作らない）", async ({
  page,
}) => {
  needsNoBridge();
  const { row } = await connected(page);
  await bridgeAsleep(row);
  // 開いた瞬間から 2 秒、出ている中身を 50ms ごとに記録する
  await page.addInitScript(() => {
    (window as unknown as { __seen: string[] }).__seen = [];
    const id = setInterval(() => {
      const el = document.querySelector("[data-state]");
      const t = document.body?.innerText ?? "";
      (window as unknown as { __seen: string[] }).__seen.push(
        `${el?.getAttribute("data-state") ?? "-"}|${t.includes("接続コード") ? "手順" : ""}`,
      );
    }, 50);
    setTimeout(() => clearInterval(id), 2500);
  });
  await page.goto("/setup/bridge/legacy");
  await expect(page.locator('[data-state="slp"]')).toBeVisible({ timeout: 15_000 });
  await page.waitForTimeout(600);
  const seen = (await page.evaluate(() => (window as unknown as { __seen: string[] }).__seen)) as string[];
  const states = [...new Set(seen.map((x) => x.split("|")[0]!))].filter((x) => x !== "-");
  // 出てよいのは「確かめています」と、その次の 1 回だけ。手順（n）を挟まない
  expect(
    states.filter((x) => x !== "loading" && x !== "slp"),
    `出た状態の並び: ${states.join(" → ")}`,
  ).toEqual([]);
  expect(states[0], "まず確かめる").toBe("loading");
  expect(seen.filter((x) => x.endsWith("|手順")).length, "切れている人に接続コードを一瞬でも出さない").toBe(0);
});

test("BRG-03-022 「まだ配布していません」の置き場は、押したら理由といまできることを言う", async ({ page }) => {
  await needsNoRelease();
  const u = await signupViaApi();
  await setupStep(u.memberId, 1);
  await loginAs(page, u.token);
  await page.goto("/setup/bridge/legacy");
  const card = page.locator("[data-download]").first();
  await expect(card).toBeVisible({ timeout: 15_000 });
  await card.click();
  const msg = page.locator("[data-download-msg]");
  await expect(msg, "押しても何も起きない的を置かない").toBeVisible();
  await expect(msg).toContainText("まだ配布していません");
  await expect(msg).toContainText("署名と置き場");
  await expect(msg, "人にコマンドを打たせない").not.toContainText("pnpm");
});

// 配布（T-B-06）：置き場は Kaname のサーバー。顧客は 3 手だけ
test("BRG-06-005 配布物を置いていないときは、押すと理由が出る（コマンドは出さない）", async ({ page }) => {
  await needsNoRelease();
  const u = await signupViaApi();
  await setupStep(u.memberId, 1);
  await loginAs(page, u.token);
  await page.goto("/setup/bridge/legacy");
  await page.locator('[data-download="mac"]').click();
  const msg = page.locator("[data-download-msg]");
  await expect(msg).toContainText("まだ配布していません", { timeout: 15_000 });
  await expect(msg, "人にコマンドを打たせない").not.toContainText("pnpm");
});

test("BRG-06-008 署名が済むまでは、OS に止められたときの越え方だけを出す（Mac は「このまま開く」・Windows は「詳細情報」→「実行」。右クリックは案内しない・コマンドは出さない）", async ({
  page,
}) => {
  const u = await signupViaApi();
  await setupStep(u.memberId, 1);
  await loginAs(page, u.token);
  await page.goto("/setup/bridge/legacy");
  const w = page.locator("details[data-os-warning]");
  await expect(w).toBeVisible({ timeout: 15_000 });
  await expect(w.locator('[data-os-warning="mac"]'), "閉じている間は中身を出さない").toBeHidden();
  await w.locator("summary").click();
  const mac = w.locator('[data-os-warning="mac"]');
  await expect(mac).toBeVisible();
  await expect(mac).toContainText("完了");
  await expect(mac).toContainText("プライバシーとセキュリティ");
  await expect(mac).toContainText("このまま開く");
  await expect(w.locator('[data-os-warning="win"]')).toContainText("詳細情報");
  await expect(w.locator('[data-os-warning="win"]')).toContainText("実行");
  const text = await w.innerText();
  expect(text, "いまの macOS では効かない越え方を案内しない").not.toContain("右クリック");
  expect(text, "人にコマンドを打たせない").not.toMatch(/xattr|sudo|terminal|ターミナル/i);
});

test("BRG-06-006 顧客の手順は 3 つだけ（受け取る・開く・初回だけ許可）。接続コードもコマンドも打たせない", async ({
  page,
}) => {
  const u = await signupViaApi();
  await setupStep(u.memberId, 1);
  await loginAs(page, u.token);
  await page.goto("/setup/bridge/legacy");
  const lead = page.locator("[data-install-lead]");
  await expect(lead).toBeVisible({ timeout: 15_000 });
  await expect(lead.locator("li"), "手順は 3 つ").toHaveCount(3);
  await expect(lead).toContainText("受け取る");
  await expect(lead).toContainText("開く");
  await expect(lead).toContainText("許可");
  const body = (await page.locator("main").innerText()).replace(/\s+/g, "");
  expect(body.includes("pnpm"), "画面にコマンドを出さない").toBe(false);
  await expect(page.locator("[data-pair-code]"), "接続コードは畳んである（打たせない）").toBeHidden();
});

test("BRG-06-004 ダウンロードは Kaname の口を通る（外のサービスへ飛ばさない）", async ({ page, request }) => {
  const u = await signupViaApi();
  await setupStep(u.memberId, 1);
  await loginAs(page, u.token);
  await page.goto("/setup/bridge/legacy");
  const hits: string[] = [];
  page.on("request", (r) => hits.push(r.url()));
  await page.locator('[data-download="win"]').click();
  await expect(page.locator("[data-download-msg]")).toBeVisible({ timeout: 15_000 });
  expect(
    hits.some((h) => /\/api\/v1\/bridge\/releases\/win\/file$/.test(h)),
    "Kaname の口を叩く",
  ).toBe(true);
  expect(
    hits.some((h) => /github\.com|githubusercontent/.test(h)),
    "外のサービスへは行かない",
  ).toBe(false);
  const r = await request.get(`${API}/api/v1/bridge/releases/win/file`, {
    headers: { authorization: `Bearer ${u.token}` },
    maxRedirects: 0,
  });
  // 置いてあれば中身か短い期限の署名 URL（200）、無ければ理由（404・E-CONN-014）。外へ 302 で飛ばさない（D-128.153）
  expect([200, 404]).toContain(r.status());
});

test("BRG-06-010 止まっているときは、ボタン 1 つで起こす（人に探させない）", async ({ page }) => {
  needsNoBridge();
  const { row } = await connected(page);
  await bridgeAsleep(row);
  await page.goto("/setup/bridge/legacy");
  const box = page.locator('[data-state="slp"]');
  await expect(box).toBeVisible({ timeout: 15_000 });
  await expect(box, "Launchpad から探せ、と言わない").not.toContainText("Launchpad");
  // 押すと この PC の Bridge を起こす合図（kaname-bridge://）を出す
  const asked: string[] = [];
  await page.route("kaname-bridge://**", (r) => {
    asked.push(r.request().url());
    void r.abort();
  });
  await page.locator("[data-wake]").click();
  await expect(page.locator("[data-wake-msg]"), "出てこないときは理由を言う").toContainText("入っていないかも");
  await expect(box).toContainText("PC を立ち上げると Bridge も一緒に立ち上がる");
});
