// K-318「ログインと安全の画面（外枠の中）を口につなぐ：一覧・パスキーを足す・名前を変える・外す・本人確認の取り直し」の画面の試験（実 Chrome・実装より先に積む）。
//   正のモック：/dev/mock/f1/sec-passkey・sec-password・sec-password-2fa・sec-add・sec-add-dup・sec-rename・sec-remove・sec-remove-last・sec-stepup
//     （本番と同じ部品 features/F1/security/views.tsx）。外枠は TicketShell・第 2 ナビは MeSub（current="login"）。
//   口（getMySecurity・renamePasskey・deletePasskey・stepUp・パスキーを付ける部品の口・外枠の口）は網の手前で差し替える。
//   パスキーは CDP の仮の認証器。WebAuthn は IP の宛先を RP にできないので、パスキーを付ける行は localhost の道で開く。
//   本人の Bridge（127.0.0.1:38617）にも届かせない（網の手前で 404）。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { expect, test, type Browser, type CDPSession, type Page, type Request, type Route } from "@playwright/test";
import {
  STILL_CSS,
  compareRows,
  mismatches,
  readVals,
  type FidelityPair,
} from "../../../../scripts/ci/fidelity_compare.mjs";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const WS = "aaaaaaaa-0000-4000-8000-000000000318";
const ME = "11111111-0000-4000-8000-000000000318";
const SEC = 'section[aria-labelledby="security-title"]';
const DIALOG = '[role="dialog"], [role="alertdialog"]';
const WIDTHS = [320, 375, 768, 1024, 1440] as const;
const MOCK_WIDTHS = [375, 768, 1440] as const;
const NOW = "2026-11-18T03:00:00Z"; // 日本の 11/18 12:00
const PK_FAIL = "パスキーを付けられませんでした。もう一度試すか、2 段階認証を使ってください";
const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../../../..");
/** 文は正本（07_qa/test-specs/errors.json）から引く。E-AUTH-015・016・018 は K-309 が足す */
const ERRORS = (
  JSON.parse(readFileSync(join(ROOT, "07_qa/test-specs/errors.json"), "utf8")) as {
    errors: { id: string; message: string }[];
  }
).errors;
const msg = (id: string): string => ERRORS.find((e) => e.id === id)?.message ?? `(${id} が errors.json に無い)`;

test.use({ timezoneId: "UTC" });

interface Pk {
  id: string;
  name: string;
  device: "laptop" | "phone";
  created_at: string;
  last_used_at: string | null;
}
interface Sec {
  passkeys: Pk[];
  has_password: boolean;
  two_factor: boolean;
  backup_codes_left: number | null;
  mfa_pending?: boolean;
}
const PK1: Pk = {
  id: "pk1",
  name: "MacBook Pro（Touch ID）",
  device: "laptop",
  created_at: "2026-09-12T01:00:00Z",
  last_used_at: "2026-11-18T00:30:00Z",
};
const PK2: Pk = {
  id: "pk2",
  name: "iPhone（Face ID）",
  device: "phone",
  created_at: "2026-09-12T02:00:00Z",
  last_used_at: "2026-11-01T03:00:00Z",
};
const PASSKEY_USER: Sec = { passkeys: [PK1, PK2], has_password: false, two_factor: false, backup_codes_left: null };
const PASSWORD_ONLY: Sec = { passkeys: [], has_password: true, two_factor: false, backup_codes_left: null };
const PASSWORD_2FA: Sec = { passkeys: [], has_password: true, two_factor: true, backup_codes_left: 9 };
const PW_2FA_2PK: Sec = { ...PASSWORD_2FA, passkeys: [PK1, PK2] };
const PW_2PK: Sec = { ...PASSWORD_ONLY, passkeys: [PK1, PK2] };

type Reply = { status: number; body: unknown };
interface Mock {
  sec: Sec;
  reads: number;
  sessionsCalls: number;
  regOptions: number;
  regVerify: { name?: string }[];
  renames: { id: string; body: unknown }[];
  deletes: string[];
  stepUps: Record<string, unknown>[];
  /** 次の答えを差し替える（1 回だけ） */
  once: Partial<Record<"read" | "delete" | "rename" | "verify" | "stepUp", Reply>>;
  /** 外すが取り直しを求める（stepUp が通るまで 403） */
  needStepUp: boolean;
  holdRead: boolean;
}
const ok = (data: unknown): Reply => ({ status: 200, body: { data, meta: {} } });
const err = (status: number, code: string, message?: string): Reply => ({
  status,
  body: { error: code.toLowerCase(), code, message },
});
const never = () => new Promise<never>(() => undefined);
const b64 = (s: string) => Buffer.from(s).toString("base64url");

async function mockApi(page: Page, sec: Sec, o: Partial<Mock> = {}): Promise<Mock> {
  const m: Mock = {
    sec: structuredClone(sec),
    reads: 0,
    sessionsCalls: 0,
    regOptions: 0,
    regVerify: [],
    renames: [],
    deletes: [],
    stepUps: [],
    once: {},
    needStepUp: false,
    holdRead: false,
    ...o,
  };
  await page.addInitScript((t) => window.localStorage.setItem("kaname.token", t), `tok-${WS}`);
  await page.route(/127\.0\.0\.1:38617/, (route) => route.fulfill({ status: 404, body: "" }));
  await page.route(/\/api\/(v1|auth-ext|auth)\//, async (route: Route, req: Request) => {
    const u = new URL(req.url());
    const p = u.pathname;
    const method = req.method();
    let r: Reply = err(404, "NOT_FOUND");
    const take = (k: keyof Mock["once"]): Reply | undefined => {
      const v = m.once[k];
      delete m.once[k];
      return v;
    };
    if (p === "/api/auth-ext/me" || p === "/api/v1/me")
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
    else if (p.startsWith("/api/v1/me/sessions")) {
      m.sessionsCalls += 1;
      r = ok([]);
    } else if (method === "GET" && p === "/api/v1/me/security") {
      m.reads += 1;
      if (m.holdRead) return never();
      r =
        take("read") ??
        ok({
          ...m.sec,
          two_factor_required: m.sec.has_password && m.sec.passkeys.length === 0,
          mfa_pending: m.sec.mfa_pending ?? false,
        });
    } else if (p === "/api/auth/passkey/generate-register-options") {
      m.regOptions += 1;
      const host = new URL(page.url()).hostname;
      r = {
        status: 200,
        body: {
          challenge: b64(`k318-challenge-${m.regOptions}`),
          rp: { name: "Kaname", id: host },
          user: { id: b64(ME), name: "takamoto@example.com", displayName: "高本" },
          pubKeyCredParams: [{ type: "public-key", alg: -7 }],
          timeout: 60_000,
          attestation: "none",
          excludeCredentials: [],
          authenticatorSelection: { residentKey: "preferred", userVerification: "required" },
        },
      };
    } else if (p === "/api/auth/passkey/verify-registration") {
      const body = (req.postDataJSON() as { name?: string } | null) ?? {};
      m.regVerify.push(body);
      r = take("verify") ?? { status: 200, body: { id: `pk${m.sec.passkeys.length + 1}`, name: body.name } };
      if (r.status === 200)
        m.sec.passkeys = [
          ...m.sec.passkeys,
          {
            id: `pk${m.sec.passkeys.length + 1}`,
            name: body.name ?? "",
            device: "laptop",
            created_at: NOW,
            last_used_at: null,
          },
        ];
    } else if (method === "PATCH" && p.startsWith("/api/v1/me/passkeys/")) {
      const id = p.split("/").pop()!;
      const body = req.postDataJSON() as { name: string };
      m.renames.push({ id, body });
      r = take("rename") ?? ok({ id, name: body.name });
      if (r.status === 200) m.sec.passkeys = m.sec.passkeys.map((k) => (k.id === id ? { ...k, name: body.name } : k));
    } else if (method === "DELETE" && p.startsWith("/api/v1/me/passkeys/")) {
      const id = p.split("/").pop()!;
      m.deletes.push(id);
      const once = take("delete");
      if (once) r = once;
      else if (m.needStepUp) r = err(403, "STEP_UP_REQUIRED");
      else {
        m.sec.passkeys = m.sec.passkeys.filter((k) => k.id !== id);
        r = { status: 204, body: null };
      }
    } else if (method === "POST" && p === "/api/v1/auth/step-up") {
      const body = (req.postDataJSON() as Record<string, unknown>) ?? {};
      m.stepUps.push(body);
      r = take("stepUp") ?? ok({ step_up_at: NOW });
      if (r.status === 200) m.needStepUp = false;
    }
    if (r.status === 204) return route.fulfill({ status: 204, body: "" });
    await route.fulfill({ status: r.status, contentType: "application/json", body: JSON.stringify(r.body) });
  });
  return m;
}

/** WebAuthn は IP を RP にできないので localhost の道で開く */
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
async function openList(page: Page, width = 1440, local = false) {
  await open(page, width, "/mfa-setup", local);
  await expect(page.locator(`${SEC} h1`)).toHaveText("ログインと安全");
  await expect(page.locator(`${SEC} .k-sec-summary`)).toBeVisible();
}
async function authenticator(page: Page, verified = true): Promise<CDPSession> {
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
  return cdp;
}
const row = (page: Page, name: string) => page.locator(`${SEC} .k-set-row`, { hasText: name });
const pill = (page: Page, rowName: string) => row(page, rowName).first().locator(".k-set-pill");
const dialog = (page: Page) => page.locator(DIALOG).last();
const btn = (page: Page, sel: string, name: string) => page.locator(sel).getByRole("button", { name, exact: true });

// ---------------------------------------------------------------- モックと本番の突き合わせ
const fromBox = (box: string) => ({
  max_width: 100_000,
  canvas: box,
  app: box,
  why: "外枠の帯や読み込みで本文と小窓の上の位置が変わり得るので、箱の中の並びを箱の上の端から比べる",
});
const same = (name: string, sel: string, props: string[], box: string): FidelityPair => ({
  name,
  role: name,
  canvas: sel,
  app: sel,
  props,
  y_from: fromBox(box),
});
const T = ["font-size", "font-weight", "color", "x", "y"];
const BODY_PAIRS: FidelityPair[] = [
  same("見出し", `${SEC} h1`, [...T, "texts"], SEC),
  same("補足", `${SEC} .k-desc`, [...T, "texts"], SEC),
  same(
    "まとめ",
    `${SEC} .k-sec-summary`,
    ["width", "height", "x", "y", "background-color", "border-radius", "texts"],
    SEC,
  ),
  same("カード", `${SEC} .k-set-card`, ["width", "height", "x", "y", "background-color", "border-radius"], SEC),
  same("カードの見出し", `${SEC} .k-set-card-head`, [...T, "texts"], SEC),
  same("行", `${SEC} .k-set-row`, ["width", "height", "x", "y", "padding-top", "padding-left"], SEC),
  same("行の名前", `${SEC} .k-set-name`, [...T, "texts"], SEC),
  same("行の字", `${SEC} .k-set-detail`, T, SEC),
  same("札", `${SEC} .k-set-pill`, ["font-size", "color", "background-color", "border-radius", "height", "texts"], SEC),
  same(
    "行のボタン",
    `${SEC} .k-set-btn`,
    ["height", "font-size", "color", "background-color", "border-radius", "texts"],
    SEC,
  ),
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
  same("補足", `${DLG} .k-dialog-sub, ${DLG} .k-dialog-desc`, [...T, "texts"], DLG),
  same("注意", `${DLG} .k-dialog-caution`, ["width", "x", "y", "background-color", "color", "texts"], DLG),
  same("項目名", `${DLG} label`, [...T, "texts"], DLG),
  same("欄", `${DLG} input`, ["width", "height", "x", "y", "font-size", "border-radius", "background-color"], DLG),
  same("6 けたの枠", `${DLG} .k-login-code-box`, ["width", "height", "x", "y", "font-size", "border-radius"], DLG),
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
  await mock.clock.setFixedTime(new Date(NOW));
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
  const ctx = await browser.newContext({ timezoneId: "UTC" });
  return ctx.newPage();
}

// ---------------------------------------------------------------- 行

test("K318-UI-001 パスキーの人で開く：外枠・パンくず・第 2 ナビの今の項目・h1・まとめ・札・パスキーの 2 行・口は 1 回", async ({
  page,
}) => {
  const m = await mockApi(page, PASSKEY_USER);
  await openList(page);
  await expect(
    page.getByRole("navigation", { name: "自分の設定の中" }).getByRole("link", { name: "ログインと安全" }),
  ).toHaveAttribute("aria-current", "page");
  await expect(page.getByText("自分の設定").first()).toBeVisible();
  await expect(page.locator(`${SEC} .k-sec-summary`)).toContainText("安全な状態です");
  await expect(page.locator(`${SEC} .k-sec-summary`)).toContainText("パスキーで入っている");
  await expect(pill(page, "指や顔で入る")).toHaveText("2 つ");
  await expect(pill(page, "使うなら 12 文字以上")).toHaveText("使っていない");
  await expect(row(page, "MacBook Pro（Touch ID）")).toContainText("9/12 に作った ・ 最後に使った 今日 09:30");
  await expect(row(page, "iPhone（Face ID）")).toHaveCount(1);
  expect(m.reads).toBe(1);
});

test("K318-UI-002 パスワードだけの人：まとめは足りない（warn）・2 段階の札「必須・付けていない」・パスキーのカードが無い", async ({
  page,
}) => {
  await mockApi(page, PASSWORD_ONLY);
  await openList(page);
  await expect(page.locator(`${SEC} .k-sec-summary`)).toContainText("入り方を 1 つ足してください");
  await expect(page.locator(`${SEC} .k-sec-summary`)).toHaveAttribute("data-tone", "warn");
  await expect(pill(page, "認証アプリ")).toHaveText("必須・付けていない");
  await expect(page.locator(`${SEC} #sec-passkeys`)).toHaveCount(0);
});

test("K318-UI-003 パスワードと 2 段階：札「付けている」・残り 9 個・「外す」「コードを作り直す」は押せず口を呼ばない", async ({
  page,
}) => {
  const m = await mockApi(page, PASSWORD_2FA);
  await openList(page);
  await expect(pill(page, "認証アプリ")).toHaveText("付けている");
  await expect(row(page, "認証アプリ")).toContainText("バックアップコード 残り 9 個");
  for (const name of ["外す", "コードを作り直す"]) {
    const b = row(page, "認証アプリ").getByRole("button", { name, exact: true });
    await expect(b).toBeDisabled();
    await b.click({ force: true });
  }
  await expect(page.locator(DIALOG)).toHaveCount(0);
  expect(m.reads).toBe(1);
});

test("K318-UI-004 流れ F10 とまだの物はグレー：端末と記録の行は data-off で準備中・端末の口は 0 回・切るボタンは押せない・パスキーだけの人でも「要りません」の字が無い", async ({
  page,
}) => {
  for (const sec of [PASSWORD_ONLY, PASSKEY_USER]) {
    await page.unrouteAll({ behavior: "ignoreErrors" });
    const m = await mockApi(page, sec);
    await openList(page);
    for (const name of ["入っている端末の一覧", "安全の記録"]) {
      await expect(row(page, name)).toHaveAttribute("data-off", "");
      await expect(row(page, name)).toContainText("準備中");
    }
    await expect(page.locator(SEC).getByRole("button", { name: "この端末以外をすべて切る" })).toBeDisabled();
    await expect(page.locator(SEC).getByText("要りません")).toHaveCount(0);
    expect(m.sessionsCalls).toBe(0);
  }
});

test("K318-UI-005 時刻の書き方：最後に使っていないパスキーは作った日だけ・きのう使ったパスキーは「最後に使った 11/17」（日本の日付）", async ({
  page,
}) => {
  await mockApi(page, {
    ...PASSWORD_2FA,
    passkeys: [
      { id: "a", name: "新しい Mac", device: "laptop", created_at: "2026-11-17T05:00:00Z", last_used_at: null },
      {
        id: "b",
        name: "きのうの iPhone",
        device: "phone",
        created_at: "2026-10-03T05:00:00Z",
        last_used_at: "2026-11-17T14:00:00Z",
      },
    ],
  });
  await openList(page);
  await expect(row(page, "新しい Mac").locator(".k-set-detail")).toHaveText("11/17 に作った");
  await expect(row(page, "きのうの iPhone").locator(".k-set-detail")).toHaveText("10/3 に作った ・ 最後に使った 11/17");
});

test("K318-UI-006 「足す」で小窓：名前の既定は <OS>（<ブラウザ>）の形・40 文字まで", async ({ page }) => {
  await mockApi(page, PASSKEY_USER);
  await openList(page);
  await row(page, "指や顔で入る").getByRole("button", { name: "足す", exact: true }).click();
  await expect(dialog(page).locator(".k-dialog-title")).toHaveText("パスキーを足す");
  const name = dialog(page).getByLabel("名前", { exact: true });
  await expect(name).toHaveValue(/^(Mac|Windows|Linux|iPhone|iPad|Android|ChromeOS)（(Chrome|Edge|Safari|Firefox)）$/);
  await expect(name).toHaveAttribute("maxlength", "40");
});

test("K318-UI-007 小窓の「足す」：部品の口が 1 回ずつ・名前は欄の値・小窓が閉じ、読み直した札が 3 つ", async ({
  page,
}) => {
  const m = await mockApi(page, PASSKEY_USER);
  await openList(page, 1440, true);
  await authenticator(page);
  await row(page, "指や顔で入る").getByRole("button", { name: "足す", exact: true }).click();
  await dialog(page).getByLabel("名前", { exact: true }).fill("仕事の Mac");
  await btn(page, DIALOG, "足す").click();
  await expect(page.locator(DIALOG)).toHaveCount(0);
  await expect(pill(page, "指や顔で入る")).toHaveText("3 つ");
  await expect(row(page, "仕事の Mac")).toHaveCount(1);
  expect(m.regOptions).toBe(1);
  expect(m.regVerify).toHaveLength(1);
  expect(m.regVerify[0]!.name).toBe("仕事の Mac");
  expect(m.reads).toBe(2);
});

test("K318-UI-008 この端末にもう付いている（口が E-AUTH-018）：欄の下に E-AUTH-018 の文・小窓は閉じない・一覧は変わらない", async ({
  page,
}) => {
  const m = await mockApi(page, PASSKEY_USER, { once: { verify: err(409, "E-AUTH-018", msg("E-AUTH-018")) } });
  await openList(page, 1440, true);
  await authenticator(page);
  await row(page, "指や顔で入る").getByRole("button", { name: "足す", exact: true }).click();
  await btn(page, DIALOG, "足す").click();
  await expect(dialog(page)).toContainText(msg("E-AUTH-018"));
  await expect(page.locator(DIALOG)).toHaveCount(1);
  await expect(pill(page, "指や顔で入る")).toHaveText("2 つ");
  expect(m.reads).toBe(1);
});

test("K318-UI-009 端末でやめた（NotAllowedError）：欄の下に付けられなかった文・確かめの口は 0 回・小窓は閉じない", async ({
  page,
}) => {
  const m = await mockApi(page, PASSKEY_USER);
  await openList(page, 1440, true);
  await authenticator(page, false);
  await row(page, "指や顔で入る").getByRole("button", { name: "足す", exact: true }).click();
  await btn(page, DIALOG, "足す").click();
  await expect(dialog(page)).toContainText(PK_FAIL);
  await expect(page.locator(DIALOG)).toHaveCount(1);
  expect(m.regVerify).toHaveLength(0);
});

test("K318-UI-010 パスキーに対応していないブラウザ：行の字が対応していない文・「足す」は押せない", async ({ page }) => {
  await page.addInitScript(() => {
    // @ts-expect-error 試験のために WebAuthn を消す
    delete window.PublicKeyCredential;
  });
  await mockApi(page, PASSWORD_ONLY);
  await openList(page);
  await expect(row(page, "パスキー").first()).toContainText(
    "このブラウザはパスキーに対応していません。別のブラウザか、2 段階認証を使ってください",
  );
  await expect(row(page, "パスキー").first().getByRole("button", { name: "足す", exact: true })).toBeDisabled();
});

test("K318-UI-011 小窓の「足す」を 2 回続けて押す：部品の口は 1 回・パスキーは 1 本だけ増える", async ({ page }) => {
  const m = await mockApi(page, PASSKEY_USER);
  await openList(page, 1440, true);
  await authenticator(page);
  await row(page, "指や顔で入る").getByRole("button", { name: "足す", exact: true }).click();
  const add = btn(page, DIALOG, "足す");
  await add.dblclick();
  await expect(page.locator(DIALOG)).toHaveCount(0);
  await expect(pill(page, "指や顔で入る")).toHaveText("3 つ");
  expect(m.regOptions).toBe(1);
  expect(m.regVerify).toHaveLength(1);
});

test("K318-UI-012 名前を変える：小窓に今の名前・口が 1 回・閉じて読み直した一覧に新しい名前", async ({ page }) => {
  const m = await mockApi(page, PASSKEY_USER);
  await openList(page);
  await row(page, "MacBook Pro（Touch ID）").getByRole("button", { name: "名前を変える" }).click();
  const name = dialog(page).getByLabel("名前", { exact: true });
  await expect(name).toHaveValue("MacBook Pro（Touch ID）");
  await name.fill("仕事の Mac");
  await btn(page, DIALOG, "変える").click();
  await expect(page.locator(DIALOG)).toHaveCount(0);
  await expect(row(page, "仕事の Mac")).toHaveCount(1);
  expect(m.renames).toEqual([{ id: "pk1", body: { name: "仕事の Mac" } }]);
  expect(m.reads).toBe(2);
});

test("K318-UI-013 名前の欄：空なら押せず口は 0 回・41 文字目は入らない・前後の全角空白は除いて送る", async ({
  page,
}) => {
  const m = await mockApi(page, PASSKEY_USER);
  await openList(page);
  await row(page, "MacBook Pro（Touch ID）").getByRole("button", { name: "名前を変える" }).click();
  const name = dialog(page).getByLabel("名前", { exact: true });
  await name.fill("");
  await expect(btn(page, DIALOG, "変える")).toBeDisabled();
  await name.fill("");
  await name.pressSequentially("あ".repeat(41));
  await expect(name).toHaveValue("あ".repeat(40));
  await name.fill("　仕事の Mac　");
  await btn(page, DIALOG, "変える").click();
  await expect(page.locator(DIALOG)).toHaveCount(0);
  expect(m.renames).toEqual([{ id: "pk1", body: { name: "仕事の Mac" } }]);
});

test("K318-UI-014 2 本の 1 本を外す：確かめの小窓の題と字・口が 1 回・読み直した一覧が 1 本", async ({ page }) => {
  const m = await mockApi(page, PW_2FA_2PK);
  await openList(page);
  await row(page, "iPhone（Face ID）").getByRole("button", { name: "外す", exact: true }).click();
  await expect(dialog(page).locator(".k-dialog-title")).toHaveText("このパスキーを外しますか？");
  await expect(dialog(page)).toContainText("「iPhone（Face ID）」では入れなくなります。入っている端末は切れません");
  await btn(page, DIALOG, "外す").click();
  await expect(page.locator(DIALOG)).toHaveCount(0);
  await expect(row(page, "iPhone（Face ID）")).toHaveCount(0);
  expect(m.deletes).toEqual(["pk2"]);
});

test("K318-UI-015 最後の入り方：パスワードあり・2 段階なしは E-AUTH-016、パスワードなしは E-AUTH-015・「外す」は押せず口は 0 回", async ({
  page,
}) => {
  const cases: [Sec, string][] = [
    [{ ...PASSWORD_ONLY, passkeys: [PK1] }, "E-AUTH-016"],
    [{ ...PASSKEY_USER, passkeys: [PK1] }, "E-AUTH-015"],
  ];
  for (const [sec, id] of cases) {
    await page.unrouteAll({ behavior: "ignoreErrors" });
    const m = await mockApi(page, sec);
    await openList(page);
    await row(page, "MacBook Pro（Touch ID）").getByRole("button", { name: "外す", exact: true }).click();
    await expect(dialog(page).locator(".k-dialog-caution")).toHaveText(msg(id));
    await expect(btn(page, DIALOG, "外す")).toBeDisabled();
    expect(m.deletes).toHaveLength(0);
  }
});

test("K318-UI-016 外せる形で押したが口が 409（E-AUTH-015）：小窓に口の文・押せなくなる・読み直してパスキーは残る", async ({
  page,
}) => {
  const m = await mockApi(page, PW_2FA_2PK, { once: { delete: err(409, "E-AUTH-015", msg("E-AUTH-015")) } });
  await openList(page);
  await row(page, "iPhone（Face ID）").getByRole("button", { name: "外す", exact: true }).click();
  await btn(page, DIALOG, "外す").click();
  await expect(dialog(page).locator(".k-dialog-caution")).toHaveText(msg("E-AUTH-015"));
  await expect(btn(page, DIALOG, "外す")).toBeDisabled();
  await expect.poll(() => m.reads).toBe(2);
  await expect(row(page, "iPhone（Face ID）")).toHaveCount(1);
});

test("K318-UI-017 取り直し（2 段階あり）：小窓の題と字・パスワードと 6 けた・stepUp 1 回・外すがもう 1 回だけ送られ 1 本減る", async ({
  page,
}) => {
  const m = await mockApi(page, PW_2FA_2PK, { needStepUp: true });
  await openList(page);
  await row(page, "iPhone（Face ID）").getByRole("button", { name: "外す", exact: true }).click();
  await btn(page, DIALOG, "外す").click();
  const d = page.getByRole("dialog", { name: "本人か確かめます" });
  await expect(d).toContainText("パスキーを外す前に、本人か確かめます");
  await d.getByLabel("パスワード", { exact: true }).fill("correct-horse-battery-1");
  await d.getByLabel("確認のコード 1 けた目").fill("123456");
  await d.getByRole("button", { name: "確かめる" }).click();
  await expect(d).toHaveCount(0);
  await expect(row(page, "iPhone（Face ID）")).toHaveCount(0);
  expect(m.stepUps).toEqual([{ password: "correct-horse-battery-1", code: "123456" }]);
  expect(m.deletes).toEqual(["pk2", "pk2"]);
});

test("K318-UI-018 取り直し（2 段階なし）：6 けたの枠は無く、stepUp は password だけ・続けて外れる", async ({
  page,
}) => {
  const m = await mockApi(page, PW_2PK, { needStepUp: true });
  await openList(page);
  await row(page, "iPhone（Face ID）").getByRole("button", { name: "外す", exact: true }).click();
  await btn(page, DIALOG, "外す").click();
  const d = page.getByRole("dialog", { name: "本人か確かめます" });
  await expect(d.locator(".k-login-code-box")).toHaveCount(0);
  await d.getByLabel("パスワード", { exact: true }).fill("correct-horse-battery-1");
  await d.getByRole("button", { name: "確かめる" }).click();
  await expect(row(page, "iPhone（Face ID）")).toHaveCount(0);
  expect(m.stepUps).toEqual([{ password: "correct-horse-battery-1" }]);
});

test("K318-UI-019 取り直しで違うパスワード：欄の下に E-AUTH-001 の文・小窓は閉じず、2 回目の外すは 0 回", async ({
  page,
}) => {
  const m = await mockApi(page, PW_2PK, {
    needStepUp: true,
    once: { stepUp: err(401, "E-AUTH-001", msg("E-AUTH-001")) },
  });
  await openList(page);
  await row(page, "iPhone（Face ID）").getByRole("button", { name: "外す", exact: true }).click();
  await btn(page, DIALOG, "外す").click();
  const d = page.getByRole("dialog", { name: "本人か確かめます" });
  await d.getByLabel("パスワード", { exact: true }).fill("wrong-password-000");
  await d.getByRole("button", { name: "確かめる" }).click();
  await expect(d).toContainText(msg("E-AUTH-001"));
  await expect(d).toHaveCount(1);
  expect(m.deletes).toEqual(["pk2"]);
});

test("K318-UI-020 取り直しで違う 6 けた：E-AUTH-004 の文・小窓は閉じず、2 回目の外すは 0 回", async ({ page }) => {
  const m = await mockApi(page, PW_2FA_2PK, {
    needStepUp: true,
    once: { stepUp: err(422, "E-AUTH-004", msg("E-AUTH-004")) },
  });
  await openList(page);
  await row(page, "iPhone（Face ID）").getByRole("button", { name: "外す", exact: true }).click();
  await btn(page, DIALOG, "外す").click();
  const d = page.getByRole("dialog", { name: "本人か確かめます" });
  await d.getByLabel("パスワード", { exact: true }).fill("correct-horse-battery-1");
  await d.getByLabel("確認のコード 1 けた目").fill("000000");
  await d.getByRole("button", { name: "確かめる" }).click();
  await expect(d).toContainText(msg("E-AUTH-004"));
  await expect(d).toHaveCount(1);
  expect(m.deletes).toEqual(["pk2"]);
});

test("K318-UI-021 取り直しの「やめる」：小窓が閉じ、stepUp も 2 回目の外すも 0 回・一覧は 2 本のまま", async ({
  page,
}) => {
  const m = await mockApi(page, PW_2PK, { needStepUp: true });
  await openList(page);
  await row(page, "iPhone（Face ID）").getByRole("button", { name: "外す", exact: true }).click();
  await btn(page, DIALOG, "外す").click();
  const d = page.getByRole("dialog", { name: "本人か確かめます" });
  await d.getByRole("button", { name: "やめる" }).click();
  await expect(d).toHaveCount(0);
  await expect(row(page, "iPhone（Face ID）")).toHaveCount(1);
  expect(m.stepUps).toHaveLength(0);
  expect(m.deletes).toEqual(["pk2"]);
});

test("K318-UI-022 パスキーだけの人の取り直し：パスワードの欄が無く「パスキーで確かめる」・stepUp はパスキーの確かめを載せて 1 回・続けて外れる", async ({
  page,
}) => {
  const m = await mockApi(page, PASSKEY_USER, { needStepUp: true });
  await openList(page, 1440, true);
  await authenticator(page);
  await row(page, "iPhone（Face ID）").getByRole("button", { name: "外す", exact: true }).click();
  await btn(page, DIALOG, "外す").click();
  const d = page.getByRole("dialog", { name: "本人か確かめます" });
  await expect(d.getByLabel("パスワード", { exact: true })).toHaveCount(0);
  await d.getByRole("button", { name: "パスキーで確かめる" }).click();
  await expect(row(page, "iPhone（Face ID）")).toHaveCount(0);
  expect(m.stepUps).toHaveLength(1);
  expect(Object.keys(m.stepUps[0]!)).not.toContain("password");
  expect(Object.keys(m.stepUps[0]!)).toContain("passkey");
});

test("K318-UI-023 ログインしていない：/mfa-setup と /mfa-setup?add=passkey はログインへ（問いを付けたまま）・口は 0 回", async ({
  page,
}) => {
  let reads = 0;
  await page.route(/127\.0\.0\.1:38617/, (route) => route.fulfill({ status: 404, body: "" }));
  await page.route(/\/api\/(v1|auth-ext|auth)\//, async (route, req) => {
    if (new URL(req.url()).pathname === "/api/v1/me/security") reads += 1;
    await route.fulfill({
      status: 401,
      contentType: "application/json",
      body: JSON.stringify({ code: "UNAUTHENTICATED" }),
    });
  });
  await page.goto("/mfa-setup");
  await expect(page).toHaveURL(/\/login\?next=%2Fmfa-setup$/);
  await page.goto("/mfa-setup?add=passkey");
  await expect(page).toHaveURL(/\/login\?next=%2Fmfa-setup%3Fadd%3Dpasskey$/);
  expect(reads).toBe(0);
});

test("K318-UI-024 名前を書きかけて「変える」で 401：E-PAGE-005 の文・欄の書きかけは消えない", async ({ page }) => {
  await mockApi(page, PASSKEY_USER, { once: { rename: err(401, "UNAUTHENTICATED") } });
  await openList(page);
  await row(page, "MacBook Pro（Touch ID）").getByRole("button", { name: "名前を変える" }).click();
  const name = dialog(page).getByLabel("名前", { exact: true });
  await name.fill("書きかけの名前");
  await btn(page, DIALOG, "変える").click();
  await expect(page.getByText(msg("E-PAGE-005")).first()).toBeVisible();
  await expect(name).toHaveValue("書きかけの名前");
});

test("K318-UI-025 ?add=passkey&next=/tickets は開いた直後に足す小窓・足すと /tickets へ。next が外の道なら留まる", async ({
  page,
}) => {
  await mockApi(page, PASSKEY_USER);
  await authenticatorOnLoad(page);
  await open(page, 1440, `/mfa-setup?add=passkey&next=${encodeURIComponent("/tickets")}`, true);
  await expect(dialog(page).locator(".k-dialog-title")).toHaveText("パスキーを足す");
  await btn(page, DIALOG, "足す").click();
  await expect(page).toHaveURL(/\/tickets$/);
  await open(page, 1440, `/mfa-setup?add=passkey&next=${encodeURIComponent("https://evil.example/x")}`, true);
  await btn(page, DIALOG, "足す").click();
  await expect(page.locator(DIALOG)).toHaveCount(0);
  await expect(page).toHaveURL(/\/mfa-setup/);
  await expect(page.locator(`${SEC} h1`)).toHaveText("ログインと安全");
});
/** 開く前に仮の認証器を付ける（開いた直後に小窓が開く道のため） */
async function authenticatorOnLoad(page: Page) {
  await page.goto(localUrl("/login"));
  await authenticator(page);
}

test("K318-UI-026 getMySecurity が 500：外枠と第 2 ナビは出たまま・本文に E-PAGE-003 と「もう一度」・押すと読み直して一覧", async ({
  page,
}) => {
  const m = await mockApi(page, PASSKEY_USER, { once: { read: err(500, "E-PAGE-003") } });
  await open(page);
  await expect(page.getByRole("navigation", { name: "自分の設定の中" })).toBeVisible();
  await expect(page.locator(SEC)).toContainText(msg("E-PAGE-003"));
  await page.locator(SEC).getByRole("button", { name: "もう一度" }).click();
  await expect(page.locator(`${SEC} .k-sec-summary`)).toContainText("安全な状態です");
  expect(m.reads).toBe(2);
});

test("K318-UI-027 読み込みの 3 秒：2.9 秒では本文に文もまとめも無く、3 秒を過ぎて「読み込んでいます…」", async ({
  page,
}) => {
  await mockApi(page, PASSKEY_USER, { holdRead: true });
  await page.clock.install({ time: new Date(NOW) });
  await page.clock.pauseAt(new Date("2026-11-18T03:00:01Z"));
  await page.setViewportSize({ width: 1440, height: 1000 });
  const req = page.waitForRequest((r) => r.url().includes("/api/v1/me/security"));
  await page.goto("/mfa-setup");
  await req;
  await page.clock.runFor(2_900);
  await expect(page.locator(SEC).getByText("読み込んでいます…")).toHaveCount(0);
  await expect(page.locator(`${SEC} .k-sec-summary`)).toHaveCount(0);
  await page.clock.runFor(200);
  await expect(page.locator(`${SEC} [role="status"]`)).toContainText("読み込んでいます…");
});

for (const width of MOCK_WIDTHS) {
  test(`K318-UI-028 モックと本番の本文（sec-passkey・sec-password・sec-password-2fa・幅 ${width}）：組の値が全部同じ`, async ({
    page,
  }) => {
    for (const [id, sec] of [
      ["sec-passkey", PASSKEY_USER],
      ["sec-password", PASSWORD_ONLY],
      ["sec-password-2fa", PASSWORD_2FA],
    ] as const) {
      await page.unrouteAll({ behavior: "ignoreErrors" });
      await mockApi(page, sec);
      // 行の字（作った日・最後に使った日）の書き方はモックが決め打ちの見本なので字は比べない（BODY_PAIRS の「行の字」は texts なし）
      await sameAsMock(page, id, width, BODY_PAIRS, () => openList(page, width));
    }
  });

  test(`K318-UI-029 モックと本番の小窓（sec-add・sec-add-dup・sec-rename・sec-remove・sec-remove-last・sec-stepup・幅 ${width}）：組の値が全部同じ`, async ({
    browser,
  }) => {
    const pk1Only: Sec = { ...PASSKEY_USER, passkeys: [PK1], has_password: true };
    const cases: [string, Sec, Partial<Mock>, (p: Page) => Promise<void>][] = [
      [
        "sec-add",
        PASSKEY_USER,
        {},
        (p) => row(p, "指や顔で入る").getByRole("button", { name: "足す", exact: true }).click(),
      ],
      [
        "sec-add-dup",
        PASSKEY_USER,
        { once: { verify: err(409, "E-AUTH-018", msg("E-AUTH-018")) } },
        async (p) => {
          await authenticator(p);
          await row(p, "指や顔で入る").getByRole("button", { name: "足す", exact: true }).click();
          await btn(p, DIALOG, "足す").click();
          await expect(dialog(p)).toContainText(msg("E-AUTH-018"));
        },
      ],
      [
        "sec-rename",
        PASSKEY_USER,
        {},
        (p) => row(p, "MacBook Pro（Touch ID）").getByRole("button", { name: "名前を変える" }).click(),
      ],
      [
        "sec-remove",
        PASSKEY_USER,
        {},
        (p) => row(p, "iPhone（Face ID）").getByRole("button", { name: "外す", exact: true }).click(),
      ],
      [
        "sec-remove-last",
        pk1Only,
        {},
        (p) => row(p, "MacBook Pro（Touch ID）").getByRole("button", { name: "外す", exact: true }).click(),
      ],
      [
        "sec-stepup",
        { ...PASSWORD_2FA, passkeys: [PK1, PK2] },
        { needStepUp: true },
        async (p) => {
          await row(p, "iPhone（Face ID）").getByRole("button", { name: "外す", exact: true }).click();
          await btn(p, DIALOG, "外す").click();
          await expect(p.getByRole("dialog", { name: "本人か確かめます" })).toBeVisible();
        },
      ],
    ];
    for (const [id, sec, o, act] of cases) {
      const p = await freshPage(browser);
      await mockApi(p, sec, o);
      // 名前の欄の既定の字・小窓の補足の理由の字は、モックの見本の字と比べない（題・注・ボタンの字は比べる）
      const pairs = DIALOG_PAIRS.map((x) =>
        x.name === "欄" || x.name === "補足" ? { ...x, props: x.props.filter((k) => k !== "texts") } : x,
      );
      await sameAsMock(p, id, width, pairs, async () => {
        await openList(p, width, id === "sec-add-dup");
        await act(p);
        await expect(p.locator(".k-dialog")).toBeVisible();
      });
      await p.context().close();
    }
  });
}

test("K318-UI-030 幅 320〜1440（一覧と、足す・取り直しの小窓）：横溢れ 0・h1 の 1 文字目が画面の中・小窓が画面の中", async ({
  page,
}) => {
  await mockApi(page, { ...PASSWORD_2FA, passkeys: [PK1, PK2] }, { needStepUp: true });
  const over = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  const inView = async () => {
    const b = await page.locator(".k-dialog").last().boundingBox();
    const w = await page.evaluate(() => window.innerWidth);
    expect(b).not.toBeNull();
    expect(b!.x).toBeGreaterThanOrEqual(0);
    expect(b!.x + b!.width).toBeLessThanOrEqual(w + 0.5);
  };
  for (const w of WIDTHS) {
    await openList(page, w);
    expect(await over(), `幅 ${w} の一覧の横溢れ`).toBe(0);
    const x = await page.locator(`${SEC} h1`).evaluate((e) => {
      const r = document.createRange();
      r.setStart(e.firstChild ?? e, 0);
      r.setEnd(e.firstChild ?? e, 1);
      return r.getBoundingClientRect().left;
    });
    expect(x, `幅 ${w} の h1 の 1 文字目`).toBeGreaterThanOrEqual(0);
    await row(page, "指や顔で入る").getByRole("button", { name: "足す", exact: true }).click();
    await inView();
    expect(await over(), `幅 ${w} の足す小窓の横溢れ`).toBe(0);
    await btn(page, DIALOG, "やめる").click();
    await row(page, "iPhone（Face ID）").getByRole("button", { name: "外す", exact: true }).click();
    await btn(page, DIALOG, "外す").click();
    await expect(page.getByRole("dialog", { name: "本人か確かめます" })).toBeVisible();
    await inView();
    expect(await over(), `幅 ${w} の取り直しの小窓の横溢れ`).toBe(0);
  }
});
