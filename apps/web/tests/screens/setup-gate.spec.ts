// はじめの設定（1〜6）は飛ばせない・毎回その段へ戻す（D-089）。テストの名前に正本の行 ID を持つ（op_gate.py）
import { existsSync } from "node:fs";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { admin, api, bridgeRow, loginAs, realBridge, signupViaApi } from "../_lib/api";
import { expectArrived } from "../_lib/arrive";
import { testPc } from "../_lib/test-pc";

// 偽の Bridge で演じるので、この PC の本物は止めておく（港と「入っている」判定がぶつかる）
test.beforeAll(() => realBridge(false));
// 「起こす」を試すと kaname-bridge:// で本物が立ち上がる。次のテストに持ち越さない（G-10）
test.beforeEach(() => realBridge(false));

/** 「この PC に Bridge が入っていない人」を演じるテストは、本当に入っている PC では作れない。
 *  起こす（kaname-bridge://）を押すと本物が立ち上がってしまうため。黙って通さず、理由つきで止める */
const BRIDGE_APP = "/Applications/Kaname Bridge.app";
const needsNoBridge = (): void => {
  test.skip(
    existsSync(BRIDGE_APP),
    "この PC には Bridge が入っているので「入っていない人」を作れない（BLOCKED：入っていない PC か staging で流す）",
  );
};

test.afterAll(() => realBridge(true));

const step = (memberId: string) =>
  admin<{ setup_step: number }>("select setup_step from members where id = $1", [memberId]).then(
    (r) => r[0]!.setup_step,
  );
const markStep = (memberId: string, n: number) => admin("select app.setup_step_done($1, $2::smallint)", [memberId, n]);

test("USH-00-017 はじめの設定を 1 つも通していない人は、ログインすると 自分のPCをつなぐ（段 1）へ送られる", async ({
  page,
}) => {
  const u = await signupViaApi();
  expect(await step(u.memberId), "登録直後は 0").toBe(0);
  await loginAs(page, u.token);
  await page.goto("/");
  await expect(page).toHaveURL(/\/setup\/bridge$/, { timeout: 15_000 });
  // /setup/bridge の見出しは K-220 から「PC と使った量」。PC が無いときは K-230 のつなぐ小窓の題「PC をつなぐ」が読み上げの h1
  await expect(page.getByRole("heading", { level: 1, name: /^(PC と使った量|PC をつなぐ)$/ })).toBeVisible();
  // 飛ばす出口（あとでやる）は出さない
  await expect(page.getByRole("button", { name: /あとでやる/ })).toHaveCount(0);
});

test("USH-00-018 USH-00-022 途中まで通した人は次にやる段へ送られる・手順バーに済が出る", async ({ page }) => {
  const u = await signupViaApi();
  await bridgeRow(u);
  await markStep(u.memberId, 1);
  await loginAs(page, u.token);
  await page.goto("/");
  await expect(page).toHaveURL(/\/onboard\/interview$/, { timeout: 15_000 });
  await expect(page.getByRole("link", { name: "（済）1. PCをつなぐ" })).toBeVisible();
});

test("USH-00-019 通していない人が先の段の画面を直接開くと、今の段へ戻される", async ({ page }) => {
  const u = await signupViaApi();
  await bridgeRow(u);
  await markStep(u.memberId, 1);
  await loginAs(page, u.token);
  await page.goto("/settings/credentials"); // 段 4
  await expect(page).toHaveURL(/\/onboard\/interview$/, { timeout: 15_000 });
  await expect(page.getByRole("heading", { name: "預けたログイン情報" })).toHaveCount(0); // K-356：新しい画面の見出し
});

test("USH-00-020 いま開いている画面がその段そのものなら通す", async ({ page }) => {
  const u = await signupViaApi();
  await bridgeRow(u);
  await markStep(u.memberId, 3);
  await loginAs(page, u.token);
  await page.goto("/settings/credentials"); // 段 4＝次にやる段
  await expect(page.getByRole("heading", { level: 1, name: "預けたログイン情報" })).toBeVisible({ timeout: 15_000 }); // K-356：新しい画面の見出し
});

test("USH-00-021 進み具合は戻らない（前の段を開き直しても記録は下がらない）", async ({ page }) => {
  const u = await signupViaApi();
  await bridgeRow(u);
  await markStep(u.memberId, 3);
  await loginAs(page, u.token);
  await page.goto("/onboard/interview"); // 段 2 を開き直す
  await expect(page.locator("h1")).toHaveText("自分のAIと話す", { timeout: 15_000 });
  await markStep(u.memberId, 2); // 小さい値で上書きしようとしても
  expect(await step(u.memberId), "小さい値では下がらない").toBe(3);
});

// 「自分のPCをつなぐ」は どこで開いているか で 3 つに分かれる（D-089.8）。
// ダウンロード＝インストール動線なので、入れてある人・アプリの中の人には出さない。
// Bridge の代わりは、この PC の中だけで開く口を 1 つ立てて演じる（本物と同じ ping / pair を返す）。
import { fakeBridge, LOCAL_PORT, ORIGIN } from "../_lib/fake-bridge";

// ---- 今の画面（K-57 の ConnectPc・K-230・K-361・K-1512）を見るための道具（この試験の中だけ） ----
// 前の画面（/setup/bridge/legacy）は K-367（D-128.164）で消えた。前の印（data-where・data-install-lead・data-pair-code・data-need-claude ほか）は今の製品に無い。
// 出し分けは K-57 の決め（D-089）：①ブラウザで Bridge が無い＝つなぐ小窓（受け取る道＋コード）②ブラウザで Bridge が動いている＝「この PC の Bridge」のカードのボタン 1 つ
// ③Bridge の窓の中＝開いた時点で自分でつながる。
const PC_LABEL = "MacBook Pro（QA）";
const LOCAL = `http://127.0.0.1:${LOCAL_PORT}`;
/** 接続コードの形（英数字 6 けた・apps/api/src/features/F3/connect-pc/code.ts の CODE_ALPHABET・CODE_LEN） */
const CODE_RE = /^[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{6}$/;
/** つなぐ小窓（connect-dialog.tsx：題「PC をつなぐ」。受け取る道とコードはこの中にだけ出る） */
const connectDialog = (page: Page) => page.getByRole("dialog", { name: "PC をつなぐ" });
/** 接続コードの箱（connect-dialog.tsx の CodeStep） */
const codeBox = (page: Page) => page.getByTestId("pairing-code");
/** 「この PC の Bridge」のカード（this-pc-bridge.tsx の data-this-pc） */
const thisPcCard = (page: Page) => page.locator("[data-this-pc]");
/** カードの「この PC の Bridge につなぐ」（this-pc-bridge.tsx の same・same-unknown） */
const connectHere = (page: Page) => thisPcCard(page).getByRole("button", { name: "この PC の Bridge につなぐ" });
/** 行に出る PC の名前。引き取りの口（POST /api/v1/bridge/claim）は契約の入口（apps/api/src/contract/op.ts の normalize）が字を NFKC でそろえてから
 *  device_label を置く（connect-pc/hooks.ts の cleanLabel はその後の値を読む）ので、Bridge が名乗った全角の（）は行では半角の () になる。
 *  前は sessions の行を直に置いていた（bridgeRow）ので、入口を通らず全角のまま出ていた */
const PC_NAME = PC_LABEL.normalize("NFKC");
/** つながった PC の行（pc-cards.tsx の Row：data-state は一覧の state。live＝生きている知らせが届いている） */
const liveRow = (page: Page) => page.locator('.k-pc-row[data-state="live"]', { hasText: PC_NAME });

/** 偽の Bridge が画面から受け取った接続コードを、本物の Bridge の決まり（test-pc.ts＝apps/bridge の claimCode）で引き取り、最初の生きている知らせを 1 回送る。
 *  前は sessions の行を直に置いていた（bridgeRow）。今の一覧（K-1510・D-191.1）は約束の版を知らせていない行を「使えない（Bridge が古い）」と出すので、本物の道でつなぐ */
function claimFor(u: { memberId: string }): (code: string) => Promise<boolean> {
  const pc = testPc(PC_LABEL);
  return async (code) => {
    const got = await pc.enterCode(code);
    if (!got.ok) return false;
    if ((await pc.beat()) >= 300) return false;
    await markStep(u.memberId, 1);
    return true;
  };
}

/** つないでいるこの PC で開く（K-361：Claude Code の足りない物と直し方は「つないでいる PC」のこの PC の行に出る）。
 *  この PC の行＝この PC の Bridge の /ping の device_id と行の id が同じ（K-359・D-128.174・pc-row-extra.tsx）。
 *  _lib の偽の Bridge の /ping は device_id を返さない（前の Bridge の形）ので、PC の行は本物の引き取りで作り、/ping だけ今の Bridge の形
 *  （connected・device_id つき）で答える。/check・入れる・ログインの口は偽の Bridge（本物の口 127.0.0.1:38617）がそのまま答える。
 *  返すのはこの PC の行。この PC の口の自己診断（/check）を画面が読み終えてから返す */
async function openThisPc(page: Page, token: string): Promise<Locator> {
  const c = await api<{ data: { code: string } }>("/api/v1/bridge/pairing-codes", {}, token);
  if (c.status !== 201) throw new Error(`接続コードの口が ${c.status}`);
  const pc = testPc(PC_LABEL);
  const got = await pc.enterCode(c.json.data.code);
  if (!got.ok) throw new Error(`引き取れない：${got.message}`);
  const beat = await pc.beat();
  if (beat >= 300) throw new Error(`最初の知らせが ${beat}`);
  const id = await pc.deviceId();
  await page.route(`${LOCAL}/ping`, (r) =>
    r.fulfill({
      status: 200,
      headers: { "access-control-allow-origin": r.request().headers()["origin"] ?? ORIGIN },
      contentType: "application/json",
      body: JSON.stringify({
        app: "kaname-bridge",
        version: "0.0.0-test",
        device_label: PC_LABEL,
        connected: true,
        device_id: id,
      }),
    }),
  );
  await loginAs(page, token);
  await Promise.all([page.waitForResponse((r) => r.url() === `${LOCAL}/check` && r.ok()), page.goto("/setup/bridge")]);
  const row = page.locator(`.k-pc-row[data-device="${id}"]`);
  await expect(row).toHaveAttribute("data-state", "live", { timeout: 15_000 });
  return row;
}
/** Claude Code の足りない物と直し方の区画（pc-row-parts.tsx の ClaudeCodeFix：data-part="claude-fix"・data-fix は install／repair／login） */
const claudeFix = (row: Locator) => row.locator('[data-part="claude-fix"]');

test("USH-00-023 SCR-BRIDGE-SETUP-047 ブラウザで Bridge が入っていない人には、ダウンロード（インストール動線）と手順 1〜3 が出る", async ({
  page,
}) => {
  needsNoBridge();
  const u = await signupViaApi();
  await loginAs(page, u.token);
  await page.goto("/setup/bridge");
  // ブラウザで Bridge が無い（D-089 の ①）：つなぐ小窓が開く。今の手順は 3 段（K-230・K-1512）
  const dlg = connectDialog(page);
  await expect(dlg).toBeVisible({ timeout: 15_000 });
  await expect(dlg.locator("[data-take]").first(), "受け取る（インストール動線）").toBeVisible();
  await expect(dlg.locator("ol.k-steps > li")).toHaveCount(3);
  for (const title of ["常駐アプリを入れる", "アプリにこのコードを入れる", "確かめる（1 往復）"])
    await expect(dlg.getByRole("heading", { level: 2, name: title })).toBeVisible();
  // この PC の Bridge に渡す道（カードとボタン）は出さない
  await expect(thisPcCard(page)).toHaveCount(0);
  await expect(page.getByRole("button", { name: "この PC の Bridge につなぐ" })).toHaveCount(0);
});

test("USH-00-030 SCR-BRIDGE-SETUP-057 ブラウザで Bridge が動いている人には、ダウンロードもコードも出さず、「この PC の Bridge につなぐ」のボタン 1 つでつながる", async ({
  page,
}) => {
  const u = await signupViaApi();
  let paired = "";
  const claim = claimFor(u);
  const srv = await fakeBridge(async (code) => {
    paired = code;
    return claim(code); // Bridge が引き取る（本物の引き取りの口）
  });
  try {
    await loginAs(page, u.token);
    await page.goto("/setup/bridge");
    // この PC に Bridge が居ると分かったら、コードを打たせずボタン 1 つで渡す（K-57 の決め・D-089 の ②。前の「押さずにつながる」は Bridge の窓の中だけになった）
    await expect(connectHere(page)).toBeVisible({ timeout: 20_000 });
    await expect(connectDialog(page), "入れる案内（受け取る道）は出さない").toHaveCount(0);
    await expect(codeBox(page), "コードも見せない").toHaveCount(0);
    expect(paired, "押すまでは渡さない").toBe("");
    await connectHere(page).click();
    await expect(liveRow(page)).toBeVisible({ timeout: 20_000 });
    await expect(connectDialog(page), "つないだ後も入れる案内は出さない").toHaveCount(0);
    await expect(codeBox(page), "つないだ後もコードは見せない").toHaveCount(0);
    expect(paired, "画面が持っている接続コードをそのまま Bridge に渡す").toMatch(CODE_RE);
  } finally {
    srv.close();
  }
});

test("USH-00-025 アプリ（Bridge の窓）の中で開いた人は、入れる作業も接続コードも要らず自動でつながる", async ({
  browser,
}) => {
  const u = await signupViaApi();
  let paired = "";
  const claim = claimFor(u);
  const srv = await fakeBridge(async (code) => {
    paired = code;
    return claim(code);
  });
  // Bridge の窓は UA に印を付ける。画面はそれで「アプリの中」と判る
  const ctx = await browser.newContext({ userAgent: "Mozilla/5.0 KanameBridge/0.0.0-test" });
  const page = await ctx.newPage();
  try {
    await loginAs(page, u.token);
    await page.goto("/setup/bridge");
    // 人は何も押さない。開いた時点で自分でつながる（D-089 の ③）
    await expect(liveRow(page), "押さずにつながる").toBeVisible({ timeout: 20_000 });
    expect(paired, "画面が自分でコードを Bridge に渡す").toMatch(CODE_RE);
    await expect(connectDialog(page), "入れる作業は要らない").toHaveCount(0);
    await expect(codeBox(page), "接続コードも要らない").toHaveCount(0);
    await expect(thisPcCard(page), "押すボタンのカードも出さない").toHaveCount(0);
  } finally {
    await ctx.close();
    srv.close();
  }
});

// SCR-BRIDGE-SETUP-058（アプリの中のボタン「自分のAIと話すへ」）は、前の画面のまま残している（中身は変えていない・題から USH-00-025 だけ上の試験へ移した）。
//   今の画面（K-57 の ConnectPc）には段の帯も「次へ」の行き先も無く（K-367・D-128.150・D-128.164 で前の画面ごと消した。同じ形の 089〜092・100 は K-367 が置き換え先なしの BLOCKED にした）、
//   この試験は今の製品では通らない。消すか・置き換え先なしにするかは持ち主が決める
test("SCR-BRIDGE-SETUP-058 アプリ（Bridge の窓）の中で開いた人は、入れる作業も接続コードも要らず自動でつながる", async ({
  browser,
}) => {
  const u = await signupViaApi();
  const srv = await fakeBridge(async () => {
    await bridgeRow(u);
    await markStep(u.memberId, 1);
    return true;
  });
  // Bridge の窓は UA に印を付ける。画面はそれで「アプリの中」と判る
  const ctx = await browser.newContext({ userAgent: "Mozilla/5.0 KanameBridge/0.0.0-test" });
  const page = await ctx.newPage();
  try {
    await loginAs(page, u.token);
    await page.goto("/setup/bridge");
    await expect(page.locator("[data-state='ok']"), "押さずにつながる").toBeVisible({ timeout: 20_000 });
    await expect(page.locator("[data-install-lead]"), "入れる作業は要らない").toHaveCount(0);
    await expect(page.locator("[data-pair-code]"), "接続コードも要らない").toHaveCount(0);
    await page.getByRole("link", { name: "自分のAIと話すへ" }).click(); // アプリの中でも次へ進める
    await expectArrived(page, /\/onboard\/interview/, { timeout: 15_000 });
  } finally {
    await ctx.close();
    srv.close();
  }
});

test("USH-00-026 Bridge のこの PC の口は、許可した出どころ以外には応えない（居ることも教えない）", async ({
  request,
}) => {
  const srv = await fakeBridge(async () => true);
  try {
    const ng = await request.get(`http://127.0.0.1:${LOCAL_PORT}/ping`, {
      headers: { Origin: "https://evil.example" },
    });
    expect(ng.status(), "知らない出どころには 403").toBe(403);
    const ok = await request.get(`http://127.0.0.1:${LOCAL_PORT}/ping`, { headers: { Origin: ORIGIN } });
    expect(ok.status()).toBe(200);
  } finally {
    srv.close();
  }
});

// Claude Code は Bridge が入れる（D-091）。人はボタンを押すだけで、ターミナルを触らない。
// 置き場は「つないでいる PC」のこの PC の行（K-361。前の画面の needBlock を移した）
test("BRG-CC-001 この PC に Claude Code が無いときだけ「入れる」が出る（入っていれば出さない）", async ({ page }) => {
  const u = await signupViaApi();
  const srv = await fakeBridge(async () => true, { claudeOk: true });
  try {
    const row = await openThisPc(page, u.token);
    await expect(row).toBeVisible();
    await expect(claudeFix(row), "入っていれば出さない").toHaveCount(0);
    await expect(page.locator("[data-install-claude]"), "入れるボタンも出さない").toHaveCount(0);
  } finally {
    srv.close();
  }
});

test("BRG-CC-002 BRG-CC-005 押すと Bridge が入れ、終わると出なくなる。ログインは本人が承認する", async ({ page }) => {
  const u = await signupViaApi();
  let installed = 0;
  let login = 0;
  const srv = await fakeBridge(async () => true, {
    claudeOk: false,
    loggedIn: false,
    onInstall: () => installed++,
    onLogin: () => login++,
  });
  try {
    const row = await openThisPc(page, u.token);
    const box = claudeFix(row);
    await expect(box, "無いときは理由が出る").toContainText("Claude Code が入っていません", { timeout: 15_000 });
    await expect(box).toHaveAttribute("data-fix", "install");
    // 足りないものだけを出す。入れる前にログインを出しても押せない（D-091.5）
    await expect(page.locator("[data-login-claude]"), "入れる前はログインを出さない").toHaveCount(0);
    await box.locator("[data-install-claude]").click();
    await expect.poll(() => installed, "入れるのは Bridge（画面は頼むだけ）").toBe(1);
    // 入った後は「入れる」が消え、ログインが残る（今の画面は入った知らせの文を出さず、区画がログインに替わる・claude-code.tsx の doInstall）
    await expect(box).toHaveAttribute("data-fix", "login");
    await expect(page.locator("[data-install-claude]"), "入ったら「入れる」は出さない").toHaveCount(0);
    // ターミナルは開かず、入口とコード欄をこの画面に出す
    await box.locator("[data-login-claude]").click();
    await expect.poll(() => login, "ログインを頼むのは 1 回").toBe(1);
    const step = box.locator("[data-login-step]");
    await expect(step).toBeVisible();
    await expect(step.getByRole("link", { name: "この入口" })).toHaveAttribute("href", /^https:\/\//);
    await step.getByLabel("ブラウザに出たコード").fill("test-code");
    await step.getByRole("button", { name: "決定" }).click();
    await expect(row.getByRole("status").filter({ hasText: "ログインできました" })).toBeVisible();
    await expect(box, "全部そろったら出さない").toHaveCount(0);
    expect(installed, "入れる口は 1 回だけ").toBe(1);
    expect(login, "ログインの口は 1 回だけ").toBe(1);
  } finally {
    srv.close();
  }
});

test("BRG-CC-006 入れる口は、許可した出どころ以外には応えない（居ることも教えない）", async ({ request }) => {
  const srv = await fakeBridge(async () => true, { claudeOk: false });
  try {
    const ng = await request.post(`http://127.0.0.1:${LOCAL_PORT}/install-claude`, {
      headers: { Origin: "https://evil.example" },
    });
    expect(ng.status(), "知らない出どころには 403").toBe(403);
    const ok = await request.get(`http://127.0.0.1:${LOCAL_PORT}/check`, { headers: { Origin: ORIGIN } });
    expect(ok.status()).toBe(200);
  } finally {
    srv.close();
  }
});

test("BRG-03-024 画面を開いたまま Bridge を起動すると、人が押さなくても自分で気づき（つなぐ小窓が閉じて「この PC の Bridge」のカードに替わる）、ボタン 1 つでつながる", async ({
  page,
}) => {
  const u = await signupViaApi();
  await loginAs(page, u.token);
  await page.goto("/setup/bridge");
  // まだ Bridge は動いていない：やること（つなぐ小窓）が出ているだけ
  await expect(connectDialog(page)).toBeVisible({ timeout: 15_000 });
  await expect(thisPcCard(page)).toHaveCount(0);
  await expect(liveRow(page)).toHaveCount(0);
  // ここで Bridge を起動する（画面には触らない）
  let paired = "";
  const claim = claimFor(u);
  const srv = await fakeBridge(async (code) => {
    paired = code;
    return claim(code);
  });
  try {
    // 押さずに気づく（数秒ごとに見ている・D-089.10）：小窓は自分で閉じ、この PC の Bridge のカードが出る
    await expect(connectHere(page), "押さずに気づく（数秒ごとに見ている）").toBeVisible({ timeout: 25_000 });
    await expect(connectDialog(page), "小窓は自分で閉じる").toHaveCount(0);
    expect(paired, "気づいただけでは渡さない（つなぐのはボタン 1 つ・K-57 の決め）").toBe("");
    await connectHere(page).click();
    await expect(liveRow(page)).toBeVisible({ timeout: 20_000 });
    expect(paired).toMatch(CODE_RE);
  } finally {
    srv.close();
  }
});

test("E-CONN-011-A E-CONN-011-B E-CONN-011-C 入ってはいるが本体が落ちてきていないときは「取り直す」と言う（無いときと同じ文言を出さない）", async ({
  page,
}) => {
  const u = await signupViaApi();
  const srv = await fakeBridge(async () => true, { claudeOk: false, broken: true, loggedIn: false });
  try {
    const row = await openThisPc(page, u.token);
    const box = claudeFix(row);
    // A 出る：壊れているときは E-CONN-011 の文（本体が落ちてきていない）を言い、ボタンは「取り直す」
    await expect(box, "壊れているときの理由").toContainText(
      "Claude Code は入っていますが、本体が落ちてきていないので動きません。下のボタンで取り直せば直ります",
      { timeout: 15_000 },
    );
    await expect(box).toHaveAttribute("data-fix", "repair");
    await expect(box.locator("[data-install-claude]")).toContainText("取り直す");
    // C 文言と一手：無いときの文言（Claude Code が入っていません）と「入れる」を出さない
    await expect(box).not.toContainText("Claude Code が入っていません");
    await expect(box.locator("[data-install-claude]")).not.toContainText("入れる");
  } finally {
    srv.close();
  }
});

test("E-CONN-011-B 入っていれば、取り直しも入れるも出さない（正しい状態で出さない）", async ({ page }) => {
  const u = await signupViaApi();
  const srv = await fakeBridge(async () => true, { claudeOk: true, loggedIn: true });
  try {
    const row = await openThisPc(page, u.token); // つないでいるこの PC の行（data-state="live"）
    await expect(row).toBeVisible();
    await expect(claudeFix(row), "揃っていれば何も出さない").toHaveCount(0);
    await expect(page.locator("[data-install-claude]")).toHaveCount(0);
  } finally {
    srv.close();
  }
});

test("CHT-28-001 CHT-28-002 この PC の Bridge が別のアカウントでつながっていたら、「この PC の Bridge につなぐ」を押しても黙って切り替えず理由を出し、「このアカウントに切り替える」を押したときだけつなぐ", async ({
  page,
}) => {
  const u = await signupViaApi();
  let paired = 0;
  const claim = claimFor(u);
  const srv = await fakeBridge(
    async (code) => {
      paired++;
      return claim(code);
    },
    { otherAccount: true },
  );
  try {
    await loginAs(page, u.token);
    await page.goto("/setup/bridge");
    // 今の画面は開いただけでは渡さない（ボタン 1 つ・K-57 の決め）。押すと Bridge が「別のアカウント」と断り、カードが理由を言う（K-1512）
    await expect(connectHere(page)).toBeVisible({ timeout: 20_000 });
    await connectHere(page).click();
    await expect(page.locator('[data-this-pc="other-account"]')).toContainText("別のアカウントとつながっています", {
      timeout: 20_000,
    });
    expect(paired, "押すまで切り替えない").toBe(0);
    await expect(liveRow(page), "黙ってつながない").toHaveCount(0);
    await page.locator('[data-this-pc="other-account"] [data-act="switch-account"]').click();
    await expect(liveRow(page)).toBeVisible({ timeout: 20_000 });
    expect(paired).toBe(1);
  } finally {
    srv.close();
  }
});
