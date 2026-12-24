// K-1575「顧客のログインで運営の人のパスキーを中へ進めない（空の枠のちらつき）」の画面の試験（実 Chrome）。
//   起きていたこと：運営の人が /login でパスキーで入ると、運営の印のまま顧客の画面へ移り、口の 401 でログインへ戻された（間に空の枠が出た）。
//   直し（決める人の決め 2026-12-24：入れずに案内する）：入れた印が運営ならその場で閉じ、運営のログインへ案内する。
//   口は網の手前で差し替える（本物の DB と API での確かめは PR の手元の確かめに書く）。本人の Bridge（127.0.0.1:38617）にも届かせない。
//   パスキーは Chrome の仮の認証器（CDP WebAuthn）。WebAuthn は IP の宛先で動かないので localhost で開く。
//   行 ID は 11_tickets/K-1575.md の表と 1 対 1
import { generateKeyPairSync, randomBytes } from "node:crypto";
import { expect, test, type Page, type Request, type Route } from "@playwright/test";

const BOX = '[data-part="auth-box"]';
const NEXT = "/legal/terms";
const TOKEN_KEY = "kaname.token";
const OPS_TOKEN = "tok-ops-k1575";
const CRED_ID = randomBytes(16);
const b64u = (b: Buffer) => b.toString("base64url");
const TXT = {
  h1: "ログインできません",
  alert: "このパスキーは運営の場所の物です。運営のログインから入ってください",
  toOps: "運営のログインへ",
  back: "ログインの画面に戻る",
} as const;
const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-headers": "*",
  "access-control-expose-headers": "set-auth-token",
};
type Reply = { status: number; body: unknown; headers?: Record<string, string> };
type OpsShell = Reply | "abort";
const OPS_OK: Reply = { status: 200, body: { data: { operator: { caps: [] } } } };
const OPS_FORBIDDEN: Reply = { status: 403, body: { code: "FORBIDDEN", message: "運営の人ではない" } };
const OPS_SETUP: Reply = { status: 403, body: { code: "MFA_REQUIRED", message: "パスキーを付けてください" } };

interface Mock {
  calls: string[];
  /** 閉じる口（sign-out）の要求の頭 authorization */
  signOutAuths: string[];
  /** 運営の外枠の口の要求の頭 authorization */
  opsShellAuths: string[];
  /** この試験の間に開いた道（主の枠） */
  paths: string[];
}

async function mockApi(page: Page, o: { opsShell: OpsShell; session?: { email: string } }): Promise<Mock> {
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
          challenge_token: "ch-k1575",
          rpId: "localhost",
          timeout: 60_000,
          allowCredentials: [],
          userVerification: "preferred",
        },
      };
    } else if (/^\/api\/auth\/passkey\/verify-authentication/.test(p)) {
      r = {
        status: 200,
        headers: { "set-auth-token": OPS_TOKEN },
        body: { session: { token: OPS_TOKEN }, user: { id: "u-k1575", email: "ops@engine-base.example" } },
      };
    } else if (p === "/api/v1/ops/shell") {
      m.opsShellAuths.push(req.headers()["authorization"] ?? "");
      if (o.opsShell === "abort") return route.abort("failed");
      r = o.opsShell;
    } else if (p === "/api/v1/auth/sign-out") {
      m.signOutAuths.push(req.headers()["authorization"] ?? "");
      r = { status: 201, body: { data: { signed_out: true } } };
    } else if (p === "/api/v1/auth/service-status") {
      r = { status: 200, body: { data: { incidents: [], maintenance: null } } };
    } else if (p === "/api/auth/get-session") {
      r = o.session
        ? {
            status: 200,
            body: {
              session: { id: "s-held", userId: "u-held", token: "tok-held", expiresAt: "2099-01-01T00:00:00Z" },
              user: { id: "u-held", email: o.session.email, name: "持っている人", emailVerified: true },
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
async function open(page: Page, base: string, q = `?next=${encodeURIComponent(NEXT)}`) {
  await page.setViewportSize({ width: 1440, height: 900 });
  expect((await page.goto(`${base}/login${q}`))?.status()).toBe(200);
  await expect(page.locator(`${BOX} h1`)).toBeVisible();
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
      userHandle: Buffer.from("u-k1575").toString("base64"),
      signCount: 0,
    },
  });
}
const passkeyBtn = (page: Page) => page.locator(`${BOX} [data-act="passkey"]`);
const token = (page: Page) => page.evaluate((k) => window.localStorage.getItem(k), TOKEN_KEY);
const opsBox = (page: Page) => page.locator(`${BOX} [data-auth="ops"]`);
/** 顧客の画面が開いたときに呼ぶ口（運営の印では 401・403 になる物） */
const CUSTOMER_CALLS = ["GET /api/auth-ext/me", "GET /api/v1/shell"];

test("K1575-UI-001 運営の人のパスキーで入る：/login のまま「ログインできません」と運営のログインへの案内を出す。行き先へ 1 回も移らず、顧客の画面の口を呼ばない。入れた印は閉じる口で 1 回閉じ、手元に印を残さない", async ({
  page,
  baseURL,
}) => {
  const m = await mockApi(page, { opsShell: OPS_OK });
  await authenticator(page);
  await open(page, local(baseURL));
  await passkeyBtn(page).click();
  await expect(opsBox(page).locator("h1")).toHaveText(TXT.h1);
  await expect(opsBox(page).getByRole("alert")).toHaveText(new RegExp(TXT.alert));
  await expect.poll(() => m.signOutAuths).toEqual([`Bearer ${OPS_TOKEN}`]);
  await expect.poll(() => m.opsShellAuths).toEqual([`Bearer ${OPS_TOKEN}`]);
  expect(await token(page)).toBeNull();
  expect(new URL(page.url()).pathname).toBe("/login");
  expect(m.paths.filter((p) => p !== "/login")).toEqual([]);
  expect(m.calls.filter((c) => CUSTOMER_CALLS.includes(c))).toEqual([]);
});

test("K1575-UI-002 顧客のパスキーで入る（運営の外枠の口が 403 FORBIDDEN）：今までどおり行き先へ移り、印は残る。閉じる口は呼ばない", async ({
  page,
  baseURL,
}) => {
  const m = await mockApi(page, { opsShell: OPS_FORBIDDEN });
  await authenticator(page);
  await open(page, local(baseURL));
  await passkeyBtn(page).click();
  await page.waitForURL((u) => u.pathname === NEXT);
  expect(await token(page)).toBe(OPS_TOKEN);
  expect(m.signOutAuths).toEqual([]);
  await expect(opsBox(page)).toHaveCount(0);
});

test("K1575-UI-003 運営の外枠の口が読めない（網が切れた）：運営と見なさず、今までどおり行き先へ移る", async ({
  page,
  baseURL,
}) => {
  const m = await mockApi(page, { opsShell: "abort" });
  await authenticator(page);
  await open(page, local(baseURL));
  await passkeyBtn(page).click();
  await page.waitForURL((u) => u.pathname === NEXT);
  expect(await token(page)).toBe(OPS_TOKEN);
  expect(m.signOutAuths).toEqual([]);
});

test("K1575-UI-004 パスキーを付けるだけのセッション（運営の外枠の口が 403 MFA_REQUIRED）も運営：行き先へ移らず案内を出し、印を閉じる", async ({
  page,
  baseURL,
}) => {
  const m = await mockApi(page, { opsShell: OPS_SETUP });
  await authenticator(page);
  await open(page, local(baseURL));
  await passkeyBtn(page).click();
  await expect(opsBox(page).locator("h1")).toHaveText(TXT.h1);
  await expect.poll(() => m.signOutAuths).toEqual([`Bearer ${OPS_TOKEN}`]);
  expect(await token(page)).toBeNull();
  expect(m.paths.filter((p) => p !== "/login")).toEqual([]);
});

test("K1575-UI-005 案内の「運営のログインへ」は /ops/login を指す。「ログインの画面に戻る」でログインの画面に戻り、パスキーをもう一度押せる", async ({
  page,
  baseURL,
}) => {
  await mockApi(page, { opsShell: OPS_OK });
  await authenticator(page);
  await open(page, local(baseURL));
  await passkeyBtn(page).click();
  await expect(opsBox(page).getByRole("link", { name: TXT.toOps, exact: true })).toHaveAttribute("href", "/ops/login");
  await opsBox(page).getByRole("button", { name: TXT.back, exact: true }).click();
  await expect(page.locator(`${BOX} h1`)).toHaveText("ログイン");
  await expect(passkeyBtn(page)).toBeEnabled();
});

test("K1575-UI-006 別のアカウントでログイン中（/login?next=…）に運営の人のパスキーで入る：運営の印だけを閉じ、手元の印は前の人の印に戻る（前の人のログインは閉じない）", async ({
  page,
  baseURL,
}) => {
  await page.addInitScript((k) => window.localStorage.setItem(k, "tok-held"), TOKEN_KEY);
  const m = await mockApi(page, { opsShell: OPS_OK, session: { email: "kimura@engine-base.example" } });
  await authenticator(page);
  await open(page, local(baseURL));
  await expect(page.locator(BOX)).toContainText("kimura@engine-base.example でログイン中です");
  await passkeyBtn(page).click();
  await expect(opsBox(page).locator("h1")).toHaveText(TXT.h1);
  await expect.poll(() => m.signOutAuths).toEqual([`Bearer ${OPS_TOKEN}`]);
  await expect.poll(() => token(page)).toBe("tok-held");
});

test("K1575-UI-007 運営の印を持って /login（next なし）を開く：入口（/）へ送らず、ログインの画面のまま（送ると顧客の口の 401 で戻される）", async ({
  page,
  baseURL,
}) => {
  await page.addInitScript((k) => window.localStorage.setItem(k, "tok-held"), TOKEN_KEY);
  const m = await mockApi(page, { opsShell: OPS_OK, session: { email: "ops@engine-base.example" } });
  await open(page, local(baseURL), "");
  await expect.poll(() => m.opsShellAuths).toEqual(["Bearer tok-held"]);
  await expect(page.locator(`${BOX} h1`)).toHaveText("ログイン");
  expect(new URL(page.url()).pathname).toBe("/login");
  expect(m.paths.filter((p) => p !== "/login")).toEqual([]);
  expect(await token(page)).toBe("tok-held");
});

test("K1575-UI-008 顧客の印を持って /login（next なし）を開く：今までどおり入口（/）へ移る", async ({
  page,
  baseURL,
}) => {
  await page.addInitScript((k) => window.localStorage.setItem(k, "tok-held"), TOKEN_KEY);
  await mockApi(page, { opsShell: OPS_FORBIDDEN, session: { email: "kimura@engine-base.example" } });
  await open(page, local(baseURL), "");
  await page.waitForURL((u) => u.pathname !== "/login");
});
