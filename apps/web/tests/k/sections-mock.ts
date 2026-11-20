// 詳細の本文の区画（本文を書き直す・見出しを足す／並べ替える／消す）の試験の共通の道具（K-447 が持つ。K-448 が使う）。
//   詳細の画面の土台は前からの tests/features/F5/approve-complete.harness.ts の mockApi（getTicket・実行・自分の情報など）。
//   その上に、区画を直す口 updateTicketSection（PATCH /api/v1/tickets/:id/sections/:key・口の葉 K-432）だけを網の手前で差し替える。
//   口の答えの形は 11_tickets/K-432.md の「実施事項」と同じ：200 { data: { key, label, body, version, position, order, changed, removed } }・
//     409 { error: "conflict", code: "E-SEC-004〜008", message }（field・details は付けない）・404 E-PAGE-001・403 FORBIDDEN・503 E-PAGE-003。
//   getTicket の答えは前からの形に、種別の区画 kind.sections（key・label・mode・content_type・hint・used_for_acceptance）を足したもの
//   （まとめ役に頼んだ口の直し・11_tickets/K-447.md の「前提と制約」）。区画ごとの形と必須は、ここから読む（詳細を開くときに ticket_kinds を読まない）。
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
/** 先に直した人の名前が入った 409 の文（口が「◯◯」を名前に替えて返す・K-432） */
export const CONFLICT_TEXT = "佐藤さんが先に直しました。読み直してから、もう一度直してください";
export const KIND_ID = "55555555-0000-4000-8000-000000000001";

export type Shape = "text" | "bullets" | "checklist" | "table" | "date";
export interface KindSec {
  key: string;
  label: string;
  mode: "required" | "show" | "hidden";
  content_type: Shape;
  hint: string | null;
  used_for_acceptance: boolean;
}
const ks = (key: string, label: string, mode: KindSec["mode"], content_type: Shape, hint: string | null, acc = false): KindSec => ({
  key,
  label,
  mode,
  content_type,
  hint,
  used_for_acceptance: acc,
});
/** 種別「タスク」の区画（packages/db/migrations/0071_tickets.sql の ticket_basics と同じ並び・字） */
export const KIND_TASK: KindSec[] = [
  ks("purpose", "目的", "required", "text", "何のためにやるか（1〜2 文）"),
  ks("done", "完了の条件", "required", "checklist", "終わったと言える条件。ここからテスト仕様の案ができる", true),
  ks("constraints", "前提と制約", "show", "bullets", "支払期日・送り方・使ってはいけないもの"),
  ks("counterpart", "相手", "show", "text", "宛先・CC・先方の担当"),
  ks("todo", "実施事項", "required", "checklist", "やることの一覧（チェックつき）"),
  ks("tests", "テスト仕様と確認の結果", "show", "table", "① 機械 ② AI ③ 人 の確認"),
  ks("artifacts", "成果物", "show", "text", "作ったもの（請求書・見積・メール など）"),
  ks("decisions", "決定ログ", "show", "bullets", "決まったこと"),
  ks("risks", "リスクと懸念", "show", "bullets", "気になること"),
  ks("free", "自由欄", "hidden", "text", null),
];
/** 下絵（/dev/mock/f4/f4-add-section）と同じ「足せる見出し」5 つになる種別（相手・成果物・決定ログ・申し送り・自由欄）。見た目の突き合わせだけが使う */
export const KIND_MOCK5: KindSec[] = [
  ks("purpose", "目的", "required", "text", null),
  ks("done", "完了の条件", "required", "text", null, true),
  ks("counterpart", "相手", "show", "text", "宛先・CC・先方の担当"),
  ks("artifacts", "成果物", "show", "text", "作ったもの（請求書・見積・メール など）"),
  ks("decisions", "決定ログ", "show", "bullets", "決まったこと"),
  ks("handoff", "申し送り", "show", "bullets", "完了にするときに書く"),
  ks("free", "自由欄", "hidden", "text", null),
];

export interface SecRow {
  key: string;
  label: string;
  text: string;
  version: number;
  position: number;
  free?: boolean;
}
export const DEFAULT_SECTIONS = (): SecRow[] => [
  { key: "purpose", label: "目的", text: "月末の請求を出す", version: 2, position: 10 },
  { key: "done", label: "完了の条件", text: "- 先方が請求書を受け取った", version: 2, position: 20 },
  { key: "todo", label: "実施事項", text: "- 請求書を作る\n- 先方に送る", version: 4, position: 50 },
];

export interface PatchCall {
  key: string;
  body: Record<string, unknown>;
  headers: Record<string, string>;
}
export interface SectionsMock {
  api: Mock;
  sections: SecRow[];
  kind: KindSec[];
  /** false なら kind.sections を載せない（前の口の答え） */
  withKindSections: boolean;
  patches: PatchCall[];
  ticketReads: number;
  kindReads: number;
  /** 次の PATCH の答えを順に差し替える（null・無くなった後は既定の処理） */
  next: (Reply | null)[];
  /** 次の PATCH を何回、網ごと切るか（つながらない） */
  abort: number;
  /** PATCH を処理する前に呼ぶ（n 回目・鍵）。別の人の直しを割り込ませる */
  before: ((n: number, key: string, m: SectionsMock) => void) | null;
  /** PATCH の答えを止めておく。返した関数を呼ぶと答える（時間で待たない） */
  hold: () => () => void;
  gate: Promise<void>;
}

export const order = (m: SectionsMock): string[] => [...m.sections].sort((a, b) => a.position - b.position).map((s) => s.key);
const bodyOf = (s: SecRow) => (s.free ? { text: s.text, label: s.label } : { text: s.text });
const answer = (m: SectionsMock, band: Band) => {
  const base = ticketOf(band) as unknown as Record<string, unknown>;
  return withBand(band, {
    ...base,
    sections: [...m.sections]
      .sort((a, b) => a.position - b.position)
      .map((s) => ({ key: s.key, label: s.label, body: bodyOf(s), version: s.version })),
    kind: { id: KIND_ID, name: "タスク", color: "#186F69", ...(m.withKindSections ? { sections: m.kind } : {}) },
  });
};
const err = (status: number, error: string, code: string, message: string): Reply => ({
  status,
  body: { error, code, message },
});
export const conflict = (code: string, message = msg(code)): Reply => err(409, "conflict", code, message);
/** 404：口の中で消えた・無い物は E-PAGE-001、入口の無い id・別の会社は NOT_FOUND（どちらも画面は E-PAGE-001 の文） */
export const notFound = (code: "E-PAGE-001" | "NOT_FOUND" = "E-PAGE-001"): Reply =>
  err(404, "not_found", code, msg("E-PAGE-001"));

function okOf(m: SectionsMock, s: SecRow, extra: Record<string, unknown> = {}): Reply {
  return {
    status: 200,
    body: {
      data: {
        key: s.key,
        label: s.label,
        body: bodyOf(s),
        version: s.version,
        position: s.position,
        order: order(m),
        changed: true,
        removed: false,
        ...extra,
      },
    },
  };
}

/** 口 updateTicketSection の既定の振る舞い（K-432 の決まりを写す） */
function applyPatch(m: SectionsMock, key: string, b: Record<string, unknown>): Reply {
  // K-432：別の口が持つ区画（テスト仕様・成果物・決定ログ）はこの口で書けない（404・E-PAGE-001）
  if (key === "tests" || key === "artifacts" || key === "decisions") return notFound();
  const sec = m.sections.find((s) => s.key === key);
  const kind = m.kind.find((k) => k.key === key);
  const isFree = key === "free" || /^free_[a-z0-9]{1,16}$/.test(key);
  if (!sec) {
    if (b["version"] !== undefined || (!kind && !isFree)) return notFound();
    if (m.sections.length >= 20) return conflict("E-SEC-006");
    const label = typeof b["label"] === "string" ? b["label"] : (kind?.label ?? "自由欄");
    const last = Math.max(0, ...m.sections.map((s) => s.position));
    const s: SecRow = { key, label, text: String(b["text"] ?? ""), version: 1, position: last + 10, free: isFree };
    m.sections.push(s);
    return okOf(m, s);
  }
  if (b["remove"] === true) {
    if (!isFree) return conflict("E-SEC-008");
    if (b["version"] !== sec.version) return conflict("E-SEC-004", CONFLICT_TEXT);
    m.sections = m.sections.filter((s) => s.key !== key);
    return okOf(m, sec, { removed: true });
  }
  if (typeof b["position"] === "number" && b["text"] === undefined && b["label"] === undefined) {
    const rest = [...m.sections].sort((a, c) => a.position - c.position).filter((s) => s.key !== key);
    rest.splice(Math.min(b["position"], rest.length), 0, sec);
    rest.forEach((s, i) => (s.position = (i + 1) * 10));
    return okOf(m, sec);
  }
  if (b["version"] !== sec.version) return conflict("E-SEC-004", CONFLICT_TEXT);
  const text = typeof b["text"] === "string" ? b["text"] : sec.text;
  if (kind?.mode === "required" && text.trim() === "") return conflict("E-SEC-005");
  const label = typeof b["label"] === "string" ? b["label"] : sec.label;
  if (text === sec.text && label === sec.label) return okOf(m, sec, { changed: false });
  sec.text = text;
  sec.label = label;
  sec.version += 1;
  return okOf(m, sec);
}

export interface SectionsOptions {
  sections: SecRow[];
  kind: KindSec[];
  withKindSections: boolean;
  stage: string;
}

/** 詳細の画面と区画を直す口を網の手前で差し替える（getTicket は今の区画の並びと版から毎回作る＝別の GET で読み直すと直した後の姿が返る） */
export async function mockSections(page: Page, o: Partial<SectionsOptions> = {}): Promise<SectionsMock> {
  const band: Band = { stage: o.stage ?? "doing" };
  const api = await mockApi(page, band);
  const m: SectionsMock = {
    api,
    sections: o.sections ?? DEFAULT_SECTIONS(),
    kind: o.kind ?? KIND_TASK,
    withKindSections: o.withKindSections ?? true,
    patches: [],
    ticketReads: 0,
    kindReads: 0,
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
    const p = new URL(req.url()).pathname;
    if (req.method() === "GET" && p === `/api/v1/tickets/${TICKET}`) {
      m.ticketReads += 1;
      return route.fallback();
    }
    if (req.method() === "GET" && p === "/api/v1/ticket_kinds") {
      m.kindReads += 1;
      return route.fallback();
    }
    const hit = /^\/api\/v1\/tickets\/([^/]+)\/sections\/([^/]+)$/.exec(p);
    if (!hit || req.method() !== "PATCH") return route.fallback();
    const key = decodeURIComponent(hit[2]!);
    const body = req.postDataJSON() as Record<string, unknown>;
    m.patches.push({ key, body, headers: req.headers() });
    const n = m.patches.length;
    await m.gate;
    if (m.abort > 0) {
      m.abort -= 1;
      return route.abort("failed");
    }
    m.before?.(n, key, m);
    const reply = m.next.shift() ?? applyPatch(m, key, body);
    return route.fulfill({ status: reply.status, contentType: "application/json", body: JSON.stringify(reply.body) });
  });
  return m;
}

// ---------------------------------------------------------------- 画面の道具
export async function openDetail(page: Page, width = 1440): Promise<void> {
  await openTicket(page, width);
  await expect(page.locator(".k-detail-doc")).toBeVisible();
}
export const tools = (page: Page): Locator => page.getByRole("toolbar", { name: "本文の道具", exact: true });
/** 読む形の区画（`section.k-section[aria-label]`・書いている間も同じ入れ物の中に枠が入る） */
export const readSection = (page: Page, label: string): Locator => page.locator(`section.k-section[aria-label="${label}"]`);
/** 区画の見出しの「書く」（名前「〈区画の名前〉を書く」・読む形の見出しの中） */
export const startBtn = (page: Page, label: string): Locator =>
  readSection(page, label).getByRole("button", { name: `${label}を書く`, exact: true });
/** 書いている区画の紺の太線の枠（role=group・名前「〈区画の名前〉を書いている」） */
export const frameOf = (page: Page, label: string): Locator =>
  page.getByRole("group", { name: `${label}を書いている`, exact: true });
export const fieldOf = (page: Page, label: string): Locator => frameOf(page, label).getByRole("textbox", { name: label, exact: true });
export const finishBtn = (page: Page, label: string): Locator =>
  frameOf(page, label).getByRole("button", { name: "書き終える", exact: true });
export const cancelBtn = (page: Page, label: string): Locator =>
  frameOf(page, label).getByRole("button", { name: "やめる", exact: true });
export const statusOf = (page: Page, label: string): Locator => frameOf(page, label).getByRole("status");
/** 本文を直す途中の区画の数（枠の数） */
export const framesCount = (page: Page): Locator => page.getByRole("group", { name: /を書いている$/ });
export const overflowX = (page: Page): Promise<number> =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
export const gate = (): { wait: Promise<void>; open: () => void } => {
  let release!: () => void;
  const wait = new Promise<void>((r) => (release = r));
  return { wait, open: () => release() };
};
/** 本文の PATCH の本体の（version・text）だけ */
export const sent = (m: SectionsMock): { key: string; version: unknown; text: unknown }[] =>
  m.patches.map((p) => ({ key: p.key, version: p.body["version"], text: p.body["text"] }));
