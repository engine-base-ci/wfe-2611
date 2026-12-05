// K-60「チケットを作る」の画面の試験（実 Chrome）：/tickets の作る面と、読むだけの詳細 /tickets/[id]。
//   操作要素 1 つ＝仕様の 1 行（07_qa/test-specs/k/create-ticket.md）＝試験 1 本。口（API）は網の手前（page.route）で差し替える。
//   口の振る舞いそのものは apps/api/test/features/F4/create-ticket.test.ts が本物の DB で持つ。テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import type { BrowserContext, Page, Request, Route } from "@playwright/test";
import { controlsOf, expect, missingRows, row, rowsOf } from "../../_lib/row";
import { WIDTHS } from "../../_lib/api";
// 期限の入れ方（日付の欄でも小窓のボタンでも通る）は K-431 が create-mock.ts に 1 か所だけ持つ
import { TEMPLATE_ISSUE, TEMPLATE_TASK, bodyBox, fillDue, pickDate, writeBody } from "../../k/create-mock";
import { shellData } from "../../k/shell-answer";
import { prioritiesTaka } from "../../k/priorities-mock";
import { expectDisabled } from "../../_lib/hydrated";
import { expectArrived } from "../../_lib/arrive";

const SPEC = join(dirname(fileURLToPath(import.meta.url)), "../../../../../07_qa/test-specs/k/create-ticket.md");
const ROWS = rowsOf(SPEC);
const R = Object.fromEntries(ROWS.map((r) => [r.id, r]));
const API_RE = /\/api\/(v1|auth-ext|auth)\//;
const WS_A = "aaaaaaaa-0000-4000-8000-000000000001";
const WS_B = "bbbbbbbb-0000-4000-8000-000000000002";
const ID = "0193c5a0-0000-7000-8000-00000000c060";
const ME = "11111111-0000-4000-8000-000000000001";
const MATE = "11111111-0000-4000-8000-000000000002";
const BOSS = "11111111-0000-4000-8000-000000000003";
const STOPPED = "11111111-0000-4000-8000-000000000004";
const SCOPE = "22222222-0000-4000-8000-000000000001";
const VIEW_ONLY_SCOPE = "22222222-0000-4000-8000-000000000002";
const DEV_SCOPE = "22222222-0000-4000-8000-000000000003";
const TASK = "44444444-0000-4000-8000-000000000001";
const ISSUE = "44444444-0000-4000-8000-000000000002";
// 種別の答え（K-560：body_template を足した。sections は K-575 まで残るので空の並び）。ひな形は create-mock.ts の物と同じ（薄い字の節）
const KINDS = [
  { id: TASK, name: "タスク", sections: [], body_template: TEMPLATE_TASK },
  { id: ISSUE, name: "課題", sections: [], body_template: TEMPLATE_ISSUE },
];
const MEMBERS = [
  { id: ME, display_name: "高本", kind_id: "human", deleted_at: null, suspended_at: null },
  { id: MATE, display_name: "山田", kind_id: "human", deleted_at: null, suspended_at: null },
  { id: BOSS, display_name: "佐藤", kind_id: "human", deleted_at: null, suspended_at: null },
  {
    id: STOPPED,
    display_name: "止められた人",
    kind_id: "human",
    deleted_at: null,
    suspended_at: "2026-11-01T00:00:00Z",
  },
];
/** 段落 1 つの文書の木（K-561 の形） */
const P = (text: string) => ({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text }] }] });
const jst = (days = 0) => new Date(Date.now() + 9 * 3600_000 + days * 86400_000).toISOString().slice(0, 10);

type Reply = { status: number; body: unknown };
/** 手で開ける待ち（時間で待たない）。open() するまで、作る口の答えを返さない */
interface Gate {
  wait: Promise<void>;
  open: () => void;
}
const gate = (): Gate => {
  let open = () => undefined as void;
  const wait = new Promise<void>((r) => (open = r));
  return { wait, open };
};
interface Mock {
  creates: Record<string, unknown>[];
  /** 下書きの置き場。鍵は「ワークスペース」（高本）か「ワークスペース~人の id」（同じワークスペースの別の人） */
  drafts: Map<string, Map<string, { body: unknown; saved_at: string }>>;
  draftSaves: Record<string, unknown>[];
  /** 作る口の答えを止めておく（2 回押し・作った後に届く保存を確かめる）。null なら止めない */
  hold: Gate | null;
  /** 次に届いた下書きの保存を 1 本だけ止めておく（作る前に出した保存が、作った後にサーバーで処理される）。止めたら null に戻る */
  holdSave: Gate | null;
  /** 止めて届いた保存の数・処理を終えた数 */
  heldSaves: { arrived: number; done: number };
  /** 作るときに使った下書きの id（本物と同じく、作った後にその id へ保存が来ても残さない） */
  usedDrafts: Set<string>;
  on: {
    create: () => Reply;
    kinds: () => Reply;
    scopes: () => Reply;
    list: () => Reply;
    detail: () => Reply;
    /** 下書きを残す口の答えを差し替える（null ならふつうに残す） */
    saveDraft: () => Reply | null;
  };
}
/** 鍵（Bearer tok-<ワークスペース>[~<人の id>]）から、どのワークスペースの誰か。人の id が無ければ高本（ME） */
const whoOf = (authorization: string | undefined, ws: string) => {
  const t = (authorization ?? "").replace("Bearer tok-", "");
  const [w, member] = t ? t.split("~") : [ws, undefined];
  return { ws: w || ws, member: member || ME, key: member && member !== ME ? `${w}~${member}` : w || ws };
};
const tokenOf = (ws: string, member = ME) => (member === ME ? `tok-${ws}` : `tok-${ws}~${member}`);
async function mockApi(page: Page | BrowserContext, o: { ws?: string; token?: boolean; m?: Mock } = {}): Promise<Mock> {
  const ws = o.ws ?? WS_A;
  const m: Mock = o.m ?? {
    creates: [],
    drafts: new Map(),
    draftSaves: [],
    hold: null,
    holdSave: null,
    heldSaves: { arrived: 0, done: 0 },
    usedDrafts: new Set(),
    on: {
      create: () => ({ status: 201, body: { data: { id: ID, number: "EG-133", title: "請求書を送る" } } }),
      kinds: () => ({ status: 200, body: { data: KINDS, meta: { limit: 2 } } }),
      scopes: () => ({
        status: 200,
        body: {
          data: [
            { id: SCOPE, name: "営業", tenant_id: ws },
            { id: VIEW_ONLY_SCOPE, name: "経理（見るだけ）", tenant_id: ws },
          ],
          meta: { limit: 200, writable: [SCOPE] },
        },
      }),
      // 一覧の口（listTickets）は K-92 が作る（D-128.152）。K-60 の時点では作っていない＝ 501。作る面の親の候補と一覧の並びは K-92 の試験が見る
      list: () => ({ status: 501, body: { error: "not_implemented", code: "NOT_IMPLEMENTED" } }),
      detail: () => ({
        status: 200,
        body: {
          data: {
            ticket: {
              id: ID,
              number: "EG-133",
              title: "請求書を送る",
              due_on: jst(3),
              start_on: null,
              priority: "mid",
            },
            sections: [],
            body: { doc: P("月末の請求を出す"), text: "月末の請求を出す", version: 1 },
            fields: [],
            spec_count: 0,
            spec_unchecked: 0,
            no_spec_reason: null,
            parent: null,
            child_count: 0,
            link_count: 0,
            results: {},
            kind: { name: "タスク" },
            stage: { name: "未着手" },
            assignee: { display_name: "山田" },
          },
        },
      }),
      saveDraft: () => null,
    },
  };
  if (o.token !== false) await page.addInitScript((t) => window.localStorage.setItem("kaname.token", t), `tok-${ws}`);
  await page.route(API_RE, async (route: Route, req: Request) => {
    const u = new URL(req.url());
    const p = u.pathname;
    const auth = req.headers()["authorization"];
    const who = whoOf(auth, ws);
    let reply: Reply = { status: 404, body: { error: "not_found", code: "NOT_FOUND" } };
    // 本物と同じく、鍵の人のセッションと役を返す（鍵が無ければ入っていない）
    if (p === "/api/auth/get-session")
      reply = auth
        ? {
            status: 200,
            body: {
              session: { id: `s-${who.member}`, userId: who.member, token: "t", expiresAt: "2099-01-01T00:00:00Z" },
              user: { id: who.member, email: `${who.member}@example.com`, name: "人", emailVerified: true },
            },
          }
        : { status: 200, body: null };
    else if (p === "/api/auth-ext/me")
      reply = auth
        ? {
            status: 200,
            body: {
              data: {
                member_id: who.member,
                tenant_id: who.ws,
                display_name: MEMBERS.find((x) => x.id === who.member)?.display_name ?? "人",
                role_id: "staff",
              },
            },
          }
        : { status: 401, body: { error: "unauthenticated", code: "UNAUTHENTICATED" } };
    else if (p === "/api/v1/shell") {
      // 外枠は getShell 1 本（K-466）。グループの口の答えを写す（認証が無ければ 401・失敗は同じ答え）
      const sc = m.on.scopes();
      if (!auth) reply = { status: 401, body: { error: "unauthenticated", code: "UNAUTHENTICATED" } };
      else if (sc.status !== 200) reply = sc;
      else {
        const b = sc.body as {
          data: { id: string; name: string; ticket_prefix?: string | null }[];
          meta?: { writable?: string[] };
        };
        const can = new Set(b.meta?.writable ?? []);
        const data = shellData({
          roleId: "staff",
          name: MEMBERS.find((x) => x.id === who.member)?.display_name ?? "人",
          groups: b.data.map((g) => ({
            id: g.id,
            name: g.name,
            ticket_prefix: g.ticket_prefix ?? null,
            writable: can.has(g.id),
            open_count: 0,
          })),
        });
        reply = { status: 200, body: { data, meta: {} } };
      }
    } else if (p === "/api/v1/scopes") reply = m.on.scopes();
    else if (p === "/api/v1/ticket_kinds") reply = m.on.kinds();
    else if (p === "/api/v1/members") reply = { status: 200, body: { data: MEMBERS, meta: { limit: 200 } } };
    // 会社の項目のマスタ（K-563・K-569 が種別ごとに読む）。この試験は会社の項目を持たない（0 件）
    else if (p === "/api/v1/ticket-fields") reply = { status: 200, body: { data: [], meta: { limit: 200 } } };
    else if (p === "/api/v1/tickets" && req.method() === "GET") reply = m.on.list();
    else if (p === "/api/v1/tickets" && req.method() === "POST") {
      const b = req.postDataJSON() as Record<string, unknown>;
      m.creates.push(b);
      reply = m.on.create();
      // 本物と同じく、作れたら同じ処理で、このタブの下書きと、続きとして出した元の下書き（source_draft_id）を消す
      if (reply.status === 201) {
        const mine = m.drafts.get(who.key);
        for (const k of ["draft_id", "source_draft_id"])
          if (typeof b[k] === "string") {
            mine?.delete(b[k] as string);
            m.usedDrafts.add(`${who.key}|${b[k] as string}`);
          }
      }
      if (m.hold) await m.hold.wait; // 答えを返すのは試験が開けてから
    } else if (p === `/api/v1/tickets/${ID}`) reply = m.on.detail();
    else if (p === "/api/v1/me/ticket-drafts") {
      const mine = m.drafts.get(who.key) ?? new Map();
      m.drafts.set(who.key, mine);
      const failed = req.method() === "POST" ? m.on.saveDraft() : null;
      if (failed) reply = failed;
      else if (req.method() === "POST") {
        const b = req.postDataJSON() as { draft_id: string; body?: unknown; discard?: boolean };
        const held = m.holdSave;
        if (held) {
          m.holdSave = null;
          m.heldSaves.arrived += 1;
          await held.wait; // サーバーで処理されるのは試験が開けてから（その間に作る）
        }
        m.draftSaves.push({ ...b, by: who.key });
        if (held) m.heldSaves.done += 1;
        if (!b.discard && m.usedDrafts.has(`${who.key}|${b.draft_id}`))
          // 本物と同じく、作るときに使った id の保存は残さず、黙って捨てる（201・body と saved_at が null・K-60.md の H2b）
          reply = { status: 201, body: { data: { draft_id: b.draft_id, body: null, saved_at: null } } };
        else {
          if (b.discard) mine.delete(b.draft_id);
          else mine.set(b.draft_id, { body: b.body ?? {}, saved_at: new Date().toISOString() });
          reply = {
            status: 201,
            body: { data: { draft_id: b.draft_id, body: b.body ?? {}, saved_at: new Date().toISOString() } },
          };
        }
      } else
        reply = {
          status: 200,
          body: {
            data: [...mine.entries()].reverse().map(([draft_id, v]) => ({ draft_id, ...v })),
            meta: { limit: mine.size },
          },
        };
    }
    // 止めていた保存は、答える前に画面が移って要求が取り消されていることがある（サーバーでは処理済み・答える先が無い）
    await route
      .fulfill({ status: reply.status, contentType: "application/json", body: JSON.stringify(reply.body) })
      .catch((e: unknown) => {
        if (!/abort|cancel|closed|handled/i.test(String(e))) throw e;
      });
  });
  // v1.0.4 K-1427：優先度の選ぶ欄は会社の優先度のマスタ（listTicketPriorities）を読む。既定の 高・中・低 で答える（後に足した差し替えが先に効く）
  await page.route(/\/api\/v1\/ticket_priorities(\?|$)/, (route: Route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ data: prioritiesTaka(), meta: { limit: 50 } }),
    }),
  );
  return m;
}
const open = async (page: Page, q = "?new=1", width = 1440) => {
  await page.setViewportSize({ width, height: 1000 });
  const res = await page.goto(`/tickets${q}`);
  expect(res?.status()).toBe(200);
};
const form = (page: Page) => page.getByRole("region", { name: "チケットを作る" });
const pick = async (page: Page, label: string, option: string) => {
  await page.getByRole("combobox", { name: label }).click();
  await page.getByRole("option", { name: option, exact: true }).click();
};
const reasonOf = async (page: Page, label: string) => {
  // v1.0.4 K-1443：開始日・期限は共通の日付の欄 DateField（引き金は button）。理由は欄の下の .k-err の字
  const date = form(page)
    .locator(".k-datefield")
    .filter({ has: page.locator(".k-label", { hasText: label }) });
  if ((await date.count()) > 0) return (await date.locator(".k-err").allInnerTexts()).join(" ");
  const el = page
    .getByRole("textbox", { name: label, exact: true })
    .or(page.getByLabel(label, { exact: true }))
    .first();
  const ids = (await el.getAttribute("aria-describedby")) ?? "";
  const texts = await Promise.all(
    ids
      .split(/\s+/)
      .filter(Boolean)
      .map((id) => page.locator(`[id="${id}"]`).innerText()),
  );
  return texts.join(" ");
};
const fillAll = async (page: Page, o: { title?: string; due?: string } = {}) => {
  await expect(form(page)).toBeVisible();
  await page.getByRole("textbox", { name: "題名", exact: true }).fill(o.title ?? "請求書を送る");
  await pick(page, "担当者", "山田");
  await fillDue(page, o.due ?? jst(3));
  await writeBody(page, "月末の請求を出す");
};
const create = (page: Page) => page.getByRole("button", { name: "作る", exact: true });
/** 続きの下書きを読み終えた（読み終えると種別に既定のタスクが入る）。空であることを確かめる前に待つ */
const loaded = (page: Page) => expect(page.getByRole("combobox", { name: "種別" })).toContainText(/タスク|課題/);
const titleBox = (page: Page) => page.getByRole("textbox", { name: "題名", exact: true });
/** 「下書きのまま閉じる」（K-1470：下書きはこれを押したときだけ残す） */
const closeKeep = (page: Page) => page.getByRole("button", { name: "下書きのまま閉じる", exact: true });
/** 下書きから開く（K-1470：続きは /tickets?new=1&draft=<id> で開いたときだけ） */
const openDraft = (page: Page, id: string) => open(page, `?new=1&draft=${id}`);
/** 書きかけのまま再読み込み・移るときのブラウザの決まった小窓（beforeunload・K-1471）は「離れる」で受ける */
const acceptLeave = (page: Page) =>
  page.on("dialog", (d) => {
    if (d.type() === "beforeunload") void d.accept();
  });
/** 下書きを残す口（POST /me/ticket-drafts）を数える */
const draftPostsOf = (page: Page) => {
  const posts: string[] = [];
  page.on("request", (r) => {
    if (r.method() === "POST" && /\/api\/v1\/me\/ticket-drafts$/.test(r.url())) posts.push(r.postData() ?? "");
  });
  return posts;
};
/** この PC に置いた下書きの写しと、タブの下書きの id（kaname.ticket-draft で始まる鍵） */
const draftCopies = (page: Page) =>
  page.evaluate(() => {
    const out: { store: "local" | "session"; key: string; value: string }[] = [];
    for (const [store, s] of [
      ["local", window.localStorage],
      ["session", window.sessionStorage],
    ] as const)
      for (let i = 0; i < s.length; i++) {
        const key = s.key(i) ?? "";
        if (key.startsWith("kaname.ticket-draft")) out.push({ store, key, value: s.getItem(key) ?? "" });
      }
    return out;
  });

row(R["K60-UI-000"], async (page) => {
  await mockApi(page);
  await open(page);
  await expect(form(page)).toBeVisible();
  // 知らせる人（人の数だけ並ぶ）は K60-UI-015 の行が受け持つ。本文は 1 枚の欄（K-442・本文の道具は K-567 の試験が受け持つ）
  const generated = new Set([...MEMBERS.map((x) => x.display_name)]);
  // 外枠（左のメニュー・下のタブ）の要素は外枠の試験が受け持つ（D-143.1）。ここは本文だけを見る。外枠が出ることは K60-UI-031
  // K-442 の新しい作る面で、ほかの葉が受け持つ区画の要素はその葉の試験が見る（Tests-Changed: K-442）：
  //   作り方の 3 つ（.k-create-how・K-442／K-767／複製）・親の入口（.k-f4d-parent・K-443）・本文の箱の中（section.k-f4d-box：
  //   本文の道具は K-567・ひな形を消すは K-442・つながりは K-580・項目の表は K-569・確認項目は K-450）
  const owned = new Set<string>();
  //   K-1460 で項目の表は本文の箱の外（題名の下の属性の並び section.k-props）に、確認項目は本文の列（section.k-detail-specs）に移った（受け持ちは K-569・K-450・K-1460）
  //   ひな形の注（.k-f4d-tplnote・ひな形を消す・K-442）とつながり（.k-f4d-links・K-580）も本文の箱の外へ出た
  //   頭の［下書き N］（data-part="drafts-open"）は K-1472 が受け持つ（K1472-UI-001〜003）。件数が出てから集める（読み込み中は「下書き」）
  await expect(page.locator("[data-part='drafts-open']")).toHaveText(/^下書き \d+$/);
  for (const sel of [
    "[data-part='drafts-open']",
    ".k-create-how",
    ".k-f4d-parent",
    "section.k-f4d-box",
    "section.k-props",
    "section.k-detail-specs",
    ".k-f4d-tplnote",
    ".k-f4d-links",
  ])
    for (const c of await controlsOf(page, sel)) owned.add(`（${c.role}）「${c.name}」`);
  const missing = (await missingRows(page, ROWS, "[data-ticket-shell]")).filter(
    (x) => !generated.has(/「(.+)」/.exec(x)?.[1] ?? "") && !owned.has(x),
  );
  expect(missing).toEqual([]);
});

row(R["K60-UI-001"], async (page) => {
  await mockApi(page);
  await open(page, "");
  // 作る入口は左のメニューの「チケットを作る」（見出しの帯には主ボタンを置かない・K-138）
  await page
    .getByRole("navigation", { name: "メニュー", exact: true })
    .getByRole("button", { name: "チケットを作る" })
    .click();
  await expect(form(page)).toBeVisible();
  await expectArrived(page, /\/tickets\?new=1$/);
  await page.reload();
  await expect(form(page)).toBeVisible();
});

row(R["K60-UI-002"], async (page) => {
  const m = await mockApi(page);
  await open(page);
  await fillAll(page);
  await create(page).click();
  await expectArrived(page, new RegExp(`/tickets/${ID}$`));
  await expect.poll(() => m.creates).toHaveLength(1);
  await expect
    .poll(() => m.creates[0])
    .toMatchObject({
      scope_id: SCOPE,
      kind_id: TASK,
      title: "請求書を送る",
      assignee_member_id: MATE,
      due_on: jst(3),
      priority: "mid",
      notify_member_ids: [],
    });
  // 本文は 1 枚の文書の木（body.doc）で送る：打った字が入り、薄いひな形の節は入らず、素の文字 text も区画の入力 sections も送らない
  const sentBody = () => m.creates[0]?.["body"] as { doc: unknown; text?: unknown } | undefined;
  await expect.poll(() => JSON.stringify(sentBody()?.doc)).toContain("月末の請求を出す");
  expect(JSON.stringify(sentBody()?.doc)).not.toContain('"ghost":true');
  expect(sentBody()).not.toHaveProperty("text");
  expect(m.creates[0]).not.toHaveProperty("sections");
  await expect.poll(() => String(m.creates[0]?.["draft_id"])).toMatch(/^[0-9a-f-]{36}$/);
  await expect(page.getByRole("heading", { level: 1, name: "請求書を送る" })).toBeVisible();
  // 番号は外枠の帯のいまの場所にも出る（K-138）。ここは本文の詳細を見る
  const main = page.locator("#k-main");
  await expect(main.getByText("EG-133")).toBeVisible();
  await expect(main.getByText("未着手")).toBeVisible();
  await expect(main.getByText("月末の請求を出す")).toBeVisible();
});

row(R["K60-UI-003"], async (page) => {
  const m = await mockApi(page);
  m.on.list = () => ({ status: 200, body: { data: [], meta: { limit: 50 } } });
  await open(page, "");
  await page.locator('[data-state="empty"]').getByRole("button", { name: "＋ チケットを作る" }).click();
  await expect(form(page)).toBeVisible();
});

row(R["K60-UI-004"], async (page) => {
  await mockApi(page);
  await open(page);
  await page.getByRole("button", { name: "閉じる" }).click();
  await expect(form(page)).toHaveCount(0);
  await expectArrived(page, /\/tickets$/);
});

row(R["K60-UI-005"], async (page) => {
  const m = await mockApi(page);
  await open(page);
  await fillAll(page, { title: "" });
  await create(page).click();
  await expect.poll(() => reasonOf(page, "題名")).toContain("題名を入れてください");
  await page.getByRole("textbox", { name: "題名", exact: true }).fill("あ".repeat(201));
  await create(page).click();
  await expect.poll(() => reasonOf(page, "題名")).toContain("200 文字まで");
  expect(m.creates).toHaveLength(0);
});

row(R["K60-UI-006"], async (page) => {
  await mockApi(page);
  await open(page);
  await expect(page.getByRole("combobox", { name: "種別" })).toContainText("タスク");
  // 種別を選ぶと、その種別のひな形（薄い字の見出しと説明）が本文に入る。まだ書いていなければ入れ替わる（K-442）
  await expect(bodyBox(page)).toContainText("目的");
  await pick(page, "種別", "課題");
  await expect(bodyBox(page)).toContainText("起きていること");
  await expect(bodyBox(page)).toContainText("影響");
  await expect(bodyBox(page)).not.toContainText("目的");
});

row(R["K60-UI-007"], async (page) => {
  const m = await mockApi(page);
  // K-442：書けるグループが 1 つなら欄を出さない（そのグループで作る・K442-UI-021）。書ける 2 つと見るだけ 1 つの形で、見るだけは選べないことを見る（Tests-Changed: K-442）
  m.on.scopes = () => ({
    status: 200,
    body: {
      data: [
        { id: SCOPE, name: "営業", tenant_id: WS_A },
        { id: DEV_SCOPE, name: "受託開発", tenant_id: WS_A },
        { id: VIEW_ONLY_SCOPE, name: "経理（見るだけ）", tenant_id: WS_A },
      ],
      meta: { limit: 200, writable: [SCOPE, DEV_SCOPE] },
    },
  });
  await open(page);
  await page.getByRole("combobox", { name: "グループ" }).click();
  await expect(page.getByRole("option", { name: "営業" })).toBeVisible();
  await expect(page.getByRole("option", { name: "経理（見るだけ）" })).toHaveCount(0);
});

row(R["K60-UI-008"], async (page) => {
  await mockApi(page);
  await open(page);
  await page.getByRole("combobox", { name: "担当者" }).click();
  await expect(page.getByRole("option", { name: "山田" })).toBeVisible();
  await expect(page.getByRole("option", { name: "止められた人" })).toHaveCount(0);
});

row(R["K60-UI-009"], async (page) => {
  const m = await mockApi(page);
  await open(page);
  await fillAll(page, { due: "" });
  await create(page).click();
  await expect.poll(() => reasonOf(page, "期限")).toContain("期限を入れてください");
  // v1.0.4 K-1443：期限の日付の欄は今日より前の日を押せない形（aria-disabled）。押しても値は入らず、作る口へは行かない
  //   （昨日が前の月なら今月の格子に昨日は無いので押さない）
  await form(page)
    .locator(".k-datefield")
    .filter({ has: page.locator("#due_on-label") })
    .locator(".k-datefield-trigger")
    .click();
  const pop = page.locator(".k-datefield-pop");
  await expect(pop).toBeVisible();
  const [yy, mo, dd] = jst(-1).split("-").map(Number) as [number, number, number];
  const week = "日月火水木金土"[new Date(Date.UTC(yy, mo - 1, dd)).getUTCDay()];
  const past = pop.getByRole("button", { name: `${mo}月${dd}日（${week}）`, exact: true });
  if (await past.count()) {
    await expect(past).toHaveAttribute("aria-disabled", "true");
    await past.click({ force: true });
    await expect(pop).toBeVisible();
  }
  await page.keyboard.press("Escape");
  await expect(pop).toBeHidden();
  await create(page).click();
  await expect.poll(() => reasonOf(page, "期限")).toContain("期限を入れてください");
  expect(m.creates).toHaveLength(0);
});

row(R["K60-UI-010"], async (page) => {
  const m = await mockApi(page);
  await open(page);
  await fillAll(page);
  // v1.0.4 K-1443：開始日は共通の日付の欄 DateField
  await pickDate(page, "start_on", jst(10));
  await create(page).click();
  await expect.poll(() => reasonOf(page, "開始日")).toContain("開始は期限より前の日にしてください");
  expect(m.creates).toHaveLength(0);
  await pickDate(page, "start_on", jst(-30));
  await create(page).click();
  await expect.poll(() => m.creates.length).toBe(1);
  await expect.poll(() => m.creates[0]).toMatchObject({ start_on: jst(-30) });
});

row(R["K60-UI-011"], async (page) => {
  const m = await mockApi(page);
  await open(page);
  await fillAll(page);
  await expect(page.getByRole("combobox", { name: "優先度" })).toContainText("中");
  await pick(page, "優先度", "高");
  await create(page).click();
  await expect.poll(() => reasonOf(page, "高にする理由")).toContain("優先度を高にする理由を書いてください");
  expect(m.creates).toHaveLength(0);
});

row(R["K60-UI-012"], async (page) => {
  const m = await mockApi(page);
  await open(page);
  await fillAll(page);
  await pick(page, "優先度", "高");
  await page.getByRole("textbox", { name: "高にする理由", exact: true }).fill("先方の締めが早い");
  await create(page).click();
  await expect.poll(() => m.creates.length).toBe(1);
  await expect.poll(() => m.creates[0]).toMatchObject({ priority: "high", priority_reason: "先方の締めが早い" });
});

row(R["K60-UI-014"], async (page) => {
  // 必須の区画は無くなった（D-150.49）：本文は空でも作れる。止めるのは 題名・種別・担当者・期限だけ（K-442）
  const m = await mockApi(page);
  await open(page);
  await expect(form(page)).toBeVisible();
  await page.getByRole("textbox", { name: "題名", exact: true }).fill("本文なしで作る");
  await pick(page, "担当者", "山田");
  await fillDue(page, jst(3));
  await create(page).click();
  await expect.poll(() => m.creates.length).toBe(1);
  expect(m.creates[0]).not.toHaveProperty("sections");
  expect(JSON.stringify(m.creates[0]!["body"] ?? { doc: { content: [] } })).not.toContain("ghost");
});

row(R["K60-UI-015"], async (page) => {
  const m = await mockApi(page);
  await open(page);
  await fillAll(page);
  await page.getByRole("checkbox", { name: "佐藤" }).check();
  await page.getByRole("checkbox", { name: "高本" }).check();
  await create(page).click();
  await expect.poll(() => m.creates.length).toBe(1);
  await expect
    .poll(() => [...((m.creates[0]?.["notify_member_ids"] as string[] | undefined) ?? [])].sort())
    .toEqual([ME, BOSS].sort());
});

row(R["K60-UI-016"], async (page) => {
  await mockApi(page, { token: false });
  await page.goto("/tickets?new=1");
  await expect(page).toHaveURL(/\/login\?next=%2Ftickets%3Fnew%3D1$/);
});

row(R["K60-UI-017"], async (page) => {
  const m = await mockApi(page);
  m.on.create = () => ({ status: 401, body: { error: "unauthenticated", code: "UNAUTHENTICATED" } });
  await open(page);
  await fillAll(page, { title: "切れる前に書いた題名" });
  await create(page).click();
  await expectArrived(page, /\/login\?next=%2Ftickets%3Fnew%3D1$/);
  // この PC に作る面の写しは無い（K-1470：写しはもう書かない）。作る前に下書きも残さない
  await expect.poll(async () => (await draftCopies(page)).filter((c) => !c.key.includes(".body."))).toEqual([]);
  expect(m.draftSaves).toEqual([]);
  // 入り直した（鍵が戻った）後、作る面を開くと空（続きは出ない・聞くこと Q2 の答えで替わりうる）
  await page.evaluate((t) => window.localStorage.setItem("kaname.token", t), `tok-${WS_A}`);
  await page.goto("/tickets?new=1");
  await loaded(page);
  await expect(titleBox(page)).toHaveValue("");
});

row(R["K60-UI-018"], async (page) => {
  const m = await mockApi(page);
  m.on.scopes = () => ({
    status: 200,
    body: { data: [{ id: SCOPE, name: "営業", tenant_id: WS_A }], meta: { limit: 200, writable: [] } },
  });
  m.on.list = () => ({ status: 200, body: { data: [], meta: { limit: 50 } } });
  await open(page, "");
  await expect(page.getByRole("heading", { level: 1, name: "チケット" })).toBeVisible();
  await expect(page.getByText("まだチケットはありません")).toBeVisible();
  await expect(page.getByRole("button", { name: /チケットを作る/ })).toHaveCount(0); // 本文の空の箱にも左のメニューにも出ない
});

row(R["K60-UI-019"], async (page) => {
  acceptLeave(page);
  // 鍵は最初の 1 回だけ会社 A のものを置く（切り替えた後の鍵を、開き直すたびに上書きしない）
  await page.addInitScript((t) => {
    if (!window.localStorage.getItem("kaname.token")) window.localStorage.setItem("kaname.token", t);
  }, `tok-${WS_A}`);
  const m = await mockApi(page.context(), { ws: WS_A, token: false });
  await open(page);
  await titleBox(page).fill("会社 A の書きかけ");
  expect(m.draftSaves, "書いている間は残さない（K-1470）").toEqual([]);
  // 会社 B に切り替える（鍵が会社 B のもの）
  await page.evaluate((t) => window.localStorage.setItem("kaname.token", t), `tok-${WS_B}`);
  await page.unrouteAll({ behavior: "ignoreErrors" });
  await page.context().unrouteAll({ behavior: "ignoreErrors" });
  await mockApi(page, { ws: WS_B, token: false, m });
  m.on.scopes = () => ({
    status: 200,
    body: { data: [{ id: SCOPE, name: "営業", tenant_id: WS_B }], meta: { limit: 200, writable: [SCOPE] } },
  });
  await page.goto("/tickets?new=1");
  await expect(form(page)).toBeVisible();
  await expect(titleBox(page)).toHaveValue("");
});

row(R["K60-UI-020"], async (page) => {
  const context = page.context();
  const m = await mockApi(context);
  // 前のタブで書いて「下書きのまま閉じる」で残す（タブは閉じずに置いておく。行の道具が最後にこのタブを撮る）
  await open(page);
  await loaded(page);
  await titleBox(page).fill("前のタブの書きかけ");
  await closeKeep(page).click();
  await expectArrived(page, /\/tickets$/);
  const id = [...(m.drafts.get(WS_A)?.keys() ?? [])][0]!;
  // 新しいタブで ?new=1 を開くと空。下書きから開くと続きが出る。書き足して作る
  const tab = await context.newPage();
  await open(tab);
  await loaded(tab);
  await expect(titleBox(tab)).toHaveValue("");
  await openDraft(tab, id);
  await loaded(tab);
  await expect(titleBox(tab)).toHaveValue("前のタブの書きかけ");
  await fillAll(tab);
  await create(tab).click();
  await expectArrived(tab, new RegExp(`/tickets/${ID}$`));
  await expect.poll(() => m.creates[0]!["draft_id"]).toBe(id);
  // 開いた下書きは、作った同じ処理でサーバーから消えている
  expect(m.drafts.get(WS_A)?.size ?? 0).toBe(0);
  // 再読み込み・戻る：二重にできない。戻ると作る面は開いた下書きが無いので「見つかりませんでした」で空
  await tab.reload();
  await expect(tab.getByRole("heading", { level: 1, name: "請求書を送る" })).toBeVisible();
  await tab.goBack();
  await expect(form(tab)).toBeVisible();
  await expect(titleBox(tab)).toHaveValue("");
  // 次に（別のタブで）開いても、作る面は空
  const next = await context.newPage();
  await open(next);
  await expect(form(next)).toBeVisible();
  await loaded(next);
  await expect(titleBox(next)).toHaveValue("");
  await expect.poll(() => m.creates).toHaveLength(1);
});

row(R["K60-UI-032"], async (page) => {
  // 共有の PC：A（高本）が下書きを残してログアウトし、同じタブで同じワークスペースの B（山田）が入る。鍵は最初の 1 回だけ A のものを置く
  //   （ログアウトで鍵が消えた後に、開き直しで A の鍵を置き直さない）
  await page.addInitScript((t) => {
    if (window.localStorage.getItem("k60.seeded")) return;
    window.localStorage.setItem("k60.seeded", "1");
    window.localStorage.setItem("kaname.token", t);
  }, tokenOf(WS_A));
  const m = await mockApi(page, { token: false });
  await open(page);
  await loaded(page);
  await titleBox(page).fill("A の書きかけ");
  await writeBody(page, "A の本文");
  await closeKeep(page).click();
  await expectArrived(page, /\/tickets$/);
  const aId = [...(m.drafts.get(WS_A)?.keys() ?? [])][0]!;
  await expect.poll(() => JSON.stringify([...(m.drafts.get(WS_A)?.values() ?? [])])).toContain("A の本文");
  expect(
    (await draftCopies(page)).filter((c) => !c.key.includes(".body.")),
    "この PC に写しは無い",
  ).toEqual([]);
  // A がログアウトする（鍵が消える）→ ログインへ
  await page.evaluate(() => window.localStorage.removeItem("kaname.token"));
  await page.goto("/tickets?new=1");
  await expect(page).toHaveURL(/\/login\?next=/);
  // 同じタブで B が入る。作る面は空。A の下書きの id で開いても A の中身は出ない
  await page.evaluate((t) => window.localStorage.setItem("kaname.token", t), tokenOf(WS_A, MATE));
  await open(page);
  await loaded(page);
  await expect(titleBox(page)).toHaveValue("");
  await openDraft(page, aId);
  await loaded(page);
  await expect(page.getByText("この下書きは見つかりませんでした")).toBeVisible();
  await expect(titleBox(page)).toHaveValue("");
  await expect(bodyBox(page)).not.toContainText("A の本文");
  // B が書いて閉じる。B の下書きは B のところにだけ残り、A の中身は混ざらない（新しい id で残す）
  await titleBox(page).fill("B の書きかけ");
  await closeKeep(page).click();
  await expectArrived(page, /\/tickets$/);
  const bKey = `${WS_A}~${MATE}`;
  await expect.poll(() => JSON.stringify([...(m.drafts.get(bKey)?.values() ?? [])])).toContain("B の書きかけ");
  expect(JSON.stringify([...(m.drafts.get(bKey)?.values() ?? [])])).not.toContain("A の");
  expect([...(m.drafts.get(bKey)?.keys() ?? [])]).not.toContain(aId);
  expect(JSON.stringify([...(m.drafts.get(WS_A)?.values() ?? [])])).not.toContain("B の");
});

row(R["K60-UI-033"], async (page) => {
  // 作る前も作った後も下書きを残す口は呼ばない（自動の保存が無い・K-1470）
  const m = await mockApi(page.context());
  await page.clock.install();
  await open(page);
  await fillAll(page);
  await page.clock.pauseAt(new Date(Date.now() + 60_000));
  await bodyBox(page).press("End");
  await bodyBox(page).pressSequentially("。");
  m.hold = gate();
  await create(page).click();
  await expect.poll(() => m.creates.length).toBe(1);
  await page.clock.runFor(10_000);
  m.hold.open();
  await page.clock.resume();
  await expectArrived(page, new RegExp(`/tickets/${ID}$`));
  expect(m.draftSaves, "下書きを残す口は 0 本").toEqual([]);
  expect(m.drafts.get(WS_A)?.size ?? 0).toBe(0);
  // 次に開くと作る面は空
  const next = await page.context().newPage();
  await open(next);
  await loaded(next);
  await expect(titleBox(next)).toHaveValue("");
});

row(R["K60-UI-034"], async (page) => {
  // 「下書きのまま閉じる」で残せなかったら、作る面に留まって知らせる（何が起きたか・書いたものは消えないこと）。残せたら一覧へ移る（K-1470）
  const m = await mockApi(page);
  let fail = true;
  m.on.saveDraft = () => (fail ? { status: 500, body: { error: "internal", code: null } } : null);
  await open(page);
  await loaded(page);
  await titleBox(page).fill("残せない題名");
  await closeKeep(page).click();
  const notice = page.getByRole("alert").filter({ hasText: "下書きを残せませんでした" });
  await expect(notice).toBeVisible();
  await expect(page.getByText(/書いたものは.*残っています/).first()).toBeVisible();
  await expectArrived(page, /\/tickets\?new=1$/);
  await expect(titleBox(page)).toHaveValue("残せない題名");
  fail = false;
  await closeKeep(page).click();
  await expectArrived(page, /\/tickets$/);
  await expect.poll(() => JSON.stringify([...(m.drafts.get(WS_A)?.values() ?? [])])).toContain("残せない題名");
});

row(R["K60-UI-035"], async (page) => {
  // この PC に前の形の写しが残っていても（読めない JSON・形の違う中身・null・題名入りの正しい形）、作る面は空で開いて書ける。写しの鍵は消える（K-1470）
  acceptLeave(page);
  await mockApi(page);
  for (const bad of [
    "{壊れた",
    JSON.stringify({ id: 1, body: "文字" }),
    "null",
    JSON.stringify({ id: ID, body: { title: "写しの題名" } }),
  ]) {
    await open(page);
    await page.evaluate(
      ([v, ws, me]) => {
        window.localStorage.setItem(`kaname.ticket-draft:${ws}:${me}`, v!);
        window.sessionStorage.setItem(`kaname.ticket-draft-id:${ws}:${me}`, "0193c5a0-0000-7000-8000-00000000c060");
      },
      [bad, WS_A, ME],
    );
    await page.reload();
    await expect(form(page), bad).toBeVisible();
    await loaded(page);
    await expect(titleBox(page), bad).toHaveValue("");
    await expect.poll(async () => (await draftCopies(page)).filter((c) => !c.key.includes(".body.")), bad).toEqual([]);
    await titleBox(page).fill(`前の写しの後 ${bad.length}`);
    await expect(titleBox(page)).toHaveValue(`前の写しの後 ${bad.length}`);
  }
});

row(R["K60-UI-038"], async (page) => {
  // 作る前に今の中身を下書きに残す保存は無い：下書きを残す口の答えを止めてあっても、作る口だけが 1 回呼ばれて詳細へ移る（K-1470）
  const m = await mockApi(page.context());
  const held = gate();
  m.holdSave = held;
  const posts = draftPostsOf(page);
  await open(page);
  await loaded(page);
  await fillAll(page);
  await create(page).click();
  await expectArrived(page, new RegExp(`/tickets/${ID}$`));
  await expect.poll(() => m.creates).toHaveLength(1);
  expect(posts).toEqual([]);
  expect(m.heldSaves.arrived).toBe(0);
  held.open();
});

row(R["K60-UI-039"], async (page) => {
  // 下書きを残す口が 429・500・通信の失敗（fetch が例外）・答えない、のどれでも「作る」でチケットはでき、詳細へ移る（作る口は 1 回）。
  //   下書きの口は呼ばないので「下書きを残せませんでした」は出ない（K-1470）
  for (const how of ["429", "500", "network", "hang"] as const) {
    const ctx = await page.context().browser()!.newContext();
    try {
      const tab = await ctx.newPage();
      const m = await mockApi(tab);
      if (how === "429")
        m.on.saveDraft = () => ({
          status: 429,
          body: { error: "rate_limited", code: "RATE_LIMITED", retry_after_sec: 60 },
        });
      if (how === "500") m.on.saveDraft = () => ({ status: 500, body: { error: "internal", code: null } });
      if (how === "network")
        await tab.route(/\/api\/v1\/me\/ticket-drafts$/, (route) =>
          route.request().method() === "POST" ? route.abort("failed") : route.fallback(),
        );
      if (how === "hang")
        await tab.route(/\/api\/v1\/me\/ticket-drafts$/, (route) =>
          route.request().method() === "POST" ? new Promise<void>(() => undefined) : route.fallback(),
        );
      const posts = draftPostsOf(tab);
      await open(tab);
      await loaded(tab);
      await fillAll(tab);
      await create(tab).click();
      await expectArrived(tab, new RegExp(`/tickets/${ID}$`), { message: how });
      await expect.poll(() => m.creates, how).toHaveLength(1);
      expect(posts, how).toEqual([]);
      await expect(tab.getByText(/下書きを.*残せませんでした/), how).toHaveCount(0);
    } finally {
      await ctx.close();
    }
  }
});

row(R["K60-UI-040"], async (page) => {
  // 下書きから開いたとき：一覧の答えを止めている間は欄を出さない（手で開ける・時間で待たない）。?new=1 は待たない（K-1470）
  // ?new=1 は頭の［下書き N］の件数のために一覧の口を 1 回読む（K-1472・D-128.183）。止めるのは下書きから開いた後の読みだけ
  const m = await mockApi(page);
  m.drafts.set(WS_A, new Map([[ID, { body: { title: "下書きの題名" }, saved_at: "2026-12-02T01:42:00Z" }]]));
  const slow = gate();
  let gets = 0;
  let hold = false;
  await page.route(/\/api\/v1\/me\/ticket-drafts$/, async (route) => {
    if (route.request().method() === "GET") {
      gets += 1;
      if (hold) await slow.wait;
    }
    await route.fallback();
  });
  await open(page);
  await loaded(page);
  await expect.poll(() => gets, "?new=1 は頭の件数のために一覧の口を 1 回だけ読む").toBe(1);
  hold = true;
  await openDraft(page, ID);
  await expect(titleBox(page), "読み終えるまで欄を出さない").toHaveCount(0);
  slow.open();
  await loaded(page);
  await expect(titleBox(page)).toHaveValue("下書きの題名");
  await fillAll(page, { title: "読み終えた後に書いた題名" });
  await expect(titleBox(page)).toHaveValue("読み終えた後に書いた題名");
  await create(page).click();
  await expectArrived(page, new RegExp(`/tickets/${ID}$`));
  await expect
    .poll(() => m.creates[0])
    .toMatchObject({
      title: "読み終えた後に書いた題名",
      assignee_member_id: MATE,
      due_on: jst(3),
    });
});

row(R["K60-UI-041"], async (page) => {
  // 下書きから開くとき一覧の口が通信の失敗で落ちる：「下書きを読み込めませんでした」と「もう一度」。この PC の前の形の写しの中身は出さない（K-1470）
  await mockApi(page);
  await page.addInitScript(
    ([ws, me, id]) =>
      window.localStorage.setItem(
        `kaname.ticket-draft:${ws}:${me}`,
        JSON.stringify({ id, body: { title: "写しにある題名" } }),
      ),
    [WS_A, ME, ID],
  );
  await page.route(/\/api\/v1\/me\/ticket-drafts$/, (route) =>
    route.request().method() === "GET" ? route.abort("failed") : route.fallback(),
  );
  await openDraft(page, ID);
  await expect(page.getByText("下書きを読み込めませんでした")).toBeVisible();
  await expect(page.getByRole("button", { name: "もう一度", exact: true })).toBeVisible();
  await expect(page.getByText("写しにある題名")).toHaveCount(0);
  await expect(titleBox(page)).toHaveCount(0);
});

row(R["K60-UI-021"], async (page) => {
  const m = await mockApi(page);
  // 選べなくなった（種別・担当者・知らせる人）は DB の中身で決まる断りなので 404 の E-PAGE-001 で、欄は特定できない
  //   （field・details を付けない＝在るかを漏らさない・控え帳 K-385・K-401）。欄ごとの理由は 422 の形の誤り（欄つき）だけ。
  //   画面は 1 つの文（E-PAGE-001 の正本の文）を赤い箱に出し、書いたものは残す
  m.on.create = () => ({ status: 404, body: { error: "not_found", code: "E-PAGE-001" } });
  await open(page);
  await fillAll(page);
  await create(page).click();
  const box = page.locator('[data-state="error"][data-code="E-PAGE-001"]');
  await expect(box).toBeVisible();
  await expect(box).toContainText("見つかりませんでした");
  await expect(page.getByRole("textbox", { name: "題名", exact: true })).toHaveValue("請求書を送る");
});

row(R["K60-UI-022"], async (page) => {
  const m = await mockApi(page);
  m.on.create = () => ({ status: 403, body: { error: "forbidden", code: "FORBIDDEN" } });
  await open(page);
  await fillAll(page);
  await create(page).click();
  // 作る口の 403 は操作の断りの文（E-SEC-006・K-452 と同じ。決める人 answer=13cf83d4f60d）
  await expect(page.getByText(/この操作をする権限がありません/)).toBeVisible();
  await expect(bodyBox(page)).toContainText("月末の請求を出す");
});

row(R["K60-UI-023"], async (page) => {
  const m = await mockApi(page);
  m.drafts.set(
    WS_A,
    new Map([
      [
        ID,
        {
          body: { title: "読めなくても消えない題名", body: { doc: P("本文"), edited: true, dismissed: false } },
          saved_at: "2026-12-02T01:42:00Z",
        },
      ],
    ]),
  );
  let fail = true;
  m.on.kinds = () =>
    fail ? { status: 500, body: { error: "internal", code: null } } : { status: 200, body: { data: KINDS } };
  await openDraft(page, ID);
  await expect(page.getByText(/読み込めませんでした/)).toBeVisible();
  fail = false;
  await page.getByRole("button", { name: "もう一度" }).click();
  await expect(titleBox(page)).toHaveValue("読めなくても消えない題名");
  await expect(bodyBox(page)).toContainText("本文");
});

row(R["K60-UI-024"], async (page) => {
  const m = await mockApi(page);
  await open(page);
  await fillAll(page);
  m.hold = gate(); // 1 回目の答えを返す前に 2 回目を押す
  await create(page).dblclick();
  await expect.poll(() => m.creates.length).toBe(1);
  await expectDisabled(create(page));
  m.hold.open();
  await expectArrived(page, new RegExp(`/tickets/${ID}$`));
  await expect.poll(() => m.creates).toHaveLength(1);
});

row(R["K60-UI-025"], async (page) => {
  const m = await mockApi(page.context());
  await open(page);
  const other = await page.context().newPage();
  await other.setViewportSize({ width: 1440, height: 1000 });
  await other.goto("/tickets?new=1");
  await titleBox(page).fill("タブ A");
  await titleBox(other).fill("タブ B");
  expect(m.draftSaves, "書いている間は残さない").toEqual([]);
  await closeKeep(page).click();
  await closeKeep(other).click();
  await expect.poll(() => m.drafts.get(WS_A)?.size ?? 0).toBe(2);
  await expect
    .poll(() => [...(m.drafts.get(WS_A)?.values() ?? [])].map((d) => (d.body as { title: string }).title).sort())
    .toEqual(["タブ A", "タブ B"]);
  await other.close();
});

row(R["K60-UI-026"], async (page) => {
  acceptLeave(page);
  const m = await mockApi(page);
  await open(page);
  await loaded(page);
  await titleBox(page).fill("途中の題名");
  await page.reload();
  await loaded(page);
  await expect(titleBox(page)).toHaveValue("");
  expect(m.draftSaves).toEqual([]);
});

row(R["K60-UI-027"], async (page) => {
  const m = await mockApi(page);
  m.on.create = () => ({ status: 429, body: { error: "rate_limited", code: "RATE_LIMITED", retry_after_sec: 60 } });
  await open(page);
  await fillAll(page);
  await create(page).click();
  await expect(page.getByText(/60 秒たってから/)).toBeVisible();
  await expect(page.getByRole("textbox", { name: "題名", exact: true })).toHaveValue("請求書を送る");
});

row(R["K60-UI-028"], async (page) => {
  const m = await mockApi(page);
  const evil = '<script>window.__k60 = 1</script><img src=x onerror="window.__k60 = 2">';
  m.on.detail = () => ({
    status: 200,
    body: {
      data: {
        ticket: { id: ID, number: "EG-1", title: evil, due_on: null, start_on: null, priority: "mid" },
        sections: [],
        body: { doc: P(evil), text: evil, version: 1 },
        fields: [],
        spec_count: 0,
        spec_unchecked: 0,
        no_spec_reason: null,
        parent: null,
        child_count: 0,
        link_count: 0,
        results: {},
        kind: null,
        stage: null,
        assignee: null,
      },
    },
  });
  await page.goto(`/tickets/${ID}`);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(evil);
  expect(await page.evaluate(() => (window as unknown as { __k60?: number }).__k60)).toBeUndefined();
});

row(R["K60-UI-029"], async (page) => {
  await mockApi(page);
  for (const w of WIDTHS) {
    await open(page, "?new=1", w);
    await expect(form(page)).toBeVisible();
    const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(over, `幅 ${w} の横溢れ`).toBe(0);
  }
});

// K-144（D-129.42）：入口は正式な uuid でない道の値に 422 を返す。画面は入口と同じ基準で先に確かめ、口を呼ばずに「見つからない」にする
row(R["K144-UI-001"], async (page) => {
  await mockApi(page);
  const asked: string[] = [];
  // 本物の入口と同じく、詳細の口は uuid でない道の値に 422（この差し替えが先に効く）
  await page.route(/\/api\/v1\/tickets\/[^/?]+$/, (route) => {
    asked.push(new URL(route.request().url()).pathname);
    return route.fulfill({
      status: 422,
      contentType: "application/json",
      body: JSON.stringify({
        error: "validation_failed",
        code: "VALIDATION_ERROR",
        details: [{ field: "id", message: "uuid" }],
      }),
    });
  });
  for (const bad of ["3fa85f64-5717-0562-b3fc-2c963f66afa6", "------------------------------------", "not-a-uuid"]) {
    await page.goto(`/tickets/${bad}`);
    const err = page.locator('[data-state="error"]');
    await expect(err, bad).toHaveAttribute("data-code", "E-PAGE-001");
    await expect(err.getByText("見つかりませんでした", { exact: false }), bad).toBeVisible();
  }
  expect(asked, "uuid でない道の値で詳細の口を呼んだ").toEqual([]);
});

row(R["K144-UI-002"], async (page) => {
  const m = await mockApi(page);
  // 送る量の守り（D-130.1）：作る口が 413 を返す
  m.on.create = () => ({
    status: 413,
    body: { error: "payload_too_large", code: "PAYLOAD_TOO_LARGE", message: "送る内容が大きすぎます" },
  });
  await open(page);
  await fillAll(page);
  await create(page).click();
  await expect(page.getByText("送る内容が大きすぎます").first()).toBeVisible();
  await expect(page.getByText(/読み込めません/)).toHaveCount(0);
  await expect(page.getByRole("textbox", { name: "題名", exact: true })).toHaveValue("請求書を送る");
  await expect(bodyBox(page)).toContainText("月末の請求を出す");
});

row(R["K144-UI-003"], async (page) => {
  // 「下書きのまま閉じる」で送る量が 1MB を超えた（D-130.5）：作るときと同じ「送る内容が大きすぎます」を出し、作る面に留まって書いたものは残す。小さくして残せたら一覧へ（K-1470）
  const m = await mockApi(page);
  let big = true;
  m.on.saveDraft = () =>
    big
      ? {
          status: 413,
          body: { error: "payload_too_large", code: "PAYLOAD_TOO_LARGE", message: "送る内容が大きすぎます" },
        }
      : null;
  await open(page);
  await loaded(page);
  await titleBox(page).fill("大きすぎる下書き");
  await closeKeep(page).click();
  const notice = page.getByText("送る内容が大きすぎます").first();
  await expect(notice).toBeVisible();
  await expect(page.getByText(/読み込めません/)).toHaveCount(0);
  await expect(titleBox(page)).toHaveValue("大きすぎる下書き");
  big = false;
  await titleBox(page).fill("小さくした下書き");
  await closeKeep(page).click();
  await expectArrived(page, /\/tickets$/);
  await expect.poll(() => JSON.stringify([...(m.drafts.get(WS_A)?.values() ?? [])])).toContain("小さくした下書き");
});

row(R["K60-UI-030"], async (page) => {
  await mockApi(page);
  await page.goto(`/tickets/${ID}`);
  // K-226：本文の「チケットへ戻る」をやめ、上の帯のいまの場所（キャンバス TicketDetail）の「チケット」で戻る
  await expect(page.getByRole("heading", { level: 1, name: "請求書を送る" })).toBeVisible();
  await expect(page.getByRole("link", { name: "チケットへ戻る" })).toHaveCount(0);
  await page
    .getByRole("navigation", { name: "いまの場所" })
    .getByRole("link", { name: "チケット", exact: true })
    .click();
  await expectArrived(page, /\/tickets$/);
});

row(R["K60-UI-031"], async (page) => {
  await mockApi(page);
  // 役と名前は前からある口（/api/auth-ext/me・useMyRoles）で読む（D-128.151 の役の部分）。後から足した route が先に効く
  const me: string[] = [];
  await page.route(/\/api\/auth\/get-session/, (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        session: { id: "s1", userId: "u1", token: "t", expiresAt: new Date(Date.now() + 3_600_000).toISOString() },
        user: { id: "u1", email: "yamada@example.com", name: "山田", emailVerified: true },
      }),
    }),
  );
  await page.route(/\/api\/auth-ext\/me$/, (route) => {
    me.push(route.request().url());
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        data: { member_id: "m1", tenant_id: WS_A, display_name: "山田", role_id: "viewer" },
      }),
    });
  });
  // 外枠は役を getShell の member.role_id から読む（K-466）。閲覧のみ（viewer）の答えを外枠の口にも返す（Tests-Changed: K-442 の回の直し）
  await page.route(/\/api\/v1\/shell$/, (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ data: shellData({ roleId: "viewer", name: "山田" }), meta: {} }),
    }),
  );
  for (const path of ["", `/${ID}`]) {
    await page.setViewportSize({ width: 1440, height: 1000 });
    const res = await page.goto(`/tickets${path}`);
    expect(res?.status()).toBe(200);
    // 新しい外枠（components/k の Shell・D-143.1）。役は閲覧のみ（R4）として読まれ、左のメニューは R4 の主ナビ（クライアントの場所）になる
    const side = page.getByRole("navigation", { name: "メニュー", exact: true });
    await expect(side).toBeVisible();
    await expect(side.locator(".k-nav-item", { hasText: "クライアントの場所" })).toHaveCount(1);
    await expect(side.locator(".k-nav-item", { hasText: "承認待ち" })).toHaveCount(0);
    // 下のタブは狭い幅だけで見える（1440 では隠れているので、隠れた物も含めて探す）
    await expect(page.getByRole("navigation", { name: "下のタブ", includeHidden: true })).toBeAttached();
    await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
  }
  await expect.poll(() => me.length).toBeGreaterThan(0);
});
