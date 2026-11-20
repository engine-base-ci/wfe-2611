// 詳細の「テスト仕様」の区画（/tickets/[id]・K-450 が持つ・K-451 の抜けを点検する小窓の試験も使う）の画面の試験の共通の道具。
//   前からの土台 tests/features/F5/approve-complete.harness.ts の mockApi（詳細・外枠の口）の上に、テスト仕様の 4 つの口を網の手前で重ねる：
//     GET    /api/v1/tickets/:id/test-specs        → { data: [項目], meta: { limit, judge_types: [{key,label}], can_edit } }（K-434）
//     POST   /api/v1/tickets/:id/test-specs        ← { check_kind, title, judge_type?, params? }（頭 Idempotency-Key）→ 201 { data: 項目 }（K-434）
//     PATCH  /api/v1/test_specs/:id                ← { version, title?, off_reason?, check_kind?, judge_type?, params? } → 200 { data: 項目 }（K-435）
//     DELETE /api/v1/test_specs/:id                → 200 { data: 項目（deleted_at が入った行） }（K-435）
//     POST   /api/v1/tickets/:id/test-specs/lint   ← {} → 201 { data: { missing: Item[], warnings: Item[] } }（K-436・Item＝{code,message,spec_ids,title}）
//   口の答えの形は口の葉 K-434・K-435・K-436 の md の「実装の詳細」と同じ（項目の鍵は 14：id・tenant_id・ticket_id・check_kind・title・judge_type・params・
//   version・off_reason・created_by・updated_by・created_at・updated_at・deleted_at）。口の振る舞いそのもの（版・完了後・論理削除）は口の葉の試験が持つ。
//   ここの差し替えは「画面が口の答えをどう出すか」を見るための最小の作り：版が違えば 409・E-SPEC-020、足す・直す・消すは持っている行を替えて答える。
//   本人の Bridge（127.0.0.1:38617）は、土台 mockApi が受ける外枠の口と同じく届かせない（外枠の試験と同じ網の手前）。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, type Locator, type Page, type Request, type Route } from "@playwright/test";
import type { FidelityPair } from "../../../../scripts/ci/fidelity_compare.mjs";
import {
  API_RE,
  TICKET,
  mockApi,
  openTicket,
  ticketOf,
  withBand,
  type Band,
  type Mock,
  type Reply,
} from "../features/F5/approve-complete.harness";
import { matchMock, type MatchOptions } from "./stage2-match";

export const HERE = dirname(fileURLToPath(import.meta.url));
export const ROOT = join(HERE, "../../../..");
export const WIDTHS = [375, 768, 1440] as const;
export const ERRORS = (
  JSON.parse(readFileSync(join(ROOT, "07_qa/test-specs/errors.json"), "utf8")) as {
    errors: { id: string; message: string }[];
  }
).errors;
export const msg = (id: string): string => ERRORS.find((e) => e.id === id)?.message ?? `(${id} が errors.json に無い)`;

// ---------------------------------------------------------------- 口の答え（K-434 の項目 14 列・判定の型 8 つ）
export type SpecKind = "machine" | "ai" | "human";
export interface SpecApi {
  id: string;
  tenant_id: string;
  ticket_id: string;
  check_kind: SpecKind;
  title: string;
  judge_type: string | null;
  params: Record<string, unknown>;
  version: number;
  off_reason: string | null;
  created_by: string;
  updated_by: string;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}
/** ① 機械の判定の型（口の meta.judge_types・K-434 の JUDGE_TYPES と同じ 8 つ・この並び） */
export const JUDGE_TYPES = [
  { key: "required_field", label: "必須の欄" },
  { key: "number_calc", label: "数値の一致と計算" },
  { key: "date_range", label: "日付の前後と範囲" },
  { key: "registry_match", label: "登録値との照合" },
  { key: "word_list", label: "禁止語と必須語" },
  { key: "format", label: "形式" },
  { key: "size", label: "文字数と添付" },
  { key: "compare", label: "他の成果物や前回との一致" },
] as const;
export const AI_JUDGE = "別のセッションで 2 回判定・引用つき";
export const HUMAN_JUDGE = "承認する人がチェック";
export const ME = "11111111-0000-4000-8000-000000000001";
const T0 = "2026-11-20T01:00:00Z";

let seq = 0;
/** 項目 1 つ（口の答えの形・版 1・使う） */
export function spec(title: string, o: Partial<SpecApi> = {}): SpecApi {
  seq += 1;
  const n = String(seq).padStart(12, "0");
  return {
    id: `5f000000-0000-4000-8000-${n}`,
    tenant_id: "aaaaaaaa-0000-4000-8000-000000000001",
    ticket_id: TICKET,
    check_kind: "machine",
    title,
    judge_type: "required_field",
    params: { target: "purpose" },
    version: 1,
    off_reason: null,
    created_by: ME,
    updated_by: ME,
    created_at: T0,
    updated_at: T0,
    deleted_at: null,
    ...o,
  };
}
const ai = (title: string): Partial<SpecApi> => ({ title, check_kind: "ai", judge_type: null, params: {} });
const human = (title: string): Partial<SpecApi> => ({ title, check_kind: "human", judge_type: null, params: {} });

/** モック f4-specs と同じ 6 項目（表の字・種類の札・判定のしかた・使わない理由が同じになる値） */
export function sixSpecs(): SpecApi[] {
  return [
    spec("一次返信のメールが送られている", {
      judge_type: "required_field",
      params: { target: "送信済みの日時" },
    }),
    spec("返信の宛先が山田様になっている", {
      judge_type: "registry_match",
      params: { target: "取引先の連絡先", registry: "取引先" },
    }),
    spec("返信に回答の期日が書かれている", {
      judge_type: "date_range",
      params: { target: "今日から 7 日以内", before: "2026-11-27" },
    }),
    spec("保守の範囲どおりの答えになっている", ai("保守の範囲どおりの答えになっている")),
    spec("送る前に文面を目で見る", human("送る前に文面を目で見る")),
    spec("添付に保守契約書が付いている", {
      judge_type: "size",
      params: { target: "添付 1 件以上", max_files: 1 },
      off_reason: "今回は添付なしで返すため",
      version: 3,
    }),
  ];
}

// ---------------------------------------------------------------- 口の差し替え
export interface LintItem {
  code: string;
  message: string;
  spec_ids: string[];
  title: string | null;
}
export type Handler = (req: Request) => Reply | Promise<Reply>;
export interface SpecMock {
  /** 口が今持っている項目（足す・直す・消すで替わる。消した行は deleted_at が入って一覧に出ない） */
  specs: SpecApi[];
  canEdit: boolean;
  /** 読む口（一覧）の答えの状態。200 以外なら体はエラー */
  readStatus: number;
  reads: number;
  adds: { body: Record<string, unknown>; key: string | undefined }[];
  updates: { id: string; body: Record<string, unknown> }[];
  deletes: string[];
  lints: Record<string, unknown>[];
  lintStatus: number;
  lintAnswer: { missing: LintItem[]; warnings: LintItem[] };
  /** 書く口（足す・直す・消す・点検）の答えを止めておく。返した関数を呼ぶと答える（時間で待たない） */
  hold: () => () => void;
  gate: Promise<void>;
  on: { list: Handler; add: Handler; update: Handler; remove: Handler; lint: Handler };
}

const err = (status: number, code: string, message?: string): Reply => ({
  status,
  body: {
    error: status === 409 ? "conflict" : status === 404 ? "not_found" : "server_error",
    code,
    ...(message ? { message } : {}),
  },
});
/** 422（契約に書ける形の誤り・番号なし）。欄ごとの理由 */
export const invalid = (field: string, message: string): Reply => ({
  status: 422,
  body: { error: "validation_failed", code: "VALIDATION_ERROR", details: [{ field, message }] },
});
export const conflict = (code: string): Reply => err(409, code, msg(code));
export const failed = (): Reply => err(503, "E-PAGE-003");
/** 入口が返す 403（message が無い・code FORBIDDEN）。画面は既定の文を出す（FORBIDDEN_TEXT） */
export const forbidden = (): Reply => err(403, "FORBIDDEN");
/** 口の 403（message が無い）のときに画面が出す既定の文（正本に無い新しい文・代表に聞く項目 1。決まったらここと画面の 1 か所を直す） */
export const FORBIDDEN_TEXT = "この操作をする権限がありません。権限が変わったかもしれません。画面を読み直してください";
/** 404（無い・消された・見えない）。口の文は E-PAGE-001 */
export const notFound = (code: "E-PAGE-001" | "NOT_FOUND" = "E-PAGE-001"): Reply =>
  err(404, code, code === "E-PAGE-001" ? msg("E-PAGE-001") : undefined);

/** host（土台 mockApi の Mock）を渡すと、詳細 getTicket の答えに閉じた形の件数（test_spec_count・link_count・child_count・K-560）を足して返す */
export async function mockTestSpecs(
  page: Page,
  o: Partial<Pick<SpecMock, "specs" | "canEdit" | "readStatus" | "lintAnswer">> = {},
  host?: Mock,
) {
  const m: SpecMock = {
    specs: o.specs ?? sixSpecs(),
    canEdit: o.canEdit ?? true,
    readStatus: o.readStatus ?? 200,
    reads: 0,
    adds: [],
    updates: [],
    deletes: [],
    lints: [],
    lintStatus: 201,
    lintAnswer: o.lintAnswer ?? { missing: [], warnings: [] },
    gate: Promise.resolve(),
    hold: () => {
      let open = () => {};
      m.gate = new Promise<void>((r) => (open = r));
      return () => open();
    },
    on: {
      list: () => {
        if (m.readStatus !== 200) return err(m.readStatus, "E-PAGE-003");
        return {
          status: 200,
          body: {
            data: m.specs.filter((s) => s.deleted_at === null),
            meta: { limit: 500, judge_types: JUDGE_TYPES, can_edit: m.canEdit },
          },
        };
      },
      add: (req) => {
        const b = req.postDataJSON() as Record<string, unknown>;
        const row = spec(String(b["title"]).trim(), {
          check_kind: b["check_kind"] as SpecKind,
          judge_type: (b["judge_type"] as string | null | undefined) ?? null,
          params: (b["params"] as Record<string, unknown> | undefined) ?? {},
        });
        m.specs = [...m.specs, row];
        return { status: 201, body: { data: row } };
      },
      update: (req) => {
        const id = new URL(req.url()).pathname.split("/").at(-1)!;
        const b = req.postDataJSON() as Record<string, unknown>;
        const cur = m.specs.find((s) => s.id === id && s.deleted_at === null);
        if (!cur) return err(404, "NOT_FOUND");
        if (b["version"] !== cur.version) return conflict("E-SPEC-020");
        const next: SpecApi = {
          ...cur,
          ...("title" in b ? { title: String(b["title"]).trim() } : {}),
          ...("off_reason" in b ? { off_reason: (b["off_reason"] as string | null) ?? null } : {}),
          ...("check_kind" in b
            ? {
                check_kind: b["check_kind"] as SpecKind,
                judge_type: (b["judge_type"] as string | null | undefined) ?? null,
                params: (b["params"] as Record<string, unknown> | undefined) ?? {},
              }
            : {}),
          version: cur.version + 1,
        };
        m.specs = m.specs.map((s) => (s.id === id ? next : s));
        return { status: 200, body: { data: next } };
      },
      remove: (req) => {
        const id = new URL(req.url()).pathname.split("/").at(-1)!;
        const cur = m.specs.find((s) => s.id === id && s.deleted_at === null);
        if (!cur) return err(404, "NOT_FOUND");
        const gone = { ...cur, deleted_at: "2026-11-20T02:00:00Z" };
        m.specs = m.specs.map((s) => (s.id === id ? gone : s));
        return { status: 200, body: { data: gone } };
      },
      lint: () =>
        m.lintStatus === 201
          ? { status: 201, body: { data: m.lintAnswer } }
          : m.lintStatus === 403
            ? forbidden()
            : m.lintStatus === 404
              ? notFound("NOT_FOUND")
              : err(m.lintStatus, "E-PAGE-003"),
    },
  };
  await page.route(API_RE, async (route: Route, req: Request) => {
    const p = new URL(req.url()).pathname;
    const method = req.method();
    let reply: Reply | null = null;
    if (host && p === `/api/v1/tickets/${TICKET}` && method === "GET") {
      const r = await host.on.ticket(req);
      const b = r.body as { data?: Record<string, unknown> };
      reply = b.data
        ? {
            status: r.status,
            body: {
              ...b,
              data: {
                ...b.data,
                test_spec_count: m.specs.filter((x) => x.deleted_at === null).length,
                link_count: 0,
                child_count: 0,
              },
            },
          }
        : r;
    } else if (p === `/api/v1/tickets/${TICKET}/test-specs` && method === "GET") {
      m.reads++;
      reply = await m.on.list(req);
    } else if (p === `/api/v1/tickets/${TICKET}/test-specs` && method === "POST") {
      m.adds.push({ body: req.postDataJSON() as Record<string, unknown>, key: req.headers()["idempotency-key"] });
      await m.gate;
      reply = await m.on.add(req);
    } else if (p === `/api/v1/tickets/${TICKET}/test-specs/lint` && method === "POST") {
      m.lints.push((req.postDataJSON() ?? {}) as Record<string, unknown>);
      await m.gate;
      reply = await m.on.lint(req);
    } else if (/^\/api\/v1\/test_specs\/[^/]+$/.test(p) && method === "PATCH") {
      m.updates.push({ id: p.split("/").at(-1)!, body: req.postDataJSON() as Record<string, unknown> });
      await m.gate;
      reply = await m.on.update(req);
    } else if (/^\/api\/v1\/test_specs\/[^/]+$/.test(p) && method === "DELETE") {
      m.deletes.push(p.split("/").at(-1)!);
      await m.gate;
      reply = await m.on.remove(req);
    }
    if (!reply) return route.fallback();
    return route.fulfill({ status: reply.status, contentType: "application/json", body: JSON.stringify(reply.body) });
  });
  return m;
}

// ---------------------------------------------------------------- 開く手順・場所
/** 区画（見出し「テスト仕様」の region）。表・道具の行・空の表示はこの中 */
export const block = (page: Page): Locator => page.getByRole("region", { name: /テスト仕様/ });
export const specTable = (page: Page): Locator => block(page).getByRole("table");
export const rowOf = (page: Page, title: string): Locator => block(page).getByRole("row").filter({ hasText: title });
export const useBox = (page: Page, title: string): Locator =>
  block(page).getByRole("checkbox", { name: `${title}を使う`, exact: true });
export const editBtn = (page: Page, title: string): Locator =>
  block(page).getByRole("button", { name: `${title}を直す`, exact: true });
export const removeBtn = (page: Page, title: string): Locator =>
  block(page).getByRole("button", { name: `${title}を消す`, exact: true });
export const dialogOf = (page: Page, name: string): Locator => page.getByRole("dialog", { name, exact: true });
/** 選ぶ欄（Base UI Select）：名前で開き、選択肢を名前で選ぶ */
export async function choose(scope: Locator, page: Page, label: string, option: string): Promise<void> {
  await scope.getByRole("combobox", { name: label, exact: true }).click();
  await page.getByRole("option", { name: option, exact: true }).click();
}
export const overflowX = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

export interface OpenOptions {
  width?: number;
  specs?: SpecApi[];
  canEdit?: boolean;
  readStatus?: number;
  lintAnswer?: SpecMock["lintAnswer"];
  band?: Band;
  /** 閉じた形のまま止める（既定は「開く」を押して読ませる：読む口は「開く」を押したとき 1 回） */
  closed?: boolean;
}

/** 閉じた形の「開く」を押して、区画が開く（読む口が呼ばれる）のを待つ */
export async function openBlock(page: Page): Promise<void> {
  await block(page).getByRole("button", { name: "開く", exact: true }).click();
  await expect(page.locator("section.k-f4-spec")).toBeVisible();
}
/** 開き直す。区画は閉じた形で出るので、「開く」を押す（読み直しの口が呼ばれる） */
export async function reloadSpecs(page: Page): Promise<void> {
  await page.reload();
  await expect(block(page)).toBeVisible();
  await openBlock(page);
}
/** 詳細（/tickets/[id]）を、テスト仕様の口を差し替えて開く。区画は閉じた形で出る。既定では「開く」を押して読ませる（読めなかったときは赤い箱まで） */
export async function openSpecs(page: Page, o: OpenOptions = {}): Promise<{ m: Mock; s: SpecMock }> {
  const m = await mockApi(page, o.band ?? { stage: "doing" });
  const s = await mockTestSpecs(
    page,
    {
      ...(o.specs ? { specs: o.specs } : {}),
      ...(o.canEdit !== undefined ? { canEdit: o.canEdit } : {}),
      ...(o.readStatus !== undefined ? { readStatus: o.readStatus } : {}),
      ...(o.lintAnswer ? { lintAnswer: o.lintAnswer } : {}),
    },
    m,
  );
  await openTicket(page, o.width ?? 1440);
  await expect(block(page)).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  if (!o.closed) await openBlock(page);
  return { m, s };
}

// ---------------------------------------------------------------- モックとの突き合わせ（K-450・K-451）
const BOX = ["width", "height", "background-color", "border-top-color", "border-top-left-radius"];
const TXT = ["font-size", "font-weight", "color", "line-height"];
const CTRL = ["width", "height", "font-size", "color", "background-color", "border-top-color", "opacity"];
const pair = (name: string, sel: string, props: string[]): FidelityPair => ({
  name,
  role: name,
  canvas: sel,
  app: sel,
  props,
});
/** 区画（表・道具の行・空）の役。位置（x・y）は比べない：本番の詳細は区画の前後に別の区画が並ぶので、値の入った大きさ・色・字を比べる */
export const SPEC_PAIRS: FidelityPair[] = [
  pair("fold", ".k-f4-spec-fold", BOX),
  pair("fold-heading", ".k-f4-spec-fold h2", [...TXT, "texts"]),
  pair("fold-count", ".k-f4-spec-fold-count", [...TXT, "texts"]),
  pair("fold-open", ".k-f4-spec-fold button", [...CTRL, "texts"]),
  pair("section", ".k-f4-spec", BOX),
  pair("heading", ".k-f4-spec h2", [...TXT, "texts"]),
  pair("hint", ".k-f4-spec-hint", TXT),
  pair("box", ".k-f4-spec-box", BOX),
  pair("acts", ".k-f4-spec-acts button", [...CTRL, "texts"]),
  pair("th", ".k-f4-spec .k-table th", ["height", ...TXT, "texts"]),
  pair("tr", ".k-f4-spec .k-table tbody tr", ["width", "height", "background-color"]),
  pair("use", ".k-f4-spec-use", ["width", "height"]),
  pair("off", ".k-f4-spec-off", [...TXT, "texts"]),
  pair("empty", ".k-f4-spec-empty", [...BOX, "texts"]),
  pair("row-acts", ".k-f4-spec-row-acts button", [...CTRL, "texts"]),
];
/** 小窓（足す・直す・OFF・消す・点検）の役 */
export const DIALOG_PAIRS: FidelityPair[] = [
  pair("dialog", ".k-dialog", BOX),
  pair("title", ".k-dialog-title", [...TXT, "texts"]),
  pair("target", ".k-dialog-target", [...TXT, "texts"]),
  pair("label", ".k-dialog .k-label", [...TXT, "texts"]),
  pair("input", ".k-dialog .k-input", ["width", "height", "font-size", "border-top-color"]),
  pair("err", ".k-dialog .k-err", [...TXT, "texts"]),
  pair("note", ".k-f4-spec-note", [...TXT, "texts"]),
  pair("actions", ".k-dialog-actions button", [...CTRL, "texts"]),
];

/** 本番の詳細を、モックの EG-119 と同じ題名・番号・区画の字にする（モックと本番を同じ値で比べるため） */
export function matchTicket(m: Mock, band: Band = { stage: "doing" }): void {
  m.on.ticket = () => {
    const base = ticketOf(band) as unknown as Record<string, Record<string, unknown>>;
    return {
      status: 200,
      body: {
        data: withBand(band, {
          ...base,
          ticket: {
            ...base["ticket"],
            number: "EG-119",
            title: "問い合わせ（山田様）に一次返信する",
            start_on: "2026-11-20",
            due_on: "2026-11-27",
            created_at: "2026-11-20T00:40:00Z",
          },
          sections: [
            {
              key: "goal",
              label: "目的",
              body: { text: "山田様の問い合わせ（保守の範囲）に、今日中に一次返信する" },
              version: 1,
            },
            {
              key: "done",
              label: "完了の条件",
              body: { text: "山田様に一次返信のメールが届いている\n詳しい回答の期日を伝えている" },
              version: 1,
            },
          ],
          kind: { name: "タスク", color: "#22345C" },
          stage: { key: "doing", name: "作業中" },
        }),
      },
    };
  };
}

/** モックの状態 id と、本番をその状態にする手順を受け、3 つの幅で値を比べる（違う所を全部出して赤） */
export async function expectSameAsMock(
  browser: Parameters<typeof matchMock>[0],
  id: string,
  width: number,
  setup: Omit<OpenOptions, "width">,
  drive: (page: Page, s: SpecMock) => Promise<void>,
  opts: Pick<MatchOptions, "pairs" | "skip"> = {},
): Promise<void> {
  const { rows, bad } = await matchMock(
    browser,
    id,
    width,
    async (page) => {
      const m = await mockApi(page, { stage: "doing" });
      matchTicket(m);
      const s = await mockTestSpecs(
        page,
        {
          ...(setup.specs ? { specs: setup.specs } : {}),
          ...(setup.canEdit !== undefined ? { canEdit: setup.canEdit } : {}),
          ...(setup.lintAnswer ? { lintAnswer: setup.lintAnswer } : {}),
        },
        m,
      );
      await page.setViewportSize({ width, height: width === 375 ? 812 : 900 });
      const res = await page.goto(`/tickets/${TICKET}`);
      expect(res?.status(), `本番の詳細（${id}）`).toBe(200);
      await expect(block(page)).toBeVisible();
      if (!setup.closed) {
        await openBlock(page);
        await expect.poll(() => s.reads).toBeGreaterThanOrEqual(1);
      }
      await drive(page, s);
    },
    {
      base: "/dev/mock/f4",
      pairs: opts.pairs ?? [...SPEC_PAIRS, ...DIALOG_PAIRS],
      ...(opts.skip ? { skip: opts.skip } : {}),
      blur: true,
    },
  );
  expect(rows.length, `${id} 幅 ${width}：比べた値が 0 件`).toBeGreaterThan(0);
  expect(bad, bad.join("\n")).toEqual([]);
}

// ---------------------------------------------------------------- 小窓の手順
/** 「項目を足す」を押して小窓を開く */
export async function openAdd(page: Page): Promise<Locator> {
  await block(page).getByRole("button", { name: "＋ 項目を足す", exact: true }).click();
  const d = dialogOf(page, "テスト項目を足す");
  await expect(d).toBeVisible();
  return d;
}
/** 行の「直す」を押して小窓を開く */
export async function openEdit(page: Page, title: string): Promise<Locator> {
  await editBtn(page, title).click();
  const d = dialogOf(page, "テスト項目を直す");
  await expect(d).toBeVisible();
  return d;
}
export const toastOf = (page: Page, text: string): Locator =>
  page.getByRole("region", { name: "知らせ" }).getByText(text);
