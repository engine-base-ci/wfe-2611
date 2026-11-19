// K-356「預けたログイン情報の画面を口につなぐ：一覧・空・読めない・自分だけのタブ・預ける小窓（本人確認して保存）」の画面の試験（実 Chrome・実装より先に積む）。
//   正のモック：/dev/mock/f3/cred-list・cred-empty・cred-personal・cred-failed・cred-add-login・cred-add-key・cred-add-error・cred-stepup
//     （本番と同じ部品 features/F3/credentials/views.tsx・代表 OK answer=0a262be577b2）。外枠は TicketShell・第 2 ナビは MeSub（current="credentials"）。
//   モックとの見た目の比べ方は共通の道具 stage2-match.ts の matchMock だけ（base は /dev/mock/f3・K-335 が足した口）。
//   ログイン・外枠・段の門（RequireSetup）・役（RequireRole）は本物（signupViaApi・loginAs）。預けたログイン情報の口（listCredentials・createCredential）・
//     getMySecurity・stepUp だけを網の手前で差し替える（口の葉 K-351・K-352 と同時に書いているため。形は「## 画面が読む値と送る値」）。
//   本人の Bridge（127.0.0.1:38617）にも届かせない（網の手前で 404）。固定の待ちは使わない（答えと移り終わりを待つ）。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test, type Page, type Request, type Route } from "@playwright/test";
import type { FidelityPair } from "../../../../scripts/ci/fidelity_compare.mjs";
import { admin, loginAs, setupStep, signupViaApi } from "../_lib/api";
import { MATCH_WIDTHS, matchMock, type MatchOptions } from "./stage2-match";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "../../../..");
const PATH = "/settings/credentials";
const SEC = 'section[aria-labelledby="credentials-title"]';
const ME_SUB = '[aria-label="自分の設定の中"]';
const WIDTHS = [320, 375, 768, 1024, 1440] as const;
/** 日本の 11/18 12:00（モックの「今日」「あと 9 日」「あと 8 分」に合わせる） */
const NOW = "2026-11-18T03:00:00Z";
const WS_NAME = "株式会社ENGINE BASE";
const ME_NAME = "高本 聖斗";
const ERRORS = (
  JSON.parse(readFileSync(join(ROOT, "07_qa/test-specs/errors.json"), "utf8")) as {
    errors: { id: string; message: string }[];
  }
).errors;
const msg = (id: string): string => ERRORS.find((e) => e.id === id)?.message ?? `(${id} が errors.json に無い)`;
/** 試験の作り物の値（秘密の検査に引っかからないよう組み立てる・本物の秘密ではない） */
const FAKE_PW = ["plain", "k356", "login"].join("-");
const FAKE_VALUE = ["value", "k356", "key"].join("-");
const FAKE_TOTP = ["JBSW", "Y3DP", "EHPK", "3PXP"].join("");
const STEP_PW = ["step", "k356", "ok"].join("-");
const USER_MAIL = "user-k356@example.com";

test.use({ timezoneId: "Asia/Tokyo" });

// ---------------------------------------------------------------- 口の答え（K-351 の toCredential の形・正は 11_tickets/K-351.md）
/** login_check.state（K-352 の積む・K-355 の PC の知らせの値）。null は確かめていない */
type CheckState =
  | "pending"
  | "running"
  | "asking"
  | "waiting"
  | "ok"
  | "bad_password"
  | "bad_code"
  | "needs_2fa"
  | "captcha"
  | "unreachable"
  | "no_form"
  | "stopped"
  | "no_answer"
  | "no_bridge"
  | "forbidden";
interface Item {
  id: string;
  name: string;
  description: string | null;
  layer: "workspace" | "personal";
  kind: "login" | "key";
  two_factor: "none" | "totp" | "sms" | "email" | "push" | null;
  destinations: string[];
  expires_on: string | null;
  use_count: number;
  last_used_at: string | null;
  /** request_id は asking のときだけ（K-357 がコードを返すのに使う・K-351／K-355 に足してもらう欄） */
  login_check: { state: CheckState | null; detail: string | null; at: string | null; request_id?: string | null };
  can_edit: boolean;
  created_at: string;
  updated_at: string;
}
const lc = (state: CheckState | null, o: Partial<Item["login_check"]> = {}): Item["login_check"] => ({
  state,
  detail: null,
  at: null,
  ...o,
});
const T0 = "2026-09-01T00:00:00Z";
/** モック cred-list の 4 行と同じ名前・説明・使える場所・札（使われ方は表に在る値＝これまでの回数と最後の時刻） */
const C1: Item = {
  id: "c1",
  name: "GMAIL_WORK",
  description: "会社の Gmail（送信用）",
  layer: "workspace",
  kind: "login",
  two_factor: "none",
  destinations: ["mail.google.com", "smtp.gmail.com"],
  expires_on: null,
  use_count: 18,
  last_used_at: "2026-11-01T02:00:00Z",
  login_check: lc("ok", { at: "2026-11-01T01:00:00Z" }),
  can_edit: true,
  created_at: T0,
  updated_at: T0,
};
const C2: Item = {
  ...C1,
  id: "c2",
  name: "HACCHU_NAVI_LOGIN",
  description: "発注ナビのログイン",
  two_factor: "sms",
  destinations: ["hacchu-navi.example"],
  use_count: 22,
  last_used_at: "2026-11-18T01:00:00Z",
  // コードを頼んだのは 11/18 11:58（日本）。待つのは 10 分（D-117）なので 12:00 には「あと 8 分」
  login_check: lc("asking", { at: "2026-11-18T02:58:00Z", request_id: "rq-c2" }),
};
const C3: Item = {
  ...C1,
  id: "c3",
  name: "FREEE_API_KEY",
  description: "会計ソフトの API キー",
  kind: "key",
  two_factor: null,
  destinations: ["api.freee.co.jp"],
  expires_on: "2026-11-27",
  use_count: 3,
  last_used_at: "2026-10-29T05:00:00Z",
  login_check: lc(null),
};
const C4: Item = {
  ...C1,
  id: "c4",
  name: "SEIKO_PORTAL",
  description: "セイコー様の請求書システム（見るだけ）",
  destinations: ["portal.seiko.example"],
  use_count: 1,
  last_used_at: "2026-11-01T03:00:00Z",
  login_check: lc("bad_password", { at: "2026-11-18T01:20:00Z", detail: "ログイン名かパスワードが違うようです" }),
};
/** モック cred-personal の 1 行 */
const P1: Item = {
  ...C1,
  id: "p1",
  name: "MY_NOTE_LOGIN",
  description: "自分のメモアプリ",
  layer: "personal",
  use_count: 0,
  last_used_at: null,
};
const LIST = [C1, C2, C3, C4];

type Reply = { status: number; body: unknown };
const ok = (data: unknown, status = 200): Reply => ({ status, body: { data, meta: {} } });
const err = (status: number, code: string, message?: string): Reply => ({
  status,
  body: { error: code.toLowerCase(), code, message },
});
const fieldErr = (fields: Record<string, string>): Reply => ({
  status: 422,
  body: {
    error: "validation_failed",
    code: "VALIDATION_ERROR",
    details: Object.entries(fields).map(([field, message]) => ({ field, message })),
  },
});
const never = () => new Promise<never>(() => undefined);

interface Mock {
  items: Item[];
  reads: number;
  creates: Record<string, unknown>[];
  stepUps: Record<string, unknown>[];
  securityReads: number;
  /** 預けるが取り直しを求める（stepUp が通るまで 403） */
  needStepUp: boolean;
  /** 取り直しが通った後も 403（2 回目） */
  stepUpAgain: boolean;
  twoFactor: boolean;
  /** 預けるの答えを止める（二度押し） */
  holdCreate: boolean;
  /** 次の答えを差し替える（1 回だけ） */
  once: Partial<Record<"read" | "create" | "stepUp", Reply | "abort">>;
  /** 預けたログイン情報のほかの口（PATCH・DELETE・login-check など・この葉では呼ばない） */
  others: string[];
  /** 前の道すじ（/api/auth-ext/vault・/api/auth-ext/credentials）を呼んだ */
  legacy: string[];
  setupStepCalls: number;
}

async function mockApi(page: Page, items: Item[], o: Partial<Mock> = {}): Promise<Mock> {
  const m: Mock = {
    items: structuredClone(items),
    reads: 0,
    creates: [],
    stepUps: [],
    securityReads: 0,
    needStepUp: false,
    stepUpAgain: false,
    twoFactor: false,
    holdCreate: false,
    others: [],
    legacy: [],
    setupStepCalls: 0,
    ...o,
    once: { ...(o.once ?? {}) },
  };
  const take = (k: keyof Mock["once"]) => {
    const v = m.once[k];
    delete m.once[k];
    return v;
  };
  await page.route(/127\.0\.0\.1:38617/, (route) => route.fulfill({ status: 404, body: "" }));
  // 前の道すじと段の記録は数えるだけ（本物へ通す）
  page.on("request", (r) => {
    const p = new URL(r.url()).pathname;
    if (p.startsWith("/api/auth-ext/vault") || p.startsWith("/api/auth-ext/credentials")) m.legacy.push(p);
    if (p === "/api/auth-ext/setup-step" && r.method() === "POST") m.setupStepCalls += 1;
  });
  await page.route(/\/api\/v1\/(credentials|me\/security|auth\/step-up)(\/|\?|$)/, async (route: Route, req: Request) => {
    const p = new URL(req.url()).pathname;
    const method = req.method();
    const body = () => (req.postDataJSON() as Record<string, unknown> | null) ?? {};
    let r: Reply | "abort" = err(404, "NOT_FOUND");
    if (method === "GET" && p === "/api/v1/credentials") {
      m.reads += 1;
      r = take("read") ?? ok(m.items);
    } else if (method === "POST" && p === "/api/v1/credentials") {
      const b = body();
      m.creates.push(b);
      if (m.holdCreate) return never();
      const once = take("create");
      if (once) r = once;
      else if (m.needStepUp) r = err(403, "STEP_UP_REQUIRED");
      else {
        const it: Item = {
          ...C1,
          id: `new${m.creates.length}`,
          name: String(b["name"]),
          description: (b["description"] as string | undefined) ?? null,
          layer: b["layer"] === "personal" ? "personal" : "workspace",
          kind: b["kind"] === "key" ? "key" : "login",
          two_factor: b["kind"] === "key" ? null : ((b["two_factor"] as Item["two_factor"] | undefined) ?? "none"),
          destinations: (b["destinations"] as string[] | undefined) ?? [],
          expires_on: (b["expires_on"] as string | undefined) ?? null,
          use_count: 0,
          last_used_at: null,
          login_check: lc(b["kind"] === "key" ? null : "pending"),
        };
        m.items = [...m.items, it];
        r = ok(it, 201);
      }
    } else if (method === "GET" && p === "/api/v1/me/security") {
      m.securityReads += 1;
      r = ok({
        passkeys: [],
        has_password: true,
        two_factor: m.twoFactor,
        backup_codes_left: m.twoFactor ? 9 : null,
        two_factor_required: false,
        mfa_pending: false,
      });
    } else if (method === "POST" && p === "/api/v1/auth/step-up") {
      m.stepUps.push(body());
      r = take("stepUp") ?? ok({ step_up_at: NOW }, 201);
      if (r !== "abort" && r.status === 201) m.needStepUp = m.stepUpAgain;
    } else m.others.push(`${method} ${p}`);
    if (r === "abort") return route.abort("internetdisconnected");
    await route.fulfill({ status: r.status, contentType: "application/json", body: JSON.stringify(r.body) });
  });
  return m;
}

/** 本物の人（会社名・名前はモックと同じ）。段は既定で通し終わり */
async function person(step = 6) {
  const u = await signupViaApi(WS_NAME);
  await admin("update members set display_name = $2 where id = $1", [u.memberId, ME_NAME]);
  await setupStep(u.memberId, step);
  return u;
}
async function open(page: Page, width = 1440, path = PATH) {
  await page.clock.setFixedTime(new Date(NOW));
  await page.setViewportSize({ width, height: width === 375 ? 812 : 900 });
  const res = await page.goto(path);
  expect(res?.status()).toBe(200);
  await expect(page.locator(`${SEC} h1`)).toHaveText("預けたログイン情報");
}
async function openList(page: Page, width = 1440) {
  const answered = page.waitForResponse((r) => new URL(r.url()).pathname === "/api/v1/credentials");
  await open(page, width);
  await answered;
}
const row = (page: Page, name: string) => page.locator(`${SEC} .k-set-row`, { hasText: name });
const addBtn = (page: Page) => page.locator(`${SEC} .k-page-head`).getByRole("button", { name: "預ける" });
const addDialog = (page: Page) => page.getByRole("dialog", { name: "ログイン情報を預ける" });
const checkDialog = (page: Page) => page.getByRole("dialog", { name: "本人か確かめます" });
const save = (page: Page) => addDialog(page).getByRole("button", { name: "本人確認して保存" });
async function choose(page: Page, label: string, option: string) {
  await addDialog(page).getByRole("combobox", { name: label }).click();
  await page.getByRole("option", { name: option, exact: true }).click();
  await expect(addDialog(page).getByRole("combobox", { name: label })).toContainText(option);
}
/** 預ける小窓に、ログイン情報の 1 件を入れる（モック cred-add-login と同じ値） */
async function fillLogin(page: Page, o: { name?: string; destinations?: string; expires?: string } = {}) {
  const d = addDialog(page);
  await d.getByLabel("名前", { exact: true }).fill(o.name ?? "HACCHU_NAVI_LOGIN");
  await d.getByLabel("説明（任意）").fill("発注ナビのログイン");
  await d.getByLabel("ログイン ID").fill(USER_MAIL);
  await d.getByLabel("パスワード", { exact: true }).fill(FAKE_PW);
  await choose(page, "2 段階の種類", "SMS");
  await d.getByLabel("使える場所").fill(o.destinations ?? "hacchu-navi.example, www.hacchu-navi.example");
  await d.getByLabel("期限（任意）").fill(o.expires ?? "2027/11/10");
}
async function openAdd(page: Page) {
  await addBtn(page).click();
  await expect(addDialog(page)).toBeVisible();
}

// ---------------------------------------------------------------- モックと本番の突き合わせ（共通の道具 matchMock）
const BOX = ["width", "height", "x", "y", "background-color", "border-top-color", "border-top-left-radius"];
const TXT = ["font-size", "font-weight", "color", "line-height", "texts"];
const pair = (name: string, sel: string, props: string[]): FidelityPair => ({
  name,
  role: name,
  canvas: sel,
  app: sel,
  props,
});
const BODY_PAIRS: FidelityPair[] = [
  pair("cred-h1", `${SEC} h1`, ["x", "y", ...TXT]),
  pair("cred-desc", `${SEC} .k-desc`, ["x", "y", ...TXT]),
  pair("cred-add", `${SEC} .k-page-head button`, [...BOX, "font-size", "color", "opacity", "texts"]),
  pair("cred-note-box", `${SEC} .k-auth-note-box`, [...BOX, "font-size", "texts"]),
  pair("cred-tab", `${SEC} .k-tab`, [...BOX, "font-size", "color", "texts"]),
  pair("cred-card", `${SEC} .k-set-card`, BOX),
  pair("cred-card-head", `${SEC} .k-set-card-head`, ["x", "y", ...TXT]),
  pair("cred-row", `${SEC} .k-set-row`, [...BOX, "padding-top", "padding-left"]),
  pair("cred-name", `${SEC} .k-set-name`, ["x", "y", ...TXT]),
  // 行の中身の字は比べない：モックの見本の字（使うもの・この 1 か月の回数・チケット番号）は表に元の値が無い（代表に聞く ③）。字の形は K356-UI-004 が見る
  pair("cred-detail", `${SEC} .k-set-detail`, ["x", "y", "font-size", "color"]),
  pair("cred-pill", `${SEC} .k-set-pill`, [...BOX, "font-size", "color", "texts"]),
  pair("cred-btn", `${SEC} .k-set-btn`, [...BOX, "font-size", "color", "opacity", "texts"]),
  pair("cred-set-note", `${SEC} .k-set-note`, ["x", "y", "font-size", "color", "texts"]),
  pair("cred-result", `${SEC} .k-auth-result`, [...BOX, "texts"]),
  pair("me-sub", ME_SUB, ["width", "x", "y"]),
];
const DLG = ".k-dialog";
const DIALOG_PAIRS: FidelityPair[] = [
  pair("dlg", DLG, [...BOX, "padding-top"]),
  pair("dlg-title", `${DLG} .k-dialog-title`, ["x", "y", ...TXT]),
  pair("dlg-sub", `${DLG} .k-dialog-sub`, ["x", "y", "font-size", "color", "texts"]),
  pair("dlg-label", `${DLG} label`, ["x", "y", ...TXT]),
  pair("dlg-input", `${DLG} input:not(.k-login-code-box)`, [...BOX, "font-size"]),
  pair("dlg-select", `${DLG} .k-select-trigger`, [...BOX, "font-size", "texts"]),
  pair("dlg-hint", `${DLG} .k-hint`, ["x", "y", "font-size", "color", "texts"]),
  pair("dlg-error", `${DLG} .k-err`, ["x", "y", "font-size", "color", "texts"]),
  pair("dlg-note-box", `${DLG} .k-auth-note-box`, [...BOX, "font-size", "texts"]),
  pair("dlg-btn", `${DLG} .k-dialog-actions button`, [...BOX, "font-size", "color", "texts"]),
];
type PairsOptions = MatchOptions & { pairs: FidelityPair[]; base: string };

/** 本文の状態：本番の一覧の答え（タブ・読めない） */
const BODY_PROD: Record<string, { items: Item[]; o?: Partial<Mock>; tab?: "自分だけ" }> = {
  "cred-list": { items: LIST },
  "cred-empty": { items: [] },
  "cred-personal": { items: [...LIST, P1], tab: "自分だけ" },
  "cred-failed": { items: LIST, o: { once: { read: err(503, "SERVICE_UNAVAILABLE") } } },
};
for (const [id, c] of Object.entries(BODY_PROD)) {
  for (const w of MATCH_WIDTHS) {
    test(`K356-UI-001 ${id} 幅 ${w}：外枠の中の本文（見出し・知らせ・タブ・カード・行の名前・中身の位置と字の大きさ・札・注）の値がモックと同じ（行の操作のボタンの薄さは K-357 まで灰色なので比べない）`, async ({
      browser,
    }) => {
      const u = await person();
      const opts: PairsOptions = { pairs: BODY_PAIRS, base: "/dev/mock/f3", skip: ["cred-btn:opacity"] };
      const { rows, bad } = await matchMock(
        browser,
        id,
        w,
        async (page) => {
          await loginAs(page, u.token);
          await mockApi(page, c.items, c.o);
          await openList(page, w);
          if (c.tab) {
            await page.locator(SEC).getByRole("tab", { name: c.tab }).click();
            await expect(page.locator(SEC).getByRole("tab", { name: c.tab })).toHaveAttribute("aria-selected", "true");
          }
        },
        opts,
      );
      expect(new Set(rows.map((r) => r.part)), "本文の役で比べた").toContain("cred-h1");
      expect(bad, bad.join("\n")).toEqual([]);
    });
  }
}

/** 小窓の状態：本番で開く手順 */
const DIALOG_PROD: Record<string, { o?: Partial<Mock>; act: (p: Page) => Promise<void> }> = {
  "cred-add-login": {
    act: async (p) => {
      await openAdd(p);
      await fillLogin(p, { destinations: "hacchu-navi.example" });
    },
  },
  "cred-add-key": {
    act: async (p) => {
      await openAdd(p);
      await choose(p, "種類", "API キー・値");
      await addDialog(p).getByLabel("名前", { exact: true }).fill("FREEE_API_KEY");
    },
  },
  "cred-add-error": {
    o: {
      once: { create: fieldErr({ name: "名前は英大文字と _ だけ。この名前は、このワークスペースにもうあります" }) },
    },
    act: async (p) => {
      await openAdd(p);
      await choose(p, "種類", "API キー・値");
      await addDialog(p).getByLabel("名前", { exact: true }).fill("freee-api-key");
      await addDialog(p).getByLabel("値", { exact: true }).fill("k356-value");
      await addDialog(p).getByLabel("使える場所").fill("api.freee.co.jp");
      await save(p).click();
      await expect(addDialog(p)).toContainText("名前は英大文字と _ だけ。この名前は、このワークスペースにもうあります");
    },
  },
  "cred-stepup": {
    o: { needStepUp: true },
    act: async (p) => {
      await openAdd(p);
      await fillLogin(p);
      await save(p).click();
      await expect(checkDialog(p)).toBeVisible();
    },
  },
};
for (const [id, c] of Object.entries(DIALOG_PROD)) {
  for (const w of MATCH_WIDTHS) {
    test(`K356-UI-002 ${id} 幅 ${w}：小窓（箱・題・補足・項目名・欄・選ぶ欄・注・誤りの文・注の箱・ボタン）の値がモックと同じ`, async ({
      browser,
    }) => {
      const u = await person();
      const opts: PairsOptions = { pairs: DIALOG_PAIRS, base: "/dev/mock/f3", blur: true };
      const { rows, bad } = await matchMock(
        browser,
        id,
        w,
        async (page) => {
          await loginAs(page, u.token);
          await mockApi(page, LIST, c.o);
          await openList(page, w);
          await c.act(page);
          await expect(page.locator(DLG).last()).toBeVisible();
          await page.evaluate(() => window.scrollTo(0, 0));
        },
        opts,
      );
      expect(new Set(rows.map((r) => r.part)), "小窓の役で比べた").toContain("dlg-title");
      expect(bad, bad.join("\n")).toEqual([]);
    });
  }
}

// ---------------------------------------------------------------- 一覧

test("K356-UI-003 開く：外枠・パンくず「自分の設定 › 預けたログイン情報」・第 2 ナビの今の項目・h1。一覧の口はちょうど 1 回・前の道すじ（/api/auth-ext/vault）は 0 回・getMySecurity は呼ばない", async ({
  page,
}) => {
  const u = await person();
  await loginAs(page, u.token);
  const m = await mockApi(page, LIST);
  await openList(page);
  await expect(page.locator(".k-shell").first()).toBeVisible();
  await expect(page.getByText("自分の設定").first()).toBeVisible();
  await expect(page.locator(ME_SUB).getByRole("link", { name: "預けたログイン情報" })).toHaveAttribute(
    "aria-current",
    "page",
  );
  await expect(page.locator(`${SEC} .k-set-row`)).toHaveCount(4);
  expect(m.reads).toBe(1);
  expect(m.legacy).toEqual([]);
  expect(m.securityReads).toBe(0);
});

test("K356-UI-004 行の中身：名前・説明・使える場所・使われ方（これまでに N 回 ・ 最後 MM/DD／今日／まだ使っていない）・札・補足（コードを待っている（あと N 分）・M/D HH:MM に確かめた・あと N 日で期限）。使うもの（やり方・取引先）は表に元の値が無いので出さない", async ({
  page,
}) => {
  const u = await person();
  await loginAs(page, u.token);
  await mockApi(page, LIST);
  await openList(page);
  const detail = (n: string) => row(page, n).locator(".k-set-detail");
  const pill = (n: string) => row(page, n).locator(".k-set-pill");
  await expect(detail("GMAIL_WORK")).toHaveText(
    "会社の Gmail（送信用） ・ 使える場所：mail.google.com・smtp.gmail.comこれまでに 18 回 ・ 最後 11/01",
  );
  await expect(pill("GMAIL_WORK")).toHaveText("使える");
  await expect(detail("HACCHU_NAVI_LOGIN")).toContainText("これまでに 22 回 ・ 最後 今日 ・ SMS のコードを待っている（あと 8 分）");
  await expect(pill("HACCHU_NAVI_LOGIN")).toHaveText("コードが要る");
  await expect(detail("FREEE_API_KEY")).toContainText("これまでに 3 回 ・ 最後 10/29 ・ あと 9 日で期限");
  await expect(pill("FREEE_API_KEY")).toHaveText("期限が近い");
  await expect(detail("SEIKO_PORTAL")).toContainText("これまでに 1 回 ・ 最後 11/01 ・ 11/18 10:20 に確かめた");
  await expect(pill("SEIKO_PORTAL")).toHaveText("パスワードが違う");
  await expect(page.locator(SEC)).not.toContainText("やり方「");
  // 値・参照の番号は画面のどこにも出さない
  await expect(page.locator(SEC)).not.toContainText("vault");
  await expect(page.locator(SEC)).not.toContainText("sec_");
});

test("K356-UI-005 札の決め方：確かめが使える（か鍵）で、期限まで 14 日（その日を含む）なら「期限が近い」・15 日なら「使える」。期限が過ぎていれば「期限が近い」と「期限が過ぎています」。確かめが使えるでなければ確かめの札が先", async ({
  page,
}) => {
  const u = await person();
  await loginAs(page, u.token);
  await mockApi(page, [
    { ...C3, id: "e14", name: "IN_14_DAYS", expires_on: "2026-12-02" },
    { ...C3, id: "e15", name: "IN_15_DAYS", expires_on: "2026-12-03" },
    { ...C3, id: "ep", name: "PAST_DUE", expires_on: "2026-11-10" },
    { ...C4, id: "eb", name: "BAD_AND_SOON", expires_on: "2026-11-20" },
  ]);
  await openList(page);
  await expect(row(page, "IN_14_DAYS").locator(".k-set-pill")).toHaveText("期限が近い");
  await expect(row(page, "IN_14_DAYS").locator(".k-set-detail")).toContainText("あと 14 日で期限");
  await expect(row(page, "IN_15_DAYS").locator(".k-set-pill")).toHaveText("使える");
  await expect(row(page, "PAST_DUE").locator(".k-set-pill")).toHaveText("期限が近い");
  await expect(row(page, "PAST_DUE").locator(".k-set-detail")).toContainText("期限が過ぎています");
  await expect(row(page, "BAD_AND_SOON").locator(".k-set-pill")).toHaveText("パスワードが違う");
});

test("K356-UI-006 タブ：ワークスペースの物と自分だけの物を分けて出す（見出しの件数はタブごと）。タブを替えても一覧の口を呼び直さない。使ったことが無い行は「まだ使っていない」", async ({
  page,
}) => {
  const u = await person();
  await loginAs(page, u.token);
  const m = await mockApi(page, [...LIST, P1]);
  await openList(page);
  await expect(page.locator(`${SEC} .k-set-card-head h2`)).toHaveText("4 件");
  await expect(row(page, "MY_NOTE_LOGIN")).toHaveCount(0);
  await page.locator(SEC).getByRole("tab", { name: "自分だけ" }).click();
  await expect(page.locator(`${SEC} .k-set-card-head h2`)).toHaveText("1 件");
  await expect(row(page, "MY_NOTE_LOGIN").locator(".k-set-detail")).toContainText("まだ使っていない");
  await expect(row(page, "GMAIL_WORK")).toHaveCount(0);
  await expect(page.locator(SEC)).toContainText(`ワークスペース（${WS_NAME}）の物は`);
  await expect(page.locator(SEC)).toContainText(`自分だけ（${ME_NAME}）の物は`);
  expect(m.reads).toBe(1);
});

test("K356-UI-007 空：1 件も無い → 「まだ預けていません」のカードと知らせ（自分だけのタブも同じ）。「預ける」は押せる", async ({
  page,
}) => {
  const u = await person();
  await loginAs(page, u.token);
  await mockApi(page, []);
  await openList(page);
  await expect(page.locator(`${SEC} .k-set-card-head h2`)).toHaveText("まだ預けていません");
  await page.locator(SEC).getByRole("tab", { name: "自分だけ" }).click();
  await expect(page.locator(`${SEC} .k-set-card-head h2`)).toHaveText("まだ預けていません");
  await expect(addBtn(page)).toBeEnabled();
});

test("K356-UI-008 読めない：一覧の口が 503 → 赤の箱「預けたログイン情報を読めませんでした。少し待ってから、このページをもう一度開いてください」。網が切れたときも同じ箱。開き直して読めれば一覧", async ({
  page,
}) => {
  const u = await person();
  await loginAs(page, u.token);
  const m = await mockApi(page, LIST, { once: { read: err(503, "SERVICE_UNAVAILABLE") } });
  await openList(page);
  const failed = page.locator(`${SEC} .k-auth-result[role="alert"]`);
  await expect(failed).toHaveText(/預けたログイン情報を読めませんでした。少し待ってから、このページをもう一度開いてください/);
  await expect(page.locator(`${SEC} .k-set-row`)).toHaveCount(0);
  m.once.read = "abort";
  await open(page);
  await expect(failed).toBeVisible();
  await openList(page);
  await expect(page.locator(`${SEC} .k-set-row`)).toHaveCount(4);
});

test("K356-UI-009 ログインが切れた：一覧の口が 401 → /login?next=%2Fsettings%2Fcredentials へ移る", async ({ page }) => {
  const u = await person();
  await loginAs(page, u.token);
  await mockApi(page, LIST, { once: { read: err(401, "UNAUTHENTICATED") } });
  await page.clock.setFixedTime(new Date(NOW));
  await page.goto(PATH);
  await page.waitForURL(/\/login\?next=%2Fsettings%2Fcredentials$/);
});

// ---------------------------------------------------------------- 預ける

test("K356-UI-010 預ける（ログイン情報）：入れて「本人確認して保存」→ POST /api/v1/credentials が 1 回・体は決めた形。小窓が閉じ、一覧を読み直して新しい行（札「確かめている」）が出る。パスワードは画面に残らない", async ({
  page,
}) => {
  const u = await person();
  await loginAs(page, u.token);
  const m = await mockApi(page, LIST);
  await openList(page);
  await openAdd(page);
  await fillLogin(page);
  await save(page).click();
  await expect(addDialog(page)).toHaveCount(0);
  await expect(row(page, "HACCHU_NAVI_LOGIN").filter({ hasText: "www.hacchu-navi.example" }).locator(".k-set-pill")).toHaveText(
    "確かめている",
  );
  expect(m.creates).toEqual([
    {
      kind: "login",
      layer: "workspace",
      name: "HACCHU_NAVI_LOGIN",
      description: "発注ナビのログイン",
      login: USER_MAIL,
      password: FAKE_PW,
      two_factor: "sms",
      destinations: ["hacchu-navi.example", "www.hacchu-navi.example"],
      expires_on: "2027-11-10",
    },
  ]);
  expect(m.reads).toBe(2);
  expect(await page.content()).not.toContain(FAKE_PW);
});

test("K356-UI-011 預ける（API キー・値）：種類を替えるとログイン ID・パスワード・2 段階の欄が消え「値」が出る。体は kind key と value（login・password・two_factor を送らない）。説明が空なら送らない", async ({
  page,
}) => {
  const u = await person();
  await loginAs(page, u.token);
  const m = await mockApi(page, LIST);
  await openList(page);
  await openAdd(page);
  await choose(page, "種類", "API キー・値");
  const d = addDialog(page);
  await expect(d.getByLabel("ログイン ID")).toHaveCount(0);
  await expect(d.getByRole("combobox", { name: "2 段階の種類" })).toHaveCount(0);
  await d.getByLabel("名前", { exact: true }).fill("FREEE_API_KEY_2");
  await d.getByLabel("値", { exact: true }).fill(FAKE_VALUE);
  await d.getByLabel("使える場所").fill("api.freee.co.jp");
  await save(page).click();
  await expect(d).toHaveCount(0);
  expect(m.creates).toEqual([
    {
      kind: "key",
      layer: "workspace",
      name: "FREEE_API_KEY_2",
      value: FAKE_VALUE,
      destinations: ["api.freee.co.jp"],
    },
  ]);
});

test("K356-UI-012 2 段階が「認証アプリ（鍵を預ける）」のときだけ「認証アプリの鍵」の欄が出て、体に totp_secret が入る（SMS に戻すと欄が消え、送らない）", async ({
  page,
}) => {
  const u = await person();
  await loginAs(page, u.token);
  const m = await mockApi(page, LIST);
  await openList(page);
  await openAdd(page);
  await fillLogin(page, { name: "TOTP_SITE" });
  const d = addDialog(page);
  await expect(d.getByLabel("認証アプリの鍵")).toHaveCount(0);
  await choose(page, "2 段階の種類", "認証アプリ（鍵を預ける）");
  await d.getByLabel("認証アプリの鍵").fill(FAKE_TOTP);
  await save(page).click();
  await expect(d).toHaveCount(0);
  expect(m.creates[0]).toMatchObject({ two_factor: "totp", totp_secret: FAKE_TOTP });
  await openAdd(page);
  await fillLogin(page, { name: "SMS_SITE" });
  await choose(page, "2 段階の種類", "認証アプリ（鍵を預ける）");
  await choose(page, "2 段階の種類", "SMS");
  await expect(d.getByLabel("認証アプリの鍵")).toHaveCount(0);
  await save(page).click();
  await expect(d).toHaveCount(0);
  expect(m.creates[1]).not.toHaveProperty("totp_secret");
});

test("K356-UI-013 表記ゆらぎ：名前は NFKC・前後の空白を取り・大文字に（ｈａｃｃｈｕ＿ｎａｖｉ → HACCHU_NAVI）。使える場所はカンマ・読点・空白で区切り、NFKC・小文字・空は捨てる。期限の / は - に", async ({
  page,
}) => {
  const u = await person();
  await loginAs(page, u.token);
  const m = await mockApi(page, LIST);
  await openList(page);
  await openAdd(page);
  await fillLogin(page, {
    name: "  ｈａｃｃｈｕ＿ｎａｖｉ ",
    destinations: " Hacchu-Navi.Example、ＡＰＩ.example.com ,, ",
    expires: " 2027/1/5 ",
  });
  await save(page).click();
  await expect(addDialog(page)).toHaveCount(0);
  expect(m.creates[0]).toMatchObject({
    name: "HACCHU_NAVI",
    destinations: ["hacchu-navi.example", "api.example.com"],
    expires_on: "2027-01-05",
  });
});

test("K356-UI-014 預ける先を「自分だけ」にして保存 → 体の layer は personal。「自分だけ」のタブに替わり、新しい行が出る", async ({
  page,
}) => {
  const u = await person();
  await loginAs(page, u.token);
  const m = await mockApi(page, LIST);
  await openList(page);
  await openAdd(page);
  await fillLogin(page, { name: "MY_OWN_LOGIN" });
  await choose(page, "預ける先", "自分だけ");
  await save(page).click();
  await expect(addDialog(page)).toHaveCount(0);
  expect(m.creates[0]).toMatchObject({ layer: "personal" });
  await expect(page.locator(SEC).getByRole("tab", { name: "自分だけ" })).toHaveAttribute("aria-selected", "true");
  await expect(row(page, "MY_OWN_LOGIN")).toHaveCount(1);
});

test("K356-UI-015 口の 422：欄ごとの文（名前・使える場所・パスワード・期限）をその欄の下に出す。小窓は開いたまま・入れた値は残る・もう一度押せる", async ({
  page,
}) => {
  const u = await person();
  await loginAs(page, u.token);
  await mockApi(page, LIST, {
    once: {
      create: fieldErr({
        name: "名前は英大文字と _ にしてください",
        destinations: "使える場所を 1 つ以上入れてください",
        password: "パスワードを入れてください",
        expires_on: "期限は今日より後の日にしてください",
      }),
    },
  });
  await openList(page);
  await openAdd(page);
  await fillLogin(page);
  await save(page).click();
  const d = addDialog(page);
  const field = (label: string) => d.locator(".k-field", { has: page.getByLabel(label, { exact: true }) });
  await expect(field("名前")).toContainText("名前は英大文字と _ にしてください");
  await expect(field("使える場所")).toContainText("使える場所を 1 つ以上入れてください");
  await expect(field("パスワード")).toContainText("パスワードを入れてください");
  await expect(field("期限（任意）")).toContainText("期限は今日より後の日にしてください");
  await expect(d.getByLabel("名前", { exact: true })).toHaveValue("HACCHU_NAVI_LOGIN");
  await expect(d.getByLabel("ログイン ID")).toHaveValue(USER_MAIL);
  await expect(save(page)).toBeEnabled();
});

test("K356-UI-016 口の 409（同じ預ける先に同じ名前がある）：口の文を名前の欄の下に出す（モック cred-add-error の場所）。小窓は開いたまま", async ({
  page,
}) => {
  const u = await person();
  await loginAs(page, u.token);
  const dup = "この名前は、このワークスペースにもうあります";
  await mockApi(page, LIST, { once: { create: err(409, "CREDENTIAL_NAME_TAKEN", dup) } });
  await openList(page);
  await openAdd(page);
  await fillLogin(page, { name: "GMAIL_WORK" });
  await save(page).click();
  const d = addDialog(page);
  await expect(d.locator(".k-field", { has: page.getByLabel("名前", { exact: true }) })).toContainText(dup);
  await expect(d).toBeVisible();
});

test("K356-UI-017 本人確認の取り直し：口が 403 STEP_UP_REQUIRED → 預ける小窓が閉じ、取り直しの小窓（理由「ログイン情報を預ける前に、本人か確かめます」・パスワードの欄）。getMySecurity はこのとき 1 回。通ると同じ体で預けるをもう 1 回呼び、行が出る", async ({
  page,
}) => {
  const u = await person();
  await loginAs(page, u.token);
  const m = await mockApi(page, LIST, { needStepUp: true });
  await openList(page);
  await openAdd(page);
  await fillLogin(page);
  await save(page).click();
  await expect(checkDialog(page)).toBeVisible();
  await expect(checkDialog(page)).toContainText("ログイン情報を預ける前に、本人か確かめます");
  await expect(addDialog(page)).toHaveCount(0);
  expect(m.securityReads).toBe(1);
  await checkDialog(page).getByLabel("パスワード", { exact: true }).fill(STEP_PW);
  await checkDialog(page).getByRole("button", { name: "確かめる", exact: true }).click();
  await expect(checkDialog(page)).toHaveCount(0);
  await expect(row(page, "www.hacchu-navi.example")).toHaveCount(1);
  expect(m.stepUps).toEqual([{ password: STEP_PW }]);
  expect(m.creates).toHaveLength(2);
  expect(m.creates[1]).toEqual(m.creates[0]);
});

test("K356-UI-018 取り直しで「やめる」：預けるはもう呼ばない（1 回のまま）。預ける小窓に戻り、入れた値（パスワードも）が残る", async ({
  page,
}) => {
  const u = await person();
  await loginAs(page, u.token);
  const m = await mockApi(page, LIST, { needStepUp: true });
  await openList(page);
  await openAdd(page);
  await fillLogin(page);
  await save(page).click();
  await checkDialog(page).getByRole("button", { name: "やめる" }).click();
  await expect(checkDialog(page)).toHaveCount(0);
  await expect(addDialog(page)).toBeVisible();
  await expect(addDialog(page).getByLabel("名前", { exact: true })).toHaveValue("HACCHU_NAVI_LOGIN");
  await expect(addDialog(page).getByLabel("パスワード", { exact: true })).toHaveValue(FAKE_PW);
  expect(m.creates).toHaveLength(1);
  expect(m.stepUps).toHaveLength(0);
});

test("K356-UI-019 手順 S3 の失敗：取り直しの口が 401 STEP_UP_FAILED（違うパスワード）→ 取り直しの小窓に口の文・閉じない。通った後も預けるが 403 STEP_UP_REQUIRED → 2 回目は取り直しを開かず、預ける小窓に戻って赤の知らせ（口の文）。預けるは 2 回まで", async ({
  page,
}) => {
  const u = await person();
  await loginAs(page, u.token);
  const wrong = "パスワードが違います";
  const again = "本人確認を取り直してから、もう一度押してください";
  const m = await mockApi(page, LIST, {
    needStepUp: true,
    once: { stepUp: err(401, "STEP_UP_FAILED", wrong) },
  });
  await openList(page);
  await openAdd(page);
  await fillLogin(page);
  await save(page).click();
  await checkDialog(page).getByLabel("パスワード", { exact: true }).fill(["wrong", "k356"].join("-"));
  await checkDialog(page).getByRole("button", { name: "確かめる", exact: true }).click();
  await expect(checkDialog(page)).toContainText(wrong);
  expect(m.creates).toHaveLength(1);
  await checkDialog(page).getByLabel("パスワード", { exact: true }).fill(STEP_PW);
  // 取り直しの後の預けるは 403（口の文つき）
  m.once.create = err(403, "STEP_UP_REQUIRED", again);
  await checkDialog(page).getByRole("button", { name: "確かめる", exact: true }).click();
  await expect(addDialog(page)).toBeVisible();
  await expect(addDialog(page).locator('[role="alert"]')).toHaveText(new RegExp(again));
  await expect(checkDialog(page)).toHaveCount(0);
  expect(m.creates).toHaveLength(2);
  expect(m.stepUps).toHaveLength(2);
});

test("K356-UI-020 2 段階を付けている人の取り直し：取り直しの小窓に 6 けたの枠も出る（getMySecurity の two_factor が true）", async ({
  page,
}) => {
  const u = await person();
  await loginAs(page, u.token);
  await mockApi(page, LIST, { needStepUp: true, twoFactor: true });
  await openList(page);
  await openAdd(page);
  await fillLogin(page);
  await save(page).click();
  await expect(checkDialog(page).locator(".k-login-code-box")).toHaveCount(6);
});

test("K356-UI-021 二度押し：答えを止めた間に「本人確認して保存」を 2 回押しても、預けるの口は 1 回。待っている間ボタンは押せない", async ({
  page,
}) => {
  const u = await person();
  await loginAs(page, u.token);
  const m = await mockApi(page, LIST, { holdCreate: true });
  await openList(page);
  await openAdd(page);
  await fillLogin(page);
  const sent = page.waitForRequest((r) => r.method() === "POST" && new URL(r.url()).pathname === "/api/v1/credentials");
  await save(page).click();
  await sent;
  await save(page).click({ force: true });
  await expect(save(page)).toBeDisabled();
  expect(m.creates).toHaveLength(1);
});

test("K356-UI-022 失敗：預けるの口が 503 → 小窓の中に赤の知らせ（口の文）・閉じない・値が残る・もう一度押せる。網が切れたとき → 正本 E-PAGE-008 の文", async ({
  page,
}) => {
  const u = await person();
  await loginAs(page, u.token);
  const down = "いま Kaname の調子が悪くなっています。少し待ってから、もう一度押してください";
  const m = await mockApi(page, LIST, { once: { create: err(503, "SERVICE_UNAVAILABLE", down) } });
  await openList(page);
  await openAdd(page);
  await fillLogin(page);
  await save(page).click();
  const alert = addDialog(page).locator('[role="alert"]');
  await expect(alert).toHaveText(new RegExp(down));
  await expect(addDialog(page).getByLabel("名前", { exact: true })).toHaveValue("HACCHU_NAVI_LOGIN");
  await expect(save(page)).toBeEnabled();
  m.once.create = "abort";
  await save(page).click();
  await expect(alert).toHaveText(new RegExp(msg("E-PAGE-008")));
  expect(m.creates).toHaveLength(2);
});

test("K356-UI-023 ログインが切れた（預けるの口が 401）：小窓に正本 E-PAGE-005 の文。小窓は閉じず、ページは移らない", async ({
  page,
}) => {
  const u = await person();
  await loginAs(page, u.token);
  await mockApi(page, LIST, { once: { create: err(401, "UNAUTHENTICATED") } });
  await openList(page);
  await openAdd(page);
  await fillLogin(page);
  await save(page).click();
  await expect(addDialog(page).locator('[role="alert"]')).toHaveText(new RegExp(msg("E-PAGE-005")));
  await expect(page).toHaveURL(new RegExp(`${PATH}$`));
});

test("K356-UI-024 「やめる」と Esc：何も送らず小窓が閉じる。次に開くと欄は空（前の入力を残さない・既定は ログイン情報・ワークスペース・SMS でなく なし）", async ({
  page,
}) => {
  const u = await person();
  await loginAs(page, u.token);
  const m = await mockApi(page, LIST);
  await openList(page);
  await openAdd(page);
  await fillLogin(page);
  await addDialog(page).getByRole("button", { name: "やめる" }).click();
  await expect(addDialog(page)).toHaveCount(0);
  await openAdd(page);
  const d = addDialog(page);
  await expect(d.getByLabel("名前", { exact: true })).toHaveValue("");
  await expect(d.getByLabel("パスワード", { exact: true })).toHaveValue("");
  await expect(d.getByRole("combobox", { name: "種類" })).toContainText("ログイン情報（ID とパスワード）");
  await expect(d.getByRole("combobox", { name: "2 段階の種類" })).toContainText("なし");
  await expect(d.getByRole("combobox", { name: "預ける先" })).toContainText(WS_NAME);
  await page.keyboard.press("Escape");
  await expect(d).toHaveCount(0);
  expect(m.creates).toEqual([]);
});

test("K356-UI-025 行の操作はモックどおり出す（キャンバスに在る物は隠さない・D-145.9）：どの行にも「上書き」「消す」、コードが要る行に「コードを入れる」、パスワードが違う行に「もう一度確かめる」。押せるかは K-357 が受け持つ（K-357 が入る前は灰色・後は押せる。どちらでもこの行は通る）", async ({
  page,
}) => {
  const u = await person();
  await loginAs(page, u.token);
  await mockApi(page, LIST);
  await openList(page);
  for (const n of ["GMAIL_WORK", "HACCHU_NAVI_LOGIN", "FREEE_API_KEY", "SEIKO_PORTAL"]) {
    await expect(row(page, n).getByRole("button", { name: "上書き", exact: true }), n).toBeVisible();
    await expect(row(page, n).getByRole("button", { name: "消す", exact: true }), n).toBeVisible();
  }
  await expect(row(page, "HACCHU_NAVI_LOGIN").getByRole("button", { name: "コードを入れる", exact: true })).toBeVisible();
  await expect(row(page, "SEIKO_PORTAL").getByRole("button", { name: "もう一度確かめる", exact: true })).toBeVisible();
  await expect(row(page, "GMAIL_WORK").getByRole("button", { name: "もう一度確かめる", exact: true })).toHaveCount(0);
});

test("K356-UI-026 はじめの設定の段 4（D-089）：段 3 まで通した人が 1 件預けると members.setup_step が 4 になる（段を通す口を 1 回）。通し終えた人（段 6）は段を通す口を呼ばない", async ({
  page,
  browser,
}) => {
  const u = await person(3);
  await loginAs(page, u.token);
  const m = await mockApi(page, LIST);
  await openList(page);
  await openAdd(page);
  await fillLogin(page);
  await save(page).click();
  await expect(addDialog(page)).toHaveCount(0);
  await expect
    .poll(async () => (await admin<{ s: number }>("select setup_step as s from members where id = $1", [u.memberId]))[0]!.s)
    .toBe(4);
  expect(m.setupStepCalls).toBe(1);

  const done = await person(6);
  const p2 = await browser.newPage();
  await loginAs(p2, done.token);
  const m2 = await mockApi(p2, LIST);
  await openList(p2);
  await openAdd(p2);
  await fillLogin(p2);
  await save(p2).click();
  await expect(addDialog(p2)).toHaveCount(0);
  await expect(row(p2, "www.hacchu-navi.example")).toHaveCount(1);
  expect(m2.setupStepCalls).toBe(0);
  await p2.close();
});

test("K356-UI-027 幅 320〜1440（一覧と預ける小窓）：横溢れ 0・h1 の 1 文字目が画面の中・タブが溢れない・小窓が画面の中で「本人確認して保存」が見える", async ({
  page,
}) => {
  const u = await person();
  await loginAs(page, u.token);
  await mockApi(page, [...LIST, P1]);
  const over = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  for (const w of WIDTHS) {
    await openList(page, w);
    expect(await over(), `幅 ${w} の一覧の横溢れ`).toBe(0);
    const tabs = await page.locator(`${SEC} .k-tabs-list`).evaluate((e) => e.scrollWidth - e.clientWidth);
    expect(tabs, `幅 ${w} のタブ`).toBeLessThanOrEqual(0);
    const x = await page.locator(`${SEC} h1`).evaluate((e) => {
      const r = document.createRange();
      r.setStart(e.firstChild ?? e, 0);
      r.setEnd(e.firstChild ?? e, 1);
      return r.getBoundingClientRect().left;
    });
    expect(x, `幅 ${w} の h1 の 1 文字目`).toBeGreaterThanOrEqual(0);
    await openAdd(page);
    const b = await page.locator(".k-dialog").last().boundingBox();
    const vw = await page.evaluate(() => window.innerWidth);
    expect(b).not.toBeNull();
    expect(b!.x).toBeGreaterThanOrEqual(0);
    expect(b!.x + b!.width).toBeLessThanOrEqual(vw + 0.5);
    await expect(save(page)).toBeInViewport();
    await addDialog(page).getByRole("button", { name: "やめる" }).click();
    await expect(addDialog(page)).toHaveCount(0);
  }
});

test("K356-UI-028 手順 S4 の失敗：段を通す口（/api/auth-ext/setup-step）が 503 でも、預けたことは成功のまま（小窓が閉じ・行が出る・赤の知らせを出さない）。段は 3 のまま（次に預けたときにもう一度通す）", async ({
  page,
}) => {
  const u = await person(3);
  await loginAs(page, u.token);
  await page.route(/\/api\/auth-ext\/setup-step$/, (route) =>
    route.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ error: "down", code: "DOWN" }) }),
  );
  const m = await mockApi(page, LIST);
  await openList(page);
  await openAdd(page);
  await fillLogin(page);
  const marked = page.waitForResponse((r) => new URL(r.url()).pathname === "/api/auth-ext/setup-step");
  await save(page).click();
  await marked;
  await expect(addDialog(page)).toHaveCount(0);
  await expect(row(page, "www.hacchu-navi.example")).toHaveCount(1);
  await expect(page.locator(`${SEC} [role="alert"]`)).toHaveCount(0);
  expect(m.setupStepCalls).toBe(1);
  expect((await admin<{ s: number }>("select setup_step as s from members where id = $1", [u.memberId]))[0]!.s).toBe(3);
});

test("K356-UI-029 確かめの状態（login_check.state）から札と補足を決める：null の鍵は使える・null のログインは「まだ確かめていない」・pending／running／waiting は確かめている・no_bridge は PC がつながると確かめる・bad_code はパスワードが違う・needs_2fa／unreachable／no_form／stopped／no_answer は「止まった」と口の detail の文", async ({
  page,
}) => {
  const u = await person();
  await loginAs(page, u.token);
  const L = (name: string, state: CheckState | null, detail: string | null = null): Item => ({
    ...C1,
    id: name,
    name,
    login_check: lc(state, { at: "2026-11-18T01:20:00Z", detail }),
  });
  await mockApi(page, [
    { ...C3, id: "k0", name: "KEY_NO_EXPIRY", expires_on: null },
    L("LOGIN_UNCHECKED", null),
    L("S_PENDING", "pending"),
    L("S_RUNNING", "running"),
    L("S_WAITING", "waiting"),
    L("S_NO_BRIDGE", "no_bridge"),
    L("S_BAD_CODE", "bad_code"),
    L("S_NEEDS_2FA", "needs_2fa", "2 段階認証が要ります。上書きで 2 段階の種類を選んでください"),
    L("S_UNREACHABLE", "unreachable", "サービスに届きませんでした"),
    L("S_NO_FORM", "no_form", "ログインの画面が見つかりませんでした"),
    L("S_STOPPED", "stopped", "PC が途中で止まりました"),
    L("S_NO_ANSWER", "no_answer", "10 分のあいだにコードが届かなかったので止めました"),
  ]);
  await openList(page);
  const pill = (n: string) => row(page, n).locator(".k-set-pill");
  await expect(pill("KEY_NO_EXPIRY")).toHaveText("使える");
  await expect(pill("LOGIN_UNCHECKED")).toHaveText("まだ確かめていない");
  for (const n of ["S_PENDING", "S_RUNNING", "S_WAITING"]) await expect(pill(n), n).toHaveText("確かめている");
  await expect(pill("S_NO_BRIDGE")).toHaveText("PC がつながると確かめる");
  await expect(row(page, "S_NO_BRIDGE").locator(".k-set-detail")).toContainText("PC をつなぐと、1 回ログインして確かめる");
  await expect(pill("S_BAD_CODE")).toHaveText("パスワードが違う");
  for (const [n, d] of [
    ["S_NEEDS_2FA", "2 段階認証が要ります。上書きで 2 段階の種類を選んでください"],
    ["S_UNREACHABLE", "サービスに届きませんでした"],
    ["S_NO_FORM", "ログインの画面が見つかりませんでした"],
    ["S_STOPPED", "PC が途中で止まりました"],
    ["S_NO_ANSWER", "10 分のあいだにコードが届かなかったので止めました"],
  ] as const) {
    await expect(pill(n), n).toHaveText("止まった");
    await expect(row(page, n).locator(".k-set-detail"), n).toContainText(`${d} ・ 11/18 10:20 に確かめた`);
  }
});
