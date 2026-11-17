// K-319「ログインと安全の画面を口につなぐ：2 段階認証を付ける・バックアップコード・パスワードを変える／決める・登録の直後の付けるまで進めない」の画面の試験（実 Chrome・実装より先に積む）。
//   正のモック：/dev/mock/f1/sec-forced・sec-forced-back（入口の枠）・sec-totp・sec-totp-error・sec-backup・sec-password-change・sec-password-set（外枠の中の小窓）。部品は features/F1/security/views.tsx。
//   口（getMySecurity・startTwoFactor（体 { password }）・confirmTwoFactor・changePassword・パスワードを決める口・stepUp・signOut・パスキーを付ける部品の口・外枠の口）は網の手前で差し替える。
//   パスワードを決める口は K-312 の setMyPassword（POST /api/v1/me/password・体 { new_password }）。印の立った人のほかの口の 403 の code は K-321 が決める（ここでは MFA_REQUIRED）。
//   代表の答え：パスキーだけの人もパスワードを決めて 2 段階を付けられる（②）・付けるまで進めないにログアウト（③）・戻されたら「入り方を 1 つ足してから使い始めます」（⑮）。
//   パスキーは CDP の仮の認証器（WebAuthn は IP を RP にできないので localhost の道で開く）。本人の Bridge（127.0.0.1:38617）にも届かせない。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test, type Browser, type Page, type Request, type Route } from "@playwright/test";
import {
  STILL_CSS,
  compareRows,
  mismatches,
  readVals,
  type FidelityPair,
} from "../../../../scripts/ci/fidelity_compare.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../../../..");
const ERRORS = (
  JSON.parse(readFileSync(join(ROOT, "07_qa/test-specs/errors.json"), "utf8")) as {
    errors: { id: string; message: string }[];
  }
).errors;
const msg = (id: string): string => ERRORS.find((e) => e.id === id)?.message ?? `(${id} が errors.json に無い)`;

const WS = "aaaaaaaa-0000-4000-8000-000000000319";
const ME = "11111111-0000-4000-8000-000000000319";
const SEC = 'section[aria-labelledby="security-title"]';
const BOX = '[data-part="auth-box"]';
const NOW = "2026-11-18T03:00:00Z";
const PW = "correct-horse-battery-1";
const NEW_PW = "new-horse-battery-22";
const SECRET = "JBSWY3DPEHPK3PXP";
const URI = `otpauth://totp/Kaname:takamoto?secret=${SECRET}&issuer=Kaname`;
const CODES = [
  "7kqm-2xpa",
  "q9rt-6lmv",
  "h2dw-8nce",
  "p5xb-3jfu",
  "m8zk-1tqs",
  "c4vn-7hry",
  "w6ge-9pld",
  "t3ja-5bxk",
  "r1uf-4mwz",
  "e7lc-2yqn",
];
const WIDTHS = [320, 375, 768, 1024, 1440] as const;
const MOCK_WIDTHS = [375, 768, 1440] as const;
const PK_FAIL = "パスキーを付けられませんでした。もう一度試すか、2 段階認証を使ってください";
const BACK = "入り方を 1 つ足してから使い始めます";

test.use({ timezoneId: "UTC" });

interface Sec {
  passkeys: { id: string; name: string; device: string; created_at: string; last_used_at: string | null }[];
  has_password: boolean;
  two_factor: boolean;
  backup_codes_left: number | null;
  mfa_pending: boolean;
}
const PK = {
  id: "pk1",
  name: "MacBook Pro（Touch ID）",
  device: "laptop",
  created_at: "2026-09-12T01:00:00Z",
  last_used_at: null,
};
const PASSWORD_ONLY: Sec = {
  passkeys: [],
  has_password: true,
  two_factor: false,
  backup_codes_left: null,
  mfa_pending: false,
};
const PASSWORD_2FA: Sec = { ...PASSWORD_ONLY, two_factor: true, backup_codes_left: 9 };
const PASSKEY_ONLY: Sec = {
  passkeys: [PK],
  has_password: false,
  two_factor: false,
  backup_codes_left: null,
  mfa_pending: false,
};
const PENDING: Sec = { ...PASSWORD_ONLY, mfa_pending: true };

type Reply = { status: number; body: unknown };
interface Mock {
  sec: Sec;
  reads: number;
  starts: Record<string, unknown>[];
  confirms: Record<string, unknown>[];
  passwords: Record<string, unknown>[];
  sets: Record<string, unknown>[];
  stepUps: Record<string, unknown>[];
  signOuts: number;
  regVerify: number;
  once: Partial<Record<"start" | "confirm" | "password", Reply>>;
  needStepUp: boolean;
}
const ok = (data: unknown): Reply => ({ status: 200, body: { data, meta: {} } });
const err = (status: number, code: string, message?: string): Reply => ({
  status,
  body: { error: code.toLowerCase(), code, message },
});
const fieldErr = (field: string, message: string): Reply => ({
  status: 422,
  body: { error: "validation_failed", code: "VALIDATION_ERROR", details: [{ field, message }] },
});
const b64 = (s: string) => Buffer.from(s).toString("base64url");

async function mockApi(page: Page, sec: Sec, o: Partial<Mock> = {}): Promise<Mock> {
  const m: Mock = {
    sec: structuredClone(sec),
    reads: 0,
    starts: [],
    confirms: [],
    passwords: [],
    sets: [],
    stepUps: [],
    signOuts: 0,
    regVerify: 0,
    once: {},
    needStepUp: false,
    ...o,
  };
  const take = (k: keyof Mock["once"]): Reply | undefined => {
    const v = m.once[k];
    delete m.once[k];
    return v;
  };
  await page.addInitScript((t) => window.localStorage.setItem("kaname.token", t), `tok-${WS}`);
  await page.route(/127\.0\.0\.1:38617/, (route) => route.fulfill({ status: 404, body: "" }));
  await page.route(/\/api\/(v1|auth-ext|auth)\//, async (route: Route, req: Request) => {
    const p = new URL(req.url()).pathname;
    const method = req.method();
    const body = () => (req.postDataJSON() as Record<string, unknown>) ?? {};
    let r: Reply = err(404, "NOT_FOUND");
    if (method === "GET" && p === "/api/v1/me/security") {
      m.reads += 1;
      r = ok({ ...m.sec, two_factor_required: m.sec.has_password && m.sec.passkeys.length === 0 });
    } else if (method === "POST" && p === "/api/v1/auth/step-up") {
      m.stepUps.push(body());
      m.needStepUp = false;
      r = ok({ step_up_at: NOW });
    } else if (method === "POST" && p === "/api/v1/auth/sign-out") {
      m.signOuts += 1;
      r = ok({ signed_out: true });
    } else if (method === "POST" && p === "/api/v1/me/two-factor/enable") {
      m.starts.push(body());
      r = take("start") ?? {
        status: 201,
        body: { data: { otpauth_uri: `${URI}&n=${m.starts.length}`, secret: SECRET } },
      };
    } else if (method === "POST" && p === "/api/v1/me/two-factor/confirm") {
      m.confirms.push(body());
      r = take("confirm") ?? ok({ backup_codes: CODES });
      if (r.status === 200) m.sec = { ...m.sec, two_factor: true, backup_codes_left: 10, mfa_pending: false };
    } else if (method === "PATCH" && p === "/api/v1/me/password") {
      m.passwords.push(body());
      r = m.needStepUp ? err(403, "STEP_UP_REQUIRED") : (take("password") ?? ok({ revoked: 2 }));
    } else if (method === "POST" && p === "/api/v1/me/password") {
      m.sets.push(body());
      m.sec = { ...m.sec, has_password: true };
      r = { status: 201, body: { data: { has_password: true } } };
    } else if (p === "/api/auth/passkey/generate-register-options") {
      r = {
        status: 200,
        body: {
          challenge: b64("k319-challenge"),
          rp: { name: "Kaname", id: new URL(page.url()).hostname },
          user: { id: b64(ME), name: "takamoto@example.com", displayName: "高本" },
          pubKeyCredParams: [{ type: "public-key", alg: -7 }],
          timeout: 60_000,
          attestation: "none",
          excludeCredentials: [],
          authenticatorSelection: { residentKey: "preferred", userVerification: "required" },
        },
      };
    } else if (p === "/api/auth/passkey/verify-registration") {
      m.regVerify += 1;
      m.sec = { ...m.sec, mfa_pending: false, passkeys: [PK] };
      r = { status: 200, body: { id: "pk1" } };
    } else if (m.sec.mfa_pending) {
      // 印の立った人は、自分の安全の設定・取り直し・ログアウトのほかの口が 403（入口の止めは K-321）
      r = err(403, "MFA_REQUIRED");
    } else if (p === "/api/auth-ext/me" || p === "/api/v1/me")
      r = ok({
        member_id: ME,
        tenant_id: WS,
        display_name: "高本",
        role_id: "owner",
        scope_id: null,
        workspace_name: "ENGINE BASE",
      });
    else if (p === "/api/v1/scopes") r = { status: 200, body: { data: [], meta: { limit: 200, writable: [] } } };
    else if (p === "/api/v1/approvals/queue")
      r = { status: 200, body: { data: [], meta: { limit: 20, counts: { total: 0 }, cursor: null } } };
    else if (p === "/api/v1/bridge/devices") r = ok([]);
    else if (p === "/api/v1/tickets") r = { status: 200, body: { data: [], meta: { limit: 50, cursor: null } } };
    await route.fulfill({ status: r.status, contentType: "application/json", body: JSON.stringify(r.body) });
  });
  return m;
}
const localUrl = (path: string): string => {
  const base = String(test.info().project.use.baseURL ?? "http://127.0.0.1:3123");
  return new URL(path, base.replace("127.0.0.1", "localhost")).toString();
};
async function open(page: Page, width = 1440, path = "/mfa-setup", local = false) {
  await page.clock.setFixedTime(new Date(NOW));
  await page.setViewportSize({ width, height: 1000 });
  const res = await page.goto(local ? localUrl(path) : path);
  expect(res?.status()).toBe(200);
}
async function openList(page: Page, width = 1440) {
  await open(page, width);
  await expect(page.locator(`${SEC} .k-sec-summary`)).toBeVisible();
}
async function authenticator(page: Page, verified = true) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("WebAuthn.enable");
  const { authenticatorId } = await cdp.send("WebAuthn.addVirtualAuthenticator", {
    options: {
      protocol: "ctap2",
      transport: "internal",
      hasResidentKey: true,
      hasUserVerification: true,
      isUserVerified: verified,
      automaticPresenceSimulation: true,
    },
  });
  if (!verified) await cdp.send("WebAuthn.setUserVerified", { authenticatorId, isUserVerified: false });
}
const row = (page: Page, text: string) => page.locator(`${SEC} .k-set-row`, { hasText: text }).first();
const totpDialog = (page: Page) => page.getByRole("dialog", { name: "2 段階認証を付ける" });
const backupDialog = (page: Page) => page.getByRole("dialog", { name: "バックアップコード" });
const pwDialog = (page: Page) => page.getByRole("dialog", { name: "パスワードを変える" });
const setDialog = (page: Page) => page.getByRole("dialog", { name: "パスワードを決める" });
const checkDialog = (page: Page) => page.getByRole("dialog", { name: "本人か確かめます" });
const box = (page: Page, i: number) => page.getByLabel(`確認のコード ${i} けた目`);
const choice = (page: Page, text: string) => page.locator(`${BOX} .k-auth-choice`, { hasText: text });

/** 2 段階の「付ける」→ 本人確認のパスワード → QR まで */
async function startTotp(page: Page, password = PW) {
  await row(page, "認証アプリ").getByRole("button", { name: "付ける", exact: true }).click();
  await confirmWith(page, password);
  await expect(totpDialog(page)).toBeVisible();
}
async function confirmWith(page: Page, password = PW) {
  await expect(checkDialog(page)).toContainText("2 段階認証を付ける前に、本人か確かめます");
  await checkDialog(page).getByLabel("パスワード", { exact: true }).fill(password);
  await checkDialog(page).getByRole("button", { name: "確かめる" }).click();
}
async function typeCode(page: Page, code: string) {
  await box(page, 1).click();
  await page.keyboard.type(code);
}

// ---------------------------------------------------------------- モックと本番の突き合わせ
const fromBox = (b: string) => ({
  max_width: 100_000,
  canvas: b,
  app: b,
  why: "外枠の帯や読み込みで箱の上の位置が変わり得るので、箱の中の並びを箱の上の端から比べる",
});
const same = (name: string, sel: string, props: string[], b: string): FidelityPair => ({
  name,
  role: name,
  canvas: sel,
  app: sel,
  props,
  y_from: fromBox(b),
});
const T = ["font-size", "font-weight", "color", "x", "y"];
const FORCED_PAIRS: FidelityPair[] = [
  {
    name: "箱",
    role: "箱",
    canvas: BOX,
    app: BOX,
    props: ["width", "padding-top", "padding-left", "row-gap", "background-color", "border-radius"],
  },
  same("見出し", `${BOX} h1`, [...T, "texts"], BOX),
  same("説明", `${BOX} .k-auth-lead`, [...T, "texts"], BOX),
  same("札", `${BOX} .k-auth-choice`, ["width", "height", "x", "y", "border-radius", "background-color", "texts"], BOX),
  same(
    "注の箱",
    `${BOX} .k-auth-note-box`,
    ["width", "x", "y", "background-color", "border-radius", "font-size", "texts"],
    BOX,
  ),
  same("ログアウト", `${BOX} .k-auth-alt button`, [...T, "texts"], BOX),
  {
    name: "足元",
    role: "足元",
    canvas: "nav.k-auth-foot",
    app: "nav.k-auth-foot",
    props: ["font-size", "column-gap", "texts"],
  },
];
const DLG = ".k-dialog";
const DIALOG_PAIRS: FidelityPair[] = [
  {
    name: "小窓",
    role: "小窓",
    canvas: DLG,
    app: DLG,
    props: ["width", "height", "x", "background-color", "border-radius", "padding-top"],
  },
  same("題", `${DLG} .k-dialog-title`, [...T, "texts"], DLG),
  same("補足", `${DLG} .k-dialog-sub`, [...T, "texts"], DLG),
  same("段の題", `${DLG} .k-set-step-title`, [...T, "texts"], DLG),
  same("段の丸", `${DLG} .k-set-step-dot`, ["width", "height", "x", "y", "background-color", "border-radius"], DLG),
  same("QR の箱", `${DLG} .k-auth-qr`, ["width", "height", "x", "y", "border-radius"], DLG),
  same("鍵の字の箱", `${DLG} .k-auth-secret`, ["font-size", "font-family", "background-color", "border-radius"], DLG),
  same("6 けたの枠", `${DLG} .k-login-code-box`, ["width", "height", "x", "y", "font-size", "border-radius"], DLG),
  same("知らせ", `${DLG} [role="alert"]`, ["font-size", "color", "x", "y", "texts"], DLG),
  same("コード", `${DLG} .k-backup-code`, ["width", "height", "x", "y", "font-size", "font-family"], DLG),
  same("コードの並び", `${DLG} .k-backup-codes`, ["width", "height", "x", "y", "column-gap", "row-gap"], DLG),
  same("項目名", `${DLG} label`, [...T, "texts"], DLG),
  same("欄", `${DLG} input:not(.k-login-code-box)`, ["width", "height", "x", "y", "font-size", "border-radius"], DLG),
  same(
    "注の箱",
    `${DLG} .k-auth-note-box`,
    ["width", "x", "y", "background-color", "border-radius", "font-size", "texts"],
    DLG,
  ),
  same(
    "ボタン",
    `${DLG} .k-dialog-actions button, ${DLG} button.k-btn`,
    ["height", "font-size", "color", "background-color", "border-radius"],
    DLG,
  ),
];
async function sameAsMock(
  page: Page,
  mockId: string,
  width: number,
  pairs: FidelityPair[],
  openApp: () => Promise<void>,
) {
  const mock = await page.context().newPage();
  await mock.route(/127\.0\.0\.1:38617/, (route) => route.fulfill({ status: 404, body: "" }));
  await mock.setViewportSize({ width, height: 1000 });
  const res = await mock.goto(`/dev/mock/f1/${mockId}`);
  expect(res?.status(), `モックの頁 /dev/mock/f1/${mockId}`).toBe(200);
  await mock.addStyleTag({ content: STILL_CSS });
  await mock.evaluate(() => document.fonts.ready);
  const canvasVals = await readVals(mock, pairs, "canvas");
  await mock.screenshot({ path: test.info().outputPath(`mock-${mockId}-${width}.png`), fullPage: true });
  await mock.close();
  await openApp();
  await page.addStyleTag({ content: STILL_CSS });
  await page.evaluate(() => document.fonts.ready);
  const appVals = await readVals(page, pairs, "app");
  await page.screenshot({ path: test.info().outputPath(`app-${mockId}-${width}.png`), fullPage: true });
  const rows = compareRows(pairs, canvasVals, appVals);
  expect(
    mismatches(rows),
    JSON.stringify(
      rows.filter((r) => !r.ok),
      null,
      1,
    ),
  ).toBe(0);
}
async function freshPage(browser: Browser): Promise<Page> {
  return (await browser.newContext({ timezoneId: "UTC" })).newPage();
}

// ---------------------------------------------------------------- 2 段階認証を付ける

test("K319-UI-001 パスワードのある人が「付ける」→ 本人確認のパスワード：startTwoFactor が 1 回（{ password }）・小窓の題・本人確認が済み・QR・鍵の字は 4 字ずつ・最初の枠に焦点", async ({
  page,
}) => {
  const m = await mockApi(page, PASSWORD_ONLY);
  await openList(page);
  await startTotp(page);
  expect(m.starts).toEqual([{ password: PW }]);
  const d = totpDialog(page);
  await expect(d.locator(".k-set-step-title").first()).toHaveText("本人確認");
  await expect(d.locator('.k-set-step-dot[data-state="done"]').first()).toBeVisible();
  await expect(d.getByRole("img", { name: "認証アプリで読み取る QR" })).toBeVisible();
  await expect(d.locator(".k-auth-secret")).toHaveText("JBSW Y3DP EHPK 3PXP");
  await expect(box(page, 1)).toBeFocused();
});

test("K319-UI-002 6 けた目を打つ：確かめの口が 1 回・バックアップコード 10 個・閉じると読み直して「付けている」「残り 10 個」", async ({
  page,
}) => {
  const m = await mockApi(page, PASSWORD_ONLY);
  await openList(page);
  await startTotp(page);
  await typeCode(page, "123456");
  await expect(backupDialog(page).locator(".k-backup-code")).toHaveCount(10);
  await expect(totpDialog(page)).toHaveCount(0);
  expect(m.confirms).toEqual([{ code: "123456" }]);
  await backupDialog(page).getByRole("button", { name: "保存したので閉じる" }).click();
  await expect(row(page, "認証アプリ").locator(".k-set-pill")).toHaveText("付けている");
  await expect(row(page, "認証アプリ")).toContainText("残り 10 個");
  expect(m.reads).toBe(2);
});

test("K319-UI-003 全角の数字を打つ・空白入りを貼る：どちらも確かめの口の code は半角の 6 けた", async ({
  page,
  context,
}) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  const m = await mockApi(page, PASSWORD_ONLY);
  await openList(page);
  await startTotp(page);
  await box(page, 1).click();
  await page.keyboard.insertText("１２３４５６");
  await expect.poll(() => m.confirms.length).toBe(1);
  await backupDialog(page).getByRole("button", { name: "保存したので閉じる" }).click();
  await page.unrouteAll({ behavior: "ignoreErrors" });
  const m2 = await mockApi(page, PASSWORD_ONLY);
  await openList(page);
  await startTotp(page);
  await box(page, 1).click();
  await page.evaluate(() => navigator.clipboard.writeText(" 123 456 "));
  await page.keyboard.press("ControlOrMeta+V");
  await expect.poll(() => m2.confirms.length).toBe(1);
  expect(m.confirms[0]).toEqual({ code: "123456" });
  expect(m2.confirms[0]).toEqual({ code: "123456" });
});

test("K319-UI-004 違う 6 けた（422・E-AUTH-004）：小窓の中に文・6 つの枠は空・最初の枠に焦点・小窓は閉じない", async ({
  page,
}) => {
  await mockApi(page, PASSWORD_ONLY, { once: { confirm: err(422, "E-AUTH-004", msg("E-AUTH-004")) } });
  await openList(page);
  await startTotp(page);
  await typeCode(page, "000000");
  await expect(totpDialog(page).locator('[role="alert"]')).toHaveText(msg("E-AUTH-004"));
  for (let i = 1; i <= 6; i += 1) await expect(box(page, i)).toHaveValue("");
  await expect(box(page, 1)).toBeFocused();
  await expect(totpDialog(page)).toBeVisible();
});

test("K319-UI-005 二度送り：6 けた目の直後に Enter でも確かめは 1 回／「変える」を 2 回続けて押しても変えるの口は 1 回", async ({
  page,
}) => {
  const m = await mockApi(page, PASSWORD_ONLY);
  await openList(page);
  await startTotp(page);
  await typeCode(page, "123456");
  await page.keyboard.press("Enter");
  await expect(backupDialog(page)).toHaveCount(1);
  expect(m.confirms).toHaveLength(1);
  await backupDialog(page).getByRole("button", { name: "保存したので閉じる" }).click();
  await openPw(page);
  await fillPw(page, PW, NEW_PW, NEW_PW);
  await pwDialog(page).getByRole("button", { name: "変える", exact: true }).dblclick();
  await expect(pwDialog(page)).toHaveCount(0);
  expect(m.passwords).toHaveLength(1);
});

test("K319-UI-006 パスワードの無い人が「付ける」：先にパスワードを決める → 本人確認は決めたパスワード → startTwoFactor 1 回 → QR", async ({
  page,
}) => {
  const m = await mockApi(page, PASSKEY_ONLY);
  await openList(page);
  await row(page, "認証アプリ").getByRole("button", { name: "付ける", exact: true }).click();
  await expect(setDialog(page)).toBeVisible();
  await setDialog(page).getByLabel("新しいパスワード", { exact: true }).fill(NEW_PW);
  await setDialog(page).getByLabel("もう一度", { exact: true }).fill(NEW_PW);
  await setDialog(page).getByRole("button", { name: "決める", exact: true }).click();
  await expect(setDialog(page)).toHaveCount(0);
  expect(m.sets).toEqual([{ new_password: NEW_PW }]);
  await confirmWith(page, NEW_PW);
  await expect(totpDialog(page).getByRole("img", { name: "認証アプリで読み取る QR" })).toBeVisible();
  expect(m.starts).toEqual([{ password: NEW_PW }]);
});

test("K319-UI-007 別のタブで先に付けた（409・E-AUTH-017）：小窓が閉じ、知らせに文・読み直して「付けている」", async ({
  page,
}) => {
  const m = await mockApi(page, PASSWORD_ONLY, { once: { start: err(409, "E-AUTH-017", msg("E-AUTH-017")) } });
  await openList(page);
  m.sec = { ...m.sec, two_factor: true, backup_codes_left: 10 };
  await row(page, "認証アプリ").getByRole("button", { name: "付ける", exact: true }).click();
  await confirmWith(page);
  await expect(page.getByText(msg("E-AUTH-017")).first()).toBeVisible();
  await expect(totpDialog(page)).toHaveCount(0);
  await expect(row(page, "認証アプリ").locator(".k-set-pill")).toHaveText("付けている");
});

test("K319-UI-008 本人確認で違うパスワード（422・欄 password）：欄の下に口の文・小窓は閉じない・QR は出ない", async ({
  page,
}) => {
  const wrong = "パスワードが違います";
  await mockApi(page, PASSWORD_ONLY, { once: { start: fieldErr("password", wrong) } });
  await openList(page);
  await row(page, "認証アプリ").getByRole("button", { name: "付ける", exact: true }).click();
  await confirmWith(page, "wrong-password-000");
  await expect(checkDialog(page)).toContainText(wrong);
  await expect(checkDialog(page)).toBeVisible();
  await expect(totpDialog(page)).toHaveCount(0);
  await expect(page).toHaveURL(/\/mfa-setup$/);
});

test("K319-UI-009 バックアップコードを閉じた後に再読み込み：コードは 0 個・一覧は「残り 10 個」", async ({ page }) => {
  await mockApi(page, PASSWORD_ONLY);
  await openList(page);
  await startTotp(page);
  await typeCode(page, "123456");
  await backupDialog(page).getByRole("button", { name: "保存したので閉じる" }).click();
  await expect(backupDialog(page)).toHaveCount(0);
  await page.reload();
  await expect(page.locator(`${SEC} .k-sec-summary`)).toBeVisible();
  await expect(page.locator(".k-backup-code")).toHaveCount(0);
  await expect(row(page, "認証アプリ")).toContainText("残り 10 個");
});

test("K319-UI-010 ダウンロード・写す・印刷：ファイル名と中身 10 行／clipboard に 10 行／print が 1 回。口は呼ばない", async ({
  page,
  context,
}) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.addInitScript(() => {
    (window as unknown as { __prints: number }).__prints = 0;
    window.print = () => {
      (window as unknown as { __prints: number }).__prints += 1;
    };
  });
  const m = await mockApi(page, PASSWORD_ONLY);
  await openList(page);
  await startTotp(page);
  await typeCode(page, "123456");
  const d = backupDialog(page);
  const before = { reads: m.reads, confirms: m.confirms.length, starts: m.starts.length };
  const dl = page.waitForEvent("download");
  await d.getByRole("button", { name: "ダウンロード（.txt）" }).click();
  const file = await dl;
  expect(file.suggestedFilename()).toBe("kaname-backup-codes.txt");
  const text = readFileSync((await file.path())!, "utf8");
  for (const c of CODES) expect(text).toContain(c);
  await d.getByRole("button", { name: "写す" }).click();
  const clip = await page.evaluate(() => navigator.clipboard.readText());
  expect(clip.split("\n").filter(Boolean)).toEqual(CODES);
  await d.getByRole("button", { name: "印刷" }).click();
  expect(await page.evaluate(() => (window as unknown as { __prints: number }).__prints)).toBe(1);
  expect({ reads: m.reads, confirms: m.confirms.length, starts: m.starts.length }).toEqual(before);
});

test("K319-UI-011 確かめは通ったが答えにコードが無い：バックアップコードの小窓は出ず、知らせ・札は「付けている」", async ({
  page,
}) => {
  await mockApi(page, PASSWORD_ONLY, { once: { confirm: ok({ backup_codes: null }) } });
  await openList(page);
  await startTotp(page);
  await typeCode(page, "123456");
  await expect(page.getByText("付きました。バックアップコードを作り直してください").first()).toBeVisible();
  await expect(backupDialog(page)).toHaveCount(0);
  await expect(row(page, "認証アプリ").locator(".k-set-pill")).toHaveText("付けている");
});

test("K319-UI-012 「やめる」→ もう一度「付ける」：確かめの口は 0 回・札はそのまま・付けるの口は 2 回目", async ({
  page,
}) => {
  const m = await mockApi(page, PASSWORD_ONLY);
  await openList(page);
  await startTotp(page);
  await totpDialog(page).getByRole("button", { name: "やめる" }).click();
  await expect(totpDialog(page)).toHaveCount(0);
  await expect(row(page, "認証アプリ").locator(".k-set-pill")).toHaveText("必須・付けていない");
  await startTotp(page);
  expect(m.confirms).toHaveLength(0);
  expect(m.starts).toHaveLength(2);
});

// ---------------------------------------------------------------- パスワードを変える・決める

async function openPw(page: Page) {
  await row(page, "使うなら 12 文字以上").getByRole("button", { name: "変える", exact: true }).click();
  await expect(pwDialog(page)).toBeVisible();
}
async function fillPw(page: Page, cur: string, next: string, again: string) {
  await pwDialog(page).getByLabel("今のパスワード", { exact: true }).fill(cur);
  await pwDialog(page).getByLabel("新しいパスワード", { exact: true }).fill(next);
  await pwDialog(page).getByLabel("もう一度", { exact: true }).fill(again);
}

test("K319-UI-013 パスワードを変えるの 3 つの欄：既定は隠す・見る隠すで切り替わる", async ({ page }) => {
  await mockApi(page, PASSWORD_2FA);
  await openList(page);
  await openPw(page);
  for (const label of ["今のパスワード", "新しいパスワード", "もう一度"]) {
    const f = pwDialog(page).getByLabel(label, { exact: true });
    await expect(f).toHaveAttribute("type", "password");
    const toggle = f.locator("xpath=ancestor::*[contains(@class,'k-field')][1]").getByRole("button");
    await toggle.click();
    await expect(f).toHaveAttribute("type", "text");
    await toggle.click();
    await expect(f).toHaveAttribute("type", "password");
  }
});

test("K319-UI-014 変える：口が 1 回・閉じて知らせ・この画面に残る", async ({ page }) => {
  const m = await mockApi(page, PASSWORD_2FA);
  await openList(page);
  await openPw(page);
  await fillPw(page, PW, NEW_PW, NEW_PW);
  await pwDialog(page).getByRole("button", { name: "変える", exact: true }).click();
  await expect(pwDialog(page)).toHaveCount(0);
  await expect(page.getByText("パスワードを変えました。ほかの端末と PC は入り直しになります").first()).toBeVisible();
  await expect(page).toHaveURL(/\/mfa-setup$/);
  expect(m.passwords).toEqual([{ current_password: PW, new_password: NEW_PW }]);
});

test("K319-UI-015 新しいパスワード 11 文字は E-VAL-005・2 つが違うと文・どちらも口は 0 回", async ({ page }) => {
  const m = await mockApi(page, PASSWORD_2FA);
  await openList(page);
  await openPw(page);
  await fillPw(page, PW, "a".repeat(11), "a".repeat(11));
  await pwDialog(page).getByRole("button", { name: "変える", exact: true }).click();
  await expect(pwDialog(page)).toContainText(msg("E-VAL-005"));
  await fillPw(page, PW, NEW_PW, `${NEW_PW}x`);
  await pwDialog(page).getByRole("button", { name: "変える", exact: true }).click();
  await expect(pwDialog(page)).toContainText("2 つのパスワードが違います");
  expect(m.passwords).toHaveLength(0);
});

test("K319-UI-016 今のパスワードが違う・漏れたパスワード（どちらも 422 と欄）：その欄の下に口の文・小窓は閉じず値は残る・ログインへ移らない", async ({
  page,
}) => {
  const wrong = "今のパスワードが違います";
  const leaked = "このパスワードは漏れたことがあるので使えません";
  const m = await mockApi(page, PASSWORD_2FA, { once: { password: fieldErr("current_password", wrong) } });
  await openList(page);
  await openPw(page);
  await fillPw(page, "wrong-password-000", NEW_PW, NEW_PW);
  await pwDialog(page).getByRole("button", { name: "変える", exact: true }).click();
  await expect(pwDialog(page)).toContainText(wrong);
  await expect(pwDialog(page).getByLabel("新しいパスワード", { exact: true })).toHaveValue(NEW_PW);
  m.once.password = fieldErr("new_password", leaked);
  await pwDialog(page).getByRole("button", { name: "変える", exact: true }).click();
  await expect(pwDialog(page)).toContainText(leaked);
  await expect(pwDialog(page)).toBeVisible();
  await expect(page).toHaveURL(/\/mfa-setup$/);
});

test("K319-UI-017 変えるが 403（取り直し）：小窓の字・stepUp の後に変えるの口がもう 1 回だけ", async ({ page }) => {
  const m = await mockApi(page, PASSWORD_2FA, { needStepUp: true });
  await openList(page);
  await openPw(page);
  await fillPw(page, PW, NEW_PW, NEW_PW);
  await pwDialog(page).getByRole("button", { name: "変える", exact: true }).click();
  const d = checkDialog(page);
  await expect(d).toContainText("パスワードを変える前に、本人か確かめます");
  await d.getByLabel("パスワード", { exact: true }).fill(PW);
  await d.getByLabel("確認のコード 1 けた目").fill("123456");
  await d.getByRole("button", { name: "確かめる" }).click();
  await expect(page.getByText("パスワードを変えました。ほかの端末と PC は入り直しになります").first()).toBeVisible();
  expect(m.passwords).toHaveLength(2);
});

test("K319-UI-018 パスワードの無い人が「決める」：今の欄が無い・決める口が 1 回・札「使っている」・ボタン「変える」・2 段階は押せる・「要りません」が無い", async ({
  page,
}) => {
  const m = await mockApi(page, PASSKEY_ONLY);
  await openList(page);
  await expect(page.locator(SEC).getByText("要りません")).toHaveCount(0);
  await expect(row(page, "認証アプリ").getByRole("button", { name: "付ける", exact: true })).toBeEnabled();
  await row(page, "使うなら 12 文字以上").getByRole("button", { name: "決める", exact: true }).click();
  const d = setDialog(page);
  await expect(d.locator(".k-dialog-title")).toHaveText("パスワードを決める");
  await expect(d.getByLabel("今のパスワード", { exact: true })).toHaveCount(0);
  await d.getByLabel("新しいパスワード", { exact: true }).fill(NEW_PW);
  await d.getByLabel("もう一度", { exact: true }).fill(NEW_PW);
  await d.getByRole("button", { name: "決める", exact: true }).click();
  await expect(d).toHaveCount(0);
  expect(m.sets).toEqual([{ new_password: NEW_PW }]);
  expect(m.passwords).toHaveLength(0);
  await expect(row(page, "使うなら 12 文字以上").locator(".k-set-pill")).toHaveText("使っている");
  await expect(row(page, "使うなら 12 文字以上").getByRole("button", { name: "変える", exact: true })).toBeVisible();
});

// ---------------------------------------------------------------- 付けるまで進めない

test("K319-UI-019 印の立った人：外枠と第 2 ナビが無く、入口の枠に h1・札 2 つ・注・ログアウト・足元は困ったとき・戻された知らせは無い", async ({
  page,
}) => {
  await mockApi(page, PENDING);
  await open(page);
  await expect(page.locator(`${BOX} h1`)).toHaveText("入り方を 1 つ足してください");
  await expect(page.getByRole("navigation", { name: "自分の設定の中" })).toHaveCount(0);
  await expect(page.locator(SEC)).toHaveCount(0);
  expect((await page.locator(`${BOX} .k-auth-choice`).allInnerTexts()).map((t) => t.split("\n")[0]!.trim())).toEqual([
    "パスキーを付ける（おすすめ）",
    "2 段階認証を付ける",
  ]);
  await expect(page.locator(`${BOX} .k-auth-note-box`).last()).toContainText(
    "付け終わるまで、ほかの画面には進めません。",
  );
  await expect(page.locator(BOX).getByRole("button", { name: "ログアウト", exact: true })).toBeVisible();
  await expect(page.locator(BOX).getByText(BACK)).toHaveCount(0);
  const foot = page.getByRole("navigation", { name: "Kaname について" });
  expect((await foot.getByRole("link").allInnerTexts()).map((x) => x.trim())).toEqual(["困ったとき"]);
});

test("K319-UI-020 印の立った人が /tickets を開く：/mfa-setup?next=%2Ftickets&back=1 へ移り、戻された知らせが出る", async ({
  page,
}) => {
  await mockApi(page, PENDING);
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto("/tickets");
  await expect(page).toHaveURL(/\/mfa-setup\?next=%2Ftickets&back=1$/);
  await expect(page.locator(`${BOX} h1`)).toHaveText("入り方を 1 つ足してください");
  await expect(page.locator(BOX).getByText(BACK)).toBeVisible();
});

test("K319-UI-021 付けるまで進めない → パスキーを付ける：確かめの口が 1 回・印が下りて /tickets へ", async ({
  page,
}) => {
  const m = await mockApi(page, PENDING);
  await page.goto(localUrl("/login"));
  await authenticator(page);
  await open(page, 1440, `/mfa-setup?next=${encodeURIComponent("/tickets")}`, true);
  await choice(page, "パスキーを付ける").click();
  await page.getByRole("dialog", { name: "パスキーを足す" }).getByRole("button", { name: "足す", exact: true }).click();
  await expect(page).toHaveURL(/\/tickets$/);
  expect(m.regVerify).toBe(1);
});

test("K319-UI-022 付けるまで進めない → 2 段階 → 本人確認 → 6 けた → 閉じる：next へ、next が無ければ /", async ({
  page,
}) => {
  const cases: [string, RegExp][] = [
    [`/mfa-setup?next=${encodeURIComponent("/tickets")}`, /\/tickets$/],
    ["/mfa-setup", /\/$/],
  ];
  for (const [path, want] of cases) {
    await page.unrouteAll({ behavior: "ignoreErrors" });
    await mockApi(page, PENDING);
    await open(page, 1440, path);
    await choice(page, "2 段階認証を付ける").click();
    await confirmWith(page);
    await expect(totpDialog(page)).toBeVisible();
    await typeCode(page, "123456");
    await backupDialog(page).getByRole("button", { name: "保存したので閉じる" }).click();
    await expect(page).toHaveURL(want);
  }
});

test("K319-UI-023 付けるまで進めない × 端末がやめた／パスキーに対応していないブラウザ", async ({ page, browser }) => {
  const m = await mockApi(page, PENDING);
  await page.goto(localUrl("/login"));
  await authenticator(page, false);
  await open(page, 1440, "/mfa-setup", true);
  await choice(page, "パスキーを付ける").click();
  await page.getByRole("dialog", { name: "パスキーを足す" }).getByRole("button", { name: "足す", exact: true }).click();
  await expect(page.getByText(PK_FAIL).first()).toBeVisible();
  await expect(page).toHaveURL(/\/mfa-setup/);
  expect(m.regVerify).toBe(0);

  const p = await freshPage(browser);
  await p.addInitScript(() => {
    // @ts-expect-error 試験のために WebAuthn を消す
    delete window.PublicKeyCredential;
  });
  await mockApi(p, PENDING);
  await open(p);
  const pk = choice(p, "パスキーを付ける");
  await expect(pk).toContainText("このブラウザはパスキーに対応していません。2 段階認証を使ってください");
  await expect(pk).toHaveAttribute("aria-disabled", "true");
  await choice(p, "2 段階認証を付ける").click();
  await expect(checkDialog(p)).toBeVisible();
  await p.context().close();
});

test("K319-UI-024 付けるまで進めないの「ログアウト」：signOut が 1 回・/login へ・ほかの口は呼ばない", async ({
  page,
}) => {
  const m = await mockApi(page, PENDING);
  await open(page);
  await expect(page.locator(`${BOX} h1`)).toHaveText("入り方を 1 つ足してください");
  const reads = m.reads;
  await page.locator(BOX).getByRole("button", { name: "ログアウト", exact: true }).click();
  await expect(page).toHaveURL(/\/login(\?|$)/);
  expect(m.signOuts).toBe(1);
  expect(m.reads).toBe(reads);
  expect(m.starts).toHaveLength(0);
});

test("K319-UI-025 付けるまで進めない × next が外の道：付け終わっても外へ出ず / へ", async ({ page }) => {
  await mockApi(page, PENDING);
  await open(page, 1440, `/mfa-setup?next=${encodeURIComponent("https://evil.example/x")}`);
  await choice(page, "2 段階認証を付ける").click();
  await confirmWith(page);
  await typeCode(page, "123456");
  await backupDialog(page).getByRole("button", { name: "保存したので閉じる" }).click();
  await expect(page).toHaveURL(/^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?\/$/);
});

test("K319-UI-026 付けるまで進めないの途中でログインが切れた（401）→ 入り直して開くと付けるまで進めないから続く", async ({
  page,
}) => {
  const m = await mockApi(page, PENDING, { once: { start: err(401, "UNAUTHENTICATED") } });
  await open(page);
  await choice(page, "2 段階認証を付ける").click();
  await confirmWith(page);
  await expect(page).toHaveURL(/\/login\?next=%2Fmfa-setup/);
  await open(page);
  await expect(page.locator(`${BOX} h1`)).toHaveText("入り方を 1 つ足してください");
  await choice(page, "2 段階認証を付ける").click();
  await confirmWith(page);
  await expect(totpDialog(page).getByRole("img", { name: "認証アプリで読み取る QR" })).toBeVisible();
  expect(m.starts).toHaveLength(2);
});

// ---------------------------------------------------------------- モックと本番・幅

for (const width of MOCK_WIDTHS) {
  test(`K319-UI-027 モックと本番の付けるまで進めない（sec-forced・sec-forced-back・幅 ${width}）：組の値が全部同じ`, async ({
    browser,
  }) => {
    const cases: [string, string][] = [
      ["sec-forced", "/mfa-setup"],
      ["sec-forced-back", `/mfa-setup?next=${encodeURIComponent("/tickets")}&back=1`],
    ];
    for (const [id, path] of cases) {
      const p = await freshPage(browser);
      await mockApi(p, PENDING);
      const pairs: FidelityPair[] = [
        ...FORCED_PAIRS,
        same("知らせ", `${BOX} h1 + .k-auth-note-box`, ["width", "x", "y", "texts"], BOX),
      ];
      await sameAsMock(p, id, width, pairs, async () => {
        await open(p, width, path);
        await expect(p.locator(`${BOX} h1`)).toHaveText("入り方を 1 つ足してください");
      });
      await p.context().close();
    }
  });

  test(`K319-UI-028 モックと本番の小窓（sec-totp・sec-totp-error・sec-backup・sec-password-change・sec-password-set・幅 ${width}）：組の値が全部同じ`, async ({
    browser,
  }) => {
    // QR の中身・鍵の字・コードの字は見本と違うので比べない（DIALOG_PAIRS の QR の箱・鍵の字の箱・コードは texts を持たない。形と並びを比べる）
    const cases: [string, Sec, Partial<Mock>, (p: Page) => Promise<void>][] = [
      [
        "sec-totp",
        PASSWORD_ONLY,
        {},
        async (p) => {
          await startTotp(p);
          await box(p, 1).click();
          await p.keyboard.type("51");
        },
      ],
      [
        "sec-totp-error",
        PASSWORD_ONLY,
        { once: { confirm: err(422, "E-AUTH-004", msg("E-AUTH-004")) } },
        async (p) => {
          await startTotp(p);
          await typeCode(p, "000000");
          await expect(totpDialog(p).locator('[role="alert"]')).toBeVisible();
        },
      ],
      [
        "sec-backup",
        PASSWORD_ONLY,
        {},
        async (p) => {
          await startTotp(p);
          await typeCode(p, "123456");
          await expect(backupDialog(p)).toBeVisible();
        },
      ],
      ["sec-password-change", PASSWORD_2FA, {}, (p) => openPw(p)],
      [
        "sec-password-set",
        PASSKEY_ONLY,
        {},
        (p) => row(p, "使うなら 12 文字以上").getByRole("button", { name: "決める", exact: true }).click(),
      ],
    ];
    for (const [id, sec, o, act] of cases) {
      const p = await freshPage(browser);
      await mockApi(p, sec, o);
      await sameAsMock(p, id, width, DIALOG_PAIRS, async () => {
        await openList(p, width);
        await act(p);
        await expect(p.locator(".k-dialog").last()).toBeVisible();
      });
      await p.context().close();
    }
  });
}

test("K319-UI-029 幅 320〜1440：付けるまで進めない・2 段階・バックアップコード・パスワードを変えるで横溢れ 0・小窓が画面の中", async ({
  page,
}) => {
  const over = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  const inView = async () => {
    const b = await page.locator(".k-dialog").last().boundingBox();
    const w = await page.evaluate(() => window.innerWidth);
    expect(b!.x).toBeGreaterThanOrEqual(0);
    expect(b!.x + b!.width).toBeLessThanOrEqual(w + 0.5);
  };
  for (const w of WIDTHS) {
    await page.unrouteAll({ behavior: "ignoreErrors" });
    await mockApi(page, PENDING);
    await open(page, w);
    expect(await over(), `幅 ${w} 付けるまで進めない`).toBe(0);
    await choice(page, "2 段階認証を付ける").click();
    await confirmWith(page);
    await inView();
    expect(await over(), `幅 ${w} 2 段階`).toBe(0);
    await typeCode(page, "123456");
    await expect(backupDialog(page)).toBeVisible();
    await inView();
    const codes = await page
      .locator(".k-backup-code")
      .evaluateAll((els) => els.map((e) => e.getBoundingClientRect().right));
    expect(Math.max(...codes)).toBeLessThanOrEqual(w + 0.5);
    expect(await over(), `幅 ${w} バックアップコード`).toBe(0);
    await page.unrouteAll({ behavior: "ignoreErrors" });
    await mockApi(page, PASSWORD_2FA);
    await openList(page, w);
    await openPw(page);
    await inView();
    expect(await over(), `幅 ${w} パスワードを変える`).toBe(0);
  }
});

test("K319-UI-030 確かめの口が 500：小窓の中に E-PAGE-003・枠は空・閉じない・札はそのまま", async ({ page }) => {
  await mockApi(page, PASSWORD_ONLY, { once: { confirm: err(500, "E-PAGE-003", msg("E-PAGE-003")) } });
  await openList(page);
  await startTotp(page);
  await typeCode(page, "123456");
  await expect(totpDialog(page)).toContainText(msg("E-PAGE-003"));
  for (let i = 1; i <= 6; i += 1) await expect(box(page, i)).toHaveValue("");
  await totpDialog(page).getByRole("button", { name: "やめる" }).click();
  await expect(row(page, "認証アプリ").locator(".k-set-pill")).toHaveText("必須・付けていない");
});
