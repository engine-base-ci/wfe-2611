// K-357「預けたログイン情報の画面を口につなぐ：上書き・消す・確かめの結果（確かめている・PC が無い・規約で禁止）・もう一度確かめる・コードを入れる」の画面の試験（実 Chrome・実装より先に積む）。
//   正のモック：/dev/mock/f3/cred-checking・cred-no-pc・cred-forbidden・cred-edit・cred-remove・cred-code と、行の操作が押せる形の cred-list
//     （本番と同じ部品 features/F3/credentials/views.tsx・代表 OK answer=0a262be577b2）。画面の入れ物と一覧・預けるは K-356。
//   ログイン・外枠・段の門・役は本物（signupViaApi・loginAs）。預けたログイン情報の口（listCredentials・updateCredential・deleteCredential・
//     checkCredentialLogin・answerCredentialLoginCheck）と getMySecurity・stepUp だけを網の手前で差し替える（口の葉 K-351・K-353・K-355 と同時に書いているため）。
//   読み直し（確かめている間）は時計を進めて数える（固定の待ちは使わない）。本人の Bridge（127.0.0.1:38617）にも届かせない。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { expect, test, type Page, type Request, type Route } from "@playwright/test";
import type { FidelityPair } from "../../../../scripts/ci/fidelity_compare.mjs";
import { admin, loginAs, setupStep, signupViaApi } from "../_lib/api";
import { MATCH_WIDTHS, matchMock, type MatchOptions } from "./stage2-match";

const PATH = "/settings/credentials";
const SEC = 'section[aria-labelledby="credentials-title"]';
const ME_SUB = '[aria-label="自分の設定の中"]';
const WIDTHS = [320, 375, 768, 1024, 1440] as const;
/** 日本の 11/18 12:00 */
const NOW = "2026-11-18T03:00:00Z";
/** 確かめている・コードを待っている間の読み直しの間（チケットの決め） */
const POLL_MS = 3_000;
const WS_NAME = "株式会社ENGINE BASE";
const ME_NAME = "高本 聖斗";

test.use({ timezoneId: "Asia/Tokyo" });

/** login_check.state（K-352・K-355 の値。null は確かめていない）。一覧の形は K-351 の toCredential（正は 11_tickets/K-351.md） */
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
  /** request_id は asking のときだけ（コードを返す口 answerCredentialLoginCheck に要る・K-351／K-355 に足してもらう欄） */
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
/** モックの ITEMS と同じ名前・説明・使える場所・札（K-356 の試験と同じ） */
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
const LIST = [C1, C2, C3, C4];
/** モックの one()：発注ナビの 1 行だけで確かめの状態を替えた物 */
const one = (state: CheckState): Item[] => [{ ...C2, login_check: lc(state, { at: NOW }) }];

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

type OnceKey = "read" | "update" | "remove" | "recheck" | "answer" | "stepUp";
interface Mock {
  items: Item[];
  reads: number;
  updates: { id: string; body: Record<string, unknown> }[];
  removes: string[];
  rechecks: string[];
  answers: { id: string; body: Record<string, unknown> }[];
  stepUps: Record<string, unknown>[];
  /** 上書きが取り直しを求める（stepUp が通るまで 403。消すは本人確認なし・K-353） */
  needStepUp: boolean;
  /** この口の答えを止める（二度押し） */
  hold: Partial<Record<"update" | "remove" | "recheck" | "answer", boolean>>;
  once: Partial<Record<OnceKey, Reply | "abort">>;
  /** 読み直しの n 回目から返す一覧（確かめが終わった など） */
  after: { at: number; items: Item[] } | null;
  creates: number;
}

async function mockApi(page: Page, items: Item[], o: Partial<Mock> = {}): Promise<Mock> {
  const m: Mock = {
    items: structuredClone(items),
    reads: 0,
    updates: [],
    removes: [],
    rechecks: [],
    answers: [],
    stepUps: [],
    needStepUp: false,
    hold: {},
    after: null,
    creates: 0,
    ...o,
    once: { ...(o.once ?? {}) },
  };
  const take = (k: OnceKey) => {
    const v = m.once[k];
    delete m.once[k];
    return v;
  };
  const setState = (id: string, state: CheckState) => {
    m.items = m.items.map((it) => (it.id === id ? { ...it, login_check: lc(state, { at: NOW }) } : it));
  };
  await page.route(/127\.0\.0\.1:38617/, (route) => route.fulfill({ status: 404, body: "" }));
  await page.route(/\/api\/v1\/(credentials|me\/security|auth\/step-up)(\/|\?|$)/, async (route: Route, req: Request) => {
    const p = new URL(req.url()).pathname;
    const method = req.method();
    const body = () => (req.postDataJSON() as Record<string, unknown> | null) ?? {};
    const id = p.split("/")[4] ?? "";
    let r: Reply | "abort" = err(404, "NOT_FOUND");
    if (method === "GET" && p === "/api/v1/credentials") {
      m.reads += 1;
      if (m.after && m.reads >= m.after.at) m.items = structuredClone(m.after.items);
      r = take("read") ?? ok(m.items);
    } else if (method === "POST" && p === "/api/v1/credentials") {
      m.creates += 1;
    } else if (method === "PATCH" && /^\/api\/v1\/credentials\/[^/]+$/.test(p)) {
      m.updates.push({ id, body: body() });
      if (m.hold.update) return never();
      const once = take("update");
      if (once) r = once;
      else if (m.needStepUp) r = err(403, "STEP_UP_REQUIRED");
      else {
        if (m.items.find((it) => it.id === id)?.kind === "login") setState(id, "pending");
        r = ok(m.items.find((it) => it.id === id));
      }
    } else if (method === "DELETE" && /^\/api\/v1\/credentials\/[^/]+$/.test(p)) {
      m.removes.push(id);
      if (m.hold.remove) return never();
      const once = take("remove");
      if (once) r = once;
      else {
        m.items = m.items.filter((it) => it.id !== id);
        r = ok({ id });
      }
    } else if (method === "POST" && /\/login-check$/.test(p)) {
      m.rechecks.push(id);
      if (m.hold.recheck) return never();
      const once = take("recheck");
      if (once) r = once;
      else {
        setState(id, "pending");
        r = ok({ state: "pending", job_id: `job-${id}` }, 201);
      }
    } else if (method === "POST" && /\/login-check\/answer$/.test(p)) {
      m.answers.push({ id, body: body() });
      if (m.hold.answer) return never();
      const once = take("answer");
      if (once) r = once;
      else {
        setState(id, "waiting");
        r = ok({ accepted: true }, 201);
      }
    } else if (method === "GET" && p === "/api/v1/me/security") {
      r = ok({ passkeys: [], has_password: true, two_factor: false, backup_codes_left: null, mfa_pending: false });
    } else if (method === "POST" && p === "/api/v1/auth/step-up") {
      m.stepUps.push(body());
      r = take("stepUp") ?? ok({ step_up_at: NOW }, 201);
      if (r !== "abort" && r.status === 201) m.needStepUp = false;
    }
    if (r === "abort") return route.abort("internetdisconnected");
    await route.fulfill({ status: r.status, contentType: "application/json", body: JSON.stringify(r.body) });
  });
  return m;
}

async function person() {
  const u = await signupViaApi(WS_NAME);
  await admin("update members set display_name = $2 where id = $1", [u.memberId, ME_NAME]);
  await setupStep(u.memberId, 6);
  return u;
}
/** 時計を据えて開く（読み直しの間を runFor で進める） */
async function openList(page: Page, width = 1440) {
  await page.clock.install({ time: new Date(NOW) });
  await page.setViewportSize({ width, height: width === 375 ? 812 : 900 });
  const answered = page.waitForResponse((r) => new URL(r.url()).pathname === "/api/v1/credentials");
  const res = await page.goto(PATH);
  expect(res?.status()).toBe(200);
  await answered;
  await expect(page.locator(`${SEC} h1`)).toHaveText("預けたログイン情報");
}
async function ready(page: Page, items: Item[], o: Partial<Mock> = {}, width = 1440): Promise<Mock> {
  const u = await person();
  await loginAs(page, u.token);
  const m = await mockApi(page, items, o);
  await openList(page, width);
  return m;
}
const row = (page: Page, name: string) => page.locator(`${SEC} .k-set-row`, { hasText: name });
const rowBtn = (page: Page, name: string, label: string) =>
  row(page, name).getByRole("button", { name: label, exact: true });
const editDialog = (page: Page, name: string) => page.getByRole("dialog", { name: `${name} を上書きする` });
const removeDialog = (page: Page, name: string) => page.getByRole("alertdialog", { name: `${name} を消しますか？` });
const codeDialog = (page: Page, name: string) => page.getByRole("dialog", { name: `${name} のコードを入れる` });
const checkDialog = (page: Page) => page.getByRole("dialog", { name: "本人か確かめます" });
/** 読み直しを 1 回分進め、その答えを待つ */
async function tick(page: Page, m: Mock) {
  const before = m.reads;
  await page.clock.runFor(POLL_MS);
  await expect.poll(() => m.reads).toBeGreaterThan(before);
}

// ---------------------------------------------------------------- モックと本番の突き合わせ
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
  pair("cred-card-head", `${SEC} .k-set-card-head`, ["x", "y", ...TXT]),
  pair("cred-row", `${SEC} .k-set-row`, [...BOX, "padding-top", "padding-left"]),
  pair("cred-name", `${SEC} .k-set-name`, ["x", "y", ...TXT]),
  // 行の中身の字は比べない（モックの見本の字は表に元の値が無い・K-356 の決め）。札・ボタンの字は比べる
  pair("cred-detail", `${SEC} .k-set-detail`, ["x", "y", "font-size", "color"]),
  pair("cred-pill", `${SEC} .k-set-pill`, [...BOX, "font-size", "color", "texts"]),
  pair("cred-btn", `${SEC} .k-set-btn`, [...BOX, "font-size", "color", "opacity", "texts"]),
  pair("me-sub", ME_SUB, ["width", "x", "y"]),
];
const DLG = ".k-dialog";
const DIALOG_PAIRS: FidelityPair[] = [
  pair("dlg", DLG, [...BOX, "padding-top"]),
  pair("dlg-title", `${DLG} .k-dialog-title`, ["x", "y", ...TXT]),
  pair("dlg-sub", `${DLG} .k-dialog-sub`, ["x", "y", "font-size", "color", "texts"]),
  pair("dlg-desc", `${DLG} .k-dialog-desc`, ["x", "y", "font-size", "color", "texts"]),
  pair("dlg-caution", `${DLG} .k-dialog-caution`, [...BOX, "color", "texts"]),
  pair("dlg-label", `${DLG} label`, ["x", "y", ...TXT]),
  pair("dlg-input", `${DLG} input`, [...BOX, "font-size"]),
  pair("dlg-note-box", `${DLG} .k-auth-note-box`, [...BOX, "font-size", "texts"]),
  pair("dlg-btn", `${DLG} .k-dialog-actions button`, [...BOX, "font-size", "color", "texts"]),
];
type PairsOptions = MatchOptions & { pairs: FidelityPair[]; base: string };

const BODY_PROD: Record<string, Item[]> = {
  "cred-list": LIST,
  "cred-checking": one("running"),
  "cred-no-pc": one("no_bridge"),
  "cred-forbidden": one("forbidden"),
};
for (const [id, items] of Object.entries(BODY_PROD)) {
  for (const w of MATCH_WIDTHS) {
    test(`K357-UI-001 ${id} 幅 ${w}：本文（行の名前・中身の位置と字の大きさ・札・行の操作のボタン（薄さも））の値がモックと同じ`, async ({
      browser,
    }) => {
      const u = await person();
      const opts: PairsOptions = { pairs: BODY_PAIRS, base: "/dev/mock/f3" };
      const { rows, bad } = await matchMock(
        browser,
        id,
        w,
        async (page) => {
          await loginAs(page, u.token);
          await mockApi(page, items);
          await openList(page, w);
        },
        opts,
      );
      expect(new Set(rows.map((r) => r.part)), "本文の役で比べた").toContain("cred-btn");
      expect(bad, bad.join("\n")).toEqual([]);
    });
  }
}

const DIALOG_PROD: Record<string, (p: Page) => Promise<void>> = {
  "cred-edit": (p) => rowBtn(p, "FREEE_API_KEY", "上書き").click(),
  "cred-remove": (p) => rowBtn(p, "SEIKO_PORTAL", "消す").click(),
  "cred-code": (p) => rowBtn(p, "HACCHU_NAVI_LOGIN", "コードを入れる").click(),
};
for (const [id, act] of Object.entries(DIALOG_PROD)) {
  for (const w of MATCH_WIDTHS) {
    test(`K357-UI-002 ${id} 幅 ${w}：小窓（箱・題・補足・説明・注意・項目名・欄・注の箱・ボタン）の値がモックと同じ`, async ({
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
          await mockApi(page, LIST);
          await openList(page, w);
          await act(page);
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

// ---------------------------------------------------------------- 確かめの結果と読み直し

