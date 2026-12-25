// K-1580「運営のログインで顧客の人のパスキーを中へ進めない（空の外枠のちらつき）」の画面の試験（実 Chrome）。K-1575 の逆向き。
//   起きていたこと：顧客の人が /ops/login でパスキーで入ると、顧客の印のまま /ops へ移り、運営の外枠が待つ間の形（棒）で描かれてから、
//   外枠の口の 403 FORBIDDEN で /ops/login へ戻された（間に空の外枠が出た）。入れた顧客のセッションは閉じられずに残った。
//   直し（K-1575 と同じ形）：入れた直後に外枠の口を 1 回読み、403 FORBIDDEN ならその場で閉じ、顧客のログインへ案内する。
//   それ以外の答えは外枠の入れ物へ渡す（入れ物は同じ答えをもう一度読まない）。
//   口は網の手前で差し替える（本物の DB と API での確かめは PR の手元の確かめに書く）。本人の Bridge（127.0.0.1:38617）にも届かせない。
//   パスキーは Chrome の仮の認証器（CDP WebAuthn）。WebAuthn は IP の宛先で動かないので localhost で開く。
//   行 ID は 11_tickets/K-1580.md の表と 1 対 1。テストはチケットを切る人が書き、実装する人は変えない（D-128.125）
import { generateKeyPairSync, randomBytes } from "node:crypto";
import { expect, test, type Page, type Request, type Route } from "@playwright/test";

const BOX = '[data-part="auth-box"]';
const TOKEN_KEY = "kaname.token";
const NEW_TOKEN = "tok-new-k1580";
const CRED_ID = randomBytes(16);
const b64u = (b: Buffer) => b.toString("base64url");
const TXT = {
  login: "運営のログイン",
  h1: "ログインできません",
  alert: "このアカウントは運営の場所では使えません。利用者のログインから入ってください",
  toCustomer: "利用者のログインへ",
  back: "ログインの画面に戻る",
} as const;
const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-headers": "*",
  "access-control-expose-headers": "set-auth-token",
};
type Reply = { status: number; body: unknown; headers?: Record<string, string> };
type Answer = Reply | "abort";
const OPS_OK: Reply = {
  status: 200,
  body: { data: { operator: { member_id: "m-k1580", caps: ["inquiry", "money"] }, inbox: { unassigned: 0 } } },
};
const OPS_FORBIDDEN: Reply = { status: 403, body: { code: "FORBIDDEN", message: "運営の人ではない" } };
const OPS_SETUP: Reply = { status: 403, body: { code: "MFA_REQUIRED", message: "パスキーを付けてください" } };
const SIGNED_OUT: Reply = { status: 201, body: { data: { signed_out: true } } };

interface Mock {
  calls: string[];
  /** 閉じる口（sign-out）の要求の頭 authorization */
  signOutAuths: string[];
  /** 運営の外枠の口の要求の頭 authorization */
  opsShellAuths: string[];
  /** この試験の間に開いた道（主の枠） */
  paths: string[];
}

async function mockApi(page: Page, o: { opsShell: Answer; signOut?: Answer; held?: boolean }): Promise<Mock> {
  const m: Mock = { calls: [], signOutAuths: [], opsShellAuths: [], paths: [] };
  page.on("framenavigated", (f) => {
    if (f === page.mainFrame()) m.paths.push(new URL(f.url()).pathname);
  });
  await page.route(/127\.0\.0\.1:38617/, (route) => route.fulfill({ status: 404, body: "" }));
  await page.route(/\/api\//, async (route: Route, req: Request) => {
    const p = new URL(req.url()).pathname;
    if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers: CORS, body: "" });
    m.calls.push(`${req.method()} ${p}`);
    let r: Reply = { status: 404, body: { code: "NOT_FOUND", message: "無い" } };
    if (/^\/api\/auth\/passkey\/.*authenticate-options/.test(p)) {
      r = {
        status: 200,
        body: {
          challenge: b64u(randomBytes(32)),
          challenge_token: "ch-k1580",
          rpId: "localhost",
          timeout: 60_000,
          allowCredentials: [],
          userVerification: "preferred",
        },
      };
    } else if (/^\/api\/auth\/passkey\/verify-authentication/.test(p)) {
      r = {
        status: 200,
        headers: { "set-auth-token": NEW_TOKEN },
        body: { session: { token: NEW_TOKEN }, user: { id: "u-k1580", email: "kimura@example.test" } },
      };
    } else if (p === "/api/v1/ops/shell") {
      m.opsShellAuths.push(req.headers()["authorization"] ?? "");
      if (o.opsShell === "abort") return route.abort("failed");
      r = o.opsShell;
    } else if (p === "/api/v1/auth/sign-out") {
      m.signOutAuths.push(req.headers()["authorization"] ?? "");
      const s = o.signOut ?? SIGNED_OUT;
      if (s === "abort") return route.abort("failed");
      r = s;
    } else if (p === "/api/auth/get-session") {
      r = o.held
        ? {
            status: 200,
            body: {
              session: { id: "s-held", userId: "u-held", token: "tok-held", expiresAt: "2099-01-01T00:00:00Z" },
              user: { id: "u-held", email: "kimura@example.test", name: "木村", emailVerified: true },
            },
          }
        : { status: 200, body: { session: null, user: null } };
    }
    await route.fulfill({
      status: r.status,
      headers: { ...CORS, ...(r.headers ?? {}) },
      contentType: "application/json",
      body: JSON.stringify(r.body),
    });
  });
  return m;
}

/** パスキーの行は localhost で開く（WebAuthn の宛先は IP にできない） */
const local = (baseURL: string | undefined) => String(baseURL).replace("127.0.0.1", "localhost");
async function open(page: Page, base: string, q = "") {
  await page.setViewportSize({ width: 1440, height: 900 });
  expect((await page.goto(`${base}/ops/login${q}`))?.status()).toBe(200);
  await expect(page.locator(`${BOX} h1`)).toHaveText(TXT.login);
}
/** Chrome の仮の認証器（この PC・internal）に鍵を 1 つ入れる */
async function authenticator(page: Page) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("WebAuthn.enable");
  const { authenticatorId } = await cdp.send("WebAuthn.addVirtualAuthenticator", {
    options: {
      protocol: "ctap2",
      transport: "internal",
      hasResidentKey: true,
      hasUserVerification: true,
      isUserVerified: true,
      automaticPresenceSimulation: true,
    },
  });
  const { privateKey } = generateKeyPairSync("ec", { namedCurve: "prime256v1" });
  await cdp.send("WebAuthn.addCredential", {
    authenticatorId,
    credential: {
      credentialId: CRED_ID.toString("base64"),
      isResidentCredential: true,
      rpId: "localhost",
      privateKey: (privateKey.export({ format: "der", type: "pkcs8" }) as Buffer).toString("base64"),
      userHandle: Buffer.from("u-k1580").toString("base64"),
      signCount: 0,
    },
  });
}
const passkeyBtn = (page: Page) => page.getByRole("button", { name: "パスキーで入る", exact: true });
const token = (page: Page) => page.evaluate((k) => window.localStorage.getItem(k), TOKEN_KEY);
const customerBox = (page: Page) => page.locator(`${BOX}[data-auth="customer"]`);
/** 運営の外枠（待つ間の形も含む） */
const OPS_SHELL = ".k-op-shell";

test("K1580-UI-001 顧客の人のパスキーで入る（外枠の口が 403 FORBIDDEN）：/ops/login のまま「ログインできません」と利用者のログインへの案内を出す。/ops へ 1 回も移らず、運営の外枠を描かない。入れた印は閉じる口で 1 回閉じ、手元に印を残さない", async ({
  page,
  baseURL,
}) => {
  const m = await mockApi(page, { opsShell: OPS_FORBIDDEN });
  await authenticator(page);
  await open(page, local(baseURL));
  await passkeyBtn(page).click();
  await expect(customerBox(page).locator("h1")).toHaveText(TXT.h1);
  await expect(customerBox(page).getByRole("alert")).toHaveText(new RegExp(TXT.alert));
  await expect.poll(() => m.signOutAuths).toEqual([`Bearer ${NEW_TOKEN}`]);
  await expect.poll(() => m.opsShellAuths).toEqual([`Bearer ${NEW_TOKEN}`]);
  expect(await token(page)).toBeNull();
  expect(new URL(page.url()).pathname).toBe("/ops/login");
  expect(m.paths.filter((p) => p !== "/ops/login")).toEqual([]);
  await expect(page.locator(OPS_SHELL)).toHaveCount(0);
});

test("K1580-UI-002 運営の人のパスキーで入る（外枠の口が 200）：今までどおり /ops へ移り、印は残る。閉じる口は呼ばない。外枠の口はログインが読んだ 1 回だけ（入れ物は渡された答えで描き、読み直さない）", async ({
  page,
  baseURL,
}) => {
  const m = await mockApi(page, { opsShell: OPS_OK });
  await authenticator(page);
  await open(page, local(baseURL));
  await passkeyBtn(page).click();
  await page.waitForURL((u) => u.pathname === "/ops");
  await expect(page.locator(OPS_SHELL)).toHaveCount(1);
  // 移った先の頁が自分の口（全社の一覧）を呼び終えるのを待ってから、外枠の口の回数を見る
  await expect.poll(() => m.calls.filter((c) => c.startsWith("GET /api/v1/ops/workspaces")).length).toBeGreaterThan(0);
  await expect.poll(() => m.opsShellAuths).toEqual([`Bearer ${NEW_TOKEN}`]);
  expect(await token(page)).toBe(NEW_TOKEN);
  expect(m.signOutAuths).toEqual([]);
  await expect(customerBox(page)).toHaveCount(0);
});

test("K1580-UI-003 外枠の口が読めない（網が切れた）：顧客と見なさず、今までどおり /ops へ移る。印は残り、閉じる口は呼ばない", async ({
  page,
  baseURL,
}) => {
  const m = await mockApi(page, { opsShell: "abort" });
  await authenticator(page);
  await open(page, local(baseURL));
  await passkeyBtn(page).click();
  await page.waitForURL((u) => u.pathname === "/ops");
  expect(await token(page)).toBe(NEW_TOKEN);
  expect(m.signOutAuths).toEqual([]);
  await expect(customerBox(page)).toHaveCount(0);
});

test("K1580-UI-004 パスキーを付けるだけのセッション（外枠の口が 403 MFA_REQUIRED）は運営の人：案内を出さず、今までどおり /ops/setup へ移る。閉じる口は呼ばない", async ({
  page,
  baseURL,
}) => {
  const m = await mockApi(page, { opsShell: OPS_SETUP });
  await authenticator(page);
  await open(page, local(baseURL));
  await passkeyBtn(page).click();
  await page.waitForURL((u) => u.pathname === "/ops/setup");
  expect(m.signOutAuths).toEqual([]);
  await expect(customerBox(page)).toHaveCount(0);
});

test("K1580-UI-005 案内の「利用者のログインへ」は /login を指す。「ログインの画面に戻る」で運営のログインの画面に戻り、パスキーをもう一度押せる", async ({
  page,
  baseURL,
}) => {
  await mockApi(page, { opsShell: OPS_FORBIDDEN });
  await authenticator(page);
  await open(page, local(baseURL));
  await passkeyBtn(page).click();
  await expect(customerBox(page).getByRole("link", { name: TXT.toCustomer, exact: true })).toHaveAttribute(
    "href",
    "/login",
  );
  await customerBox(page).getByRole("button", { name: TXT.back, exact: true }).click();
  await expect(page.locator(`${BOX} h1`)).toHaveText(TXT.login);
  await expect(passkeyBtn(page)).toBeEnabled();
});

test("K1580-UI-006 顧客の印を持っている人（前に顧客のログインで入った）が、顧客の人のパスキーで入る：新しく入れた印だけを閉じ、手元の印は前の印に戻る（前のログインは閉じない）", async ({
  page,
  baseURL,
}) => {
  await page.addInitScript((k) => window.localStorage.setItem(k, "tok-held"), TOKEN_KEY);
  const m = await mockApi(page, { opsShell: OPS_FORBIDDEN, held: true });
  await authenticator(page);
  await open(page, local(baseURL));
  await passkeyBtn(page).click();
  await expect(customerBox(page).locator("h1")).toHaveText(TXT.h1);
  await expect.poll(() => m.signOutAuths).toEqual([`Bearer ${NEW_TOKEN}`]);
  await expect.poll(() => token(page)).toBe("tok-held");
  expect(m.signOutAuths).not.toContain("Bearer tok-held");
});

test("K1580-UI-007 顧客の印を持って /ops/login を開く：ログインの画面のまま（どこへも移らない・外枠の口も閉じる口も呼ばない・印はそのまま）", async ({
  page,
  baseURL,
}) => {
  await page.addInitScript((k) => window.localStorage.setItem(k, "tok-held"), TOKEN_KEY);
  const m = await mockApi(page, { opsShell: OPS_FORBIDDEN, held: true });
  await open(page, local(baseURL), `?next=${encodeURIComponent("/ops/billing")}`);
  await expect(passkeyBtn(page)).toBeEnabled();
  expect(new URL(page.url()).pathname).toBe("/ops/login");
  expect(m.paths.filter((p) => p !== "/ops/login")).toEqual([]);
  expect(m.opsShellAuths).toEqual([]);
  expect(m.signOutAuths).toEqual([]);
  expect(await token(page)).toBe("tok-held");
  await expect(page.locator(OPS_SHELL)).toHaveCount(0);
});

test("K1580-UI-008 閉じる口が落ちた（網が切れた）顧客の人のパスキー：それでも案内を出し、手元に入れた印を残さない（/ops へは移らない）", async ({
  page,
  baseURL,
}) => {
  const m = await mockApi(page, { opsShell: OPS_FORBIDDEN, signOut: "abort" });
  await authenticator(page);
  await open(page, local(baseURL));
  await passkeyBtn(page).click();
  await expect(customerBox(page).locator("h1")).toHaveText(TXT.h1);
  await expect.poll(() => m.signOutAuths).toEqual([`Bearer ${NEW_TOKEN}`]);
  await expect.poll(() => token(page)).toBeNull();
  expect(m.paths.filter((p) => p !== "/ops/login")).toEqual([]);
});

test("K1580-UI-009 正のモック /dev/mock/f12-ops/op-login-customer：本番の案内と同じ見出し・文・2 つの行き先（利用者のログインへ＝/login・ログインの画面に戻る）で、運営の外枠が無い", async ({
  page,
}) => {
  await page.route(/127\.0\.0\.1:38617/, (route) => route.fulfill({ status: 404, body: "" }));
  await page.setViewportSize({ width: 1440, height: 900 });
  expect((await page.goto("/dev/mock/f12-ops/op-login-customer"))?.status()).toBe(200);
  await expect(customerBox(page).locator("h1")).toHaveText(TXT.h1);
  await expect(customerBox(page).getByRole("alert")).toHaveText(new RegExp(TXT.alert));
  await expect(customerBox(page).getByRole("link", { name: TXT.toCustomer, exact: true })).toHaveAttribute(
    "href",
    "/login",
  );
  await expect(customerBox(page).getByRole("button", { name: TXT.back, exact: true })).toBeVisible();
  await expect(page.locator(OPS_SHELL)).toHaveCount(0);
});
