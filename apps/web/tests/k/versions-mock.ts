// 「版と差分」の小窓（K-449）の試験の道具（K-449 が持つ）。
//   詳細の画面は前からの土台 tests/features/F5/approve-complete.harness.ts の mockApi（getTicket・実行・自分の情報など）。
//   その上に、版を読む口 listTicketVersions（GET /api/v1/tickets/:id/versions・口の葉 K-433）と、戻す口 restoreTicketVersion
//   （POST /api/v1/tickets/:id/versions/:v/restore）だけを網の手前で差し替える。答えの形は 11_tickets/K-433.md の「実施事項」と同じ：
//     一覧 200 { data: [{ section_key, label, version, body: { text, label? }, edited_by: { id, name } | null, edited_at, edited_by_clone, is_current }], meta: { limit, next_cursor } }
//       並びは新しい順（edited_at の降順・同じ時刻は区画の位置の昇順・版の降順）。消した区画の版は出さない
//     戻す 201 { data: { key, label, body, version, position, order, changed, removed } }（K-432 の関数の答えと同じ）
//       409 { error: "conflict", code: "E-SEC-004" | "E-SEC-020", message }・404 E-PAGE-001・403 FORBIDDEN・503 E-PAGE-003
//   getTicket の区画は、版の行の最新（is_current）から毎回作る。kind.sections は K-447 の道具と同じ形（まとめ役に頼んだ口の直し）。
//   本人の Bridge（127.0.0.1:38617）にも届かせない（mockApi が網の手前で止める）。固定の待ちは使わない。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, type Locator, type Page, type Request, type Route } from "@playwright/test";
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

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "../../../..");
export const WIDTHS = [375, 768, 1440] as const;
const ERRORS = (
  JSON.parse(readFileSync(join(ROOT, "07_qa/test-specs/errors.json"), "utf8")) as {
    errors: { id: string; message: string }[];
  }
).errors;
/** 正本（errors.json）の文。画面で文を作らない */
export const msg = (id: string): string => ERRORS.find((e) => e.id === id)?.message ?? `(${id} が errors.json に無い)`;
export const CONFLICT_TEXT = "佐藤さんが先に直しました。読み直してから、もう一度直してください";
export const KIND_ID = "55555555-0000-4000-8000-000000000001";
export const ME_ID = "11111111-0000-4000-8000-000000000001";

export interface KindLite {
  key: string;
  label: string;
  mode: "required" | "show" | "hidden";
  content_type: "text" | "bullets" | "checklist" | "table" | "date";
  hint: string | null;
  used_for_acceptance: boolean;
}
/** 完了の条件だけが「確認の結果」に使われる（used_for_acceptance・種別タスクの区画と同じ） */
export const KIND: KindLite[] = [
  { key: "purpose", label: "目的", mode: "required", content_type: "text", hint: null, used_for_acceptance: false },
  { key: "done", label: "完了の条件", mode: "required", content_type: "checklist", hint: null, used_for_acceptance: true },
  { key: "todo", label: "実施事項", mode: "required", content_type: "checklist", hint: null, used_for_acceptance: false },
];
const POS: Record<string, number> = { purpose: 10, done: 20, todo: 50 };

export interface VerRow {
  key: string;
  label: string;
  version: number;
  text: string;
  /** 直した人の名前（null は分からない） */
  by: string | null;
  /** ISO の時刻 */
  at: string;
  clone?: boolean;
}
const row = (key: string, label: string, version: number, text: string, by: string | null, at: string, clone = false): VerRow => ({
  key,
  label,
  version,
  text,
  by,
  at,
  clone,
});
/** 日本時間 11/20 09:40〜10:42 の 6 つの版（完了の条件 3 つ・実施事項 2 つ・目的 1 つ） */
export const DONE_V1 = "- 先方が請求書を受け取った\n- 電話で確認している";
export const DONE_V2 = "- 先方が請求書を受け取った\n- 電話で確認している\n- 経理に控えを渡す";
export const DONE_V3 = "- 先方が請求書を受け取った\n- 期日を伝えている";
export const DEFAULT_ROWS = (): VerRow[] => [
  row("purpose", "目的", 1, "月末の請求を出す", "高本", "2026-11-20T00:40:00Z"),
  row("done", "完了の条件", 1, DONE_V1, "高本", "2026-11-20T00:40:00Z"),
  row("todo", "実施事項", 1, "- 請求書を作る", "高本", "2026-11-20T00:40:00Z"),
  row("todo", "実施事項", 2, "- 請求書を作る\n- 先方に送る", "鈴木", "2026-11-20T01:05:00Z"),
  row("done", "完了の条件", 2, DONE_V2, "高本", "2026-11-20T01:20:00Z", true),
  row("done", "完了の条件", 3, DONE_V3, "高本", "2026-11-20T01:42:00Z"),
];
/** 目的だけ n 個の版（ページの境目を見る） */
export const MANY_ROWS = (n: number): VerRow[] =>
  Array.from({ length: n }, (_, i) =>
    row("purpose", "目的", i + 1, `目的の ${i + 1} 回目`, "高本", new Date(Date.UTC(2026, 10, 20, 0, 0, i)).toISOString()),
  );

export interface RestoreCall {
  v: string;
  body: Record<string, unknown>;
  headers: Record<string, string>;
}
export interface VersionsMock {
  api: Mock;
  rows: VerRow[];
  kind: KindLite[];
  withKindSections: boolean;
  /** 1 ページに返す件数の上限（無ければ要求の limit のまま）。下絵の「長い一覧」の見た目を作るのに使う */
  cap: number | null;
  /** true なら続きのページの先頭が 1 つ前のページの最後と重なる（読む間に新しい版が足された形・K-433 の申し送り） */
  overlap: boolean;
  /** 一覧の口に飛んだ要求の query */
  lists: URLSearchParams[];
  restores: RestoreCall[];
  ticketReads: number;
  /** 次の一覧の答えを順に差し替える（null・無くなった後は既定） */
  nextList: (Reply | null)[];
  /** 次の戻すの答えを順に差し替える */
  next: (Reply | null)[];
  /** 次の戻すを何回、網ごと切るか */
  abort: number;
  /** 戻すを処理する前に呼ぶ（n 回目）。別の人の直しを割り込ませる */
  before: ((n: number, m: VersionsMock) => void) | null;
  hold: () => () => void;
  gate: Promise<void>;
}

const currentOf = (m: VersionsMock, key: string): VerRow | undefined =>
  [...m.rows].filter((r) => r.key === key).sort((a, b) => b.version - a.version)[0];
const keys = (m: VersionsMock): string[] => [...new Set(m.rows.map((r) => r.key))].sort((a, b) => (POS[a] ?? 99) - (POS[b] ?? 99));
const err = (status: number, error: string, code: string, message: string): Reply => ({ status, body: { error, code, message } });
export const conflict = (code: string, message = msg(code)): Reply => err(409, "conflict", code, message);
/** 404：口の中で消えた・無い物は E-PAGE-001、入口の無い id・別の会社は NOT_FOUND（どちらも画面は E-PAGE-001 の文） */
export const notFound = (code: "E-PAGE-001" | "NOT_FOUND" = "E-PAGE-001"): Reply =>
  err(404, "not_found", code, msg("E-PAGE-001"));

function answer(m: VersionsMock, band: Band) {
  const base = ticketOf(band) as unknown as Record<string, unknown>;
  return withBand(band, {
    ...base,
    sections: keys(m).map((k) => {
      const c = currentOf(m, k)!;
      return { key: k, label: c.label, body: { text: c.text }, version: c.version };
    }),
    kind: { id: KIND_ID, name: "タスク", color: "#186F69", ...(m.withKindSections ? { sections: m.kind } : {}) },
  });
}

function listReply(m: VersionsMock, q: URLSearchParams): Reply {
  const only = q.get("section_key");
  const limit = Math.min(200, Number(q.get("limit") ?? 50) || 50, m.cap ?? 200);
  const offset = Number(q.get("cursor") ?? 0) || 0;
  if (only && !keys(m).includes(only)) return notFound();
  const sorted = m.rows
    .filter((r) => !only || r.key === only)
    .sort((a, b) => b.at.localeCompare(a.at) || (POS[a.key] ?? 99) - (POS[b.key] ?? 99) || b.version - a.version);
  const start = m.overlap && offset > 0 ? offset - 1 : offset;
  const page = sorted.slice(start, start + limit);
  const next = start + limit < sorted.length ? String(start + limit) : null;
  return {
    status: 200,
    body: {
      data: page.map((r) => ({
        section_key: r.key,
        label: r.label,
        version: r.version,
        body: { text: r.text },
        edited_by: r.by === null ? null : { id: ME_ID, name: r.by },
        edited_at: r.at,
        edited_by_clone: r.clone === true,
        is_current: currentOf(m, r.key)!.version === r.version,
      })),
      meta: { limit, next_cursor: next },
    },
  };
}

function restoreReply(m: VersionsMock, v: string, b: Record<string, unknown>): Reply {
  const key = String(b["section_key"] ?? "");
  const cur = currentOf(m, key);
  if (!cur) return notFound();
  const target = m.rows.find((r) => r.key === key && String(r.version) === v);
  if (!target) return notFound();
  if (b["current_version"] !== cur.version) return conflict("E-SEC-004", CONFLICT_TEXT);
  if (target.text === cur.text) return conflict("E-SEC-020");
  const made = row(key, cur.label, cur.version + 1, target.text, "高本", "2026-11-20T02:30:00Z");
  m.rows.push(made);
  return {
    status: 201,
    body: {
      data: {
        key,
        label: made.label,
        body: { text: made.text },
        version: made.version,
        position: POS[key] ?? 90,
        order: keys(m),
        changed: true,
        removed: false,
      },
    },
  };
}

export async function mockVersions(
  page: Page,
  o: Partial<Pick<VersionsMock, "rows" | "kind" | "withKindSections">> = {},
): Promise<VersionsMock> {
  const band: Band = { stage: "doing" };
  const api = await mockApi(page, band);
  const m: VersionsMock = {
    api,
    rows: o.rows ?? DEFAULT_ROWS(),
    kind: o.kind ?? KIND,
    withKindSections: o.withKindSections ?? true,
    cap: null,
    overlap: false,
    lists: [],
    restores: [],
    ticketReads: 0,
    nextList: [],
    next: [],
    abort: 0,
    before: null,
    gate: Promise.resolve(),
    hold: () => {
      let open = () => {};
      m.gate = new Promise<void>((r) => (open = r));
      return () => open();
    },
  };
  api.on.ticket = () => ({ status: 200, body: { data: answer(m, band) } });
  await page.route(API_RE, async (route: Route, req: Request) => {
    const u = new URL(req.url());
    const p = u.pathname;
    const fulfill = (r: Reply) =>
      route.fulfill({ status: r.status, contentType: "application/json", body: JSON.stringify(r.body) });
    if (req.method() === "GET" && p === `/api/v1/tickets/${TICKET}`) {
      m.ticketReads += 1;
      return route.fallback();
    }
    if (req.method() === "GET" && p === `/api/v1/tickets/${TICKET}/versions`) {
      m.lists.push(u.searchParams);
      await m.gate;
      return fulfill(m.nextList.shift() ?? listReply(m, u.searchParams));
    }
    const hit = /^\/api\/v1\/tickets\/[^/]+\/versions\/([^/]+)\/restore$/.exec(p);
    if (!hit || req.method() !== "POST") return route.fallback();
    const body = req.postDataJSON() as Record<string, unknown>;
    m.restores.push({ v: decodeURIComponent(hit[1]!), body, headers: req.headers() });
    const n = m.restores.length;
    await m.gate;
    if (m.abort > 0) {
      m.abort -= 1;
      return route.abort("failed");
    }
    m.before?.(n, m);
    return fulfill(m.next.shift() ?? restoreReply(m, decodeURIComponent(hit[1]!), body));
  });
  return m;
}

// ---------------------------------------------------------------- 画面の道具
export async function openDetail(page: Page, width = 1440): Promise<void> {
  await openTicket(page, width);
  await expect(page.locator(".k-detail-doc")).toBeVisible();
}
export const verBtn = (page: Page): Locator =>
  page.getByRole("toolbar", { name: "本文の道具", exact: true }).getByRole("button", { name: "版と差分", exact: true });
/** 版と差分の小窓（題「版と差分」） */
export const vdialog = (page: Page): Locator => page.getByRole("dialog").filter({ has: page.getByRole("heading", { name: "版と差分", exact: true }) });
export async function openVersions(page: Page): Promise<Locator> {
  await verBtn(page).click();
  const d = vdialog(page);
  await expect(d).toBeVisible();
  await expect(d.getByRole("complementary", { name: "版の一覧", exact: true })).toBeVisible();
  return d;
}
export const listOf = (d: Locator): Locator => d.getByRole("complementary", { name: "版の一覧", exact: true });
/** 版の一覧の 1 行（「完了の条件 ・ 版 3」から始まる名前） */
export const verItem = (d: Locator, label: string, version: number): Locator =>
  listOf(d).getByRole("button", { name: new RegExp(`^${label} ・ 版 ${version}（?`) });
export const restoreBtn = (d: Locator, n: number): Locator => d.getByRole("button", { name: `版 ${n} に戻す`, exact: true });
/** 戻す確かめ（alertdialog・題「「完了の条件」を版 2 に戻しますか」） */
export const confirmOf = (page: Page): Locator => page.getByRole("alertdialog");
export const lines = (d: Locator): Promise<string[]> =>
  d.locator(".k-f4-ver-line").evaluateAll((ls) => ls.map((l) => `${l.getAttribute("data-kind")}:${(l.textContent ?? "").replace(/^(追加：|削除：)/, "").trim()}`));
export const overflowX = (page: Page): Promise<number> =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
