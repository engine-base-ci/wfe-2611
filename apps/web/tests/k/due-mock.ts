// K-444「期限を決める小窓（作る面）・変える小窓（詳細・理由）」の画面の試験の道具（K-444 の試験だけが読む・2026-11-20）。
//   口は網の手前で差し替える。まだ作っていない口（K-440 の updateTicket の期限の組）は、口の葉 K-440 の md の答えの形にそろえた：
//     PATCH /api/v1/tickets/:id（updateTicket） ← { due_on: "YYYY-MM-DD", due_reason: "…" }（頭 idempotency-key。期限をなくす道は無い）
//                                                → 200 { data: { ticket: { id, number, updated_at, due_on }, changed, message_id } }
//     失敗は KanameError の形 { error, code, message, field?, details? }（K-440：親の期限より後＝409 E-TKT-004・過去の日＝422 E-VAL-012（欄 due_on）・書けない＝403・無い＝404）
//   作る面の口（createTicket・下書き）は前からの土台 create-mock.ts の mockCreate をそのまま使う。
//   名前と日付は下絵 /dev/mock/f4 の見本（f4-due-dialog・f4-due-reason・f4-due-past）と同じにする（matchMock で字を比べるため）。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Page, Request, Route } from "@playwright/test";
import type { FidelityPair } from "../../../../scripts/ci/fidelity_compare.mjs";
import {
  API_RE,
  TICKET,
  mockApi,
  pending,
  ticketOf,
  withBand,
  type Band,
  type Mock,
  type Reply,
} from "../features/F5/approve-complete.harness";
import { SCOPE, TASK } from "./create-mock";
import { ROOT } from "./kit";

// ---------------------------------------------------------------- 正本の文
const ERRORS = JSON.parse(readFileSync(join(ROOT, "07_qa/test-specs/errors.json"), "utf8")) as {
  errors: { id: string; message: string }[];
};
/** 正本の文（全部）。正本に無い番号は番号のまま返す（試験が赤になる） */
export const msgOf = (id: string): string => ERRORS.errors.find((e) => e.id === id)?.message ?? id;
/** 正本の文の 1 文目（口の答えの番号が正本に無いときの、ページ共通の断りの出し方） */
export const firstOf = (id: string): string => {
  const m = msgOf(id);
  const i = m.indexOf("。");
  return i < 0 ? m : m.slice(0, i + 1);
};
export const ok = (data: unknown): Reply => ({ status: 200, body: { data } });
/** 口の断り（正本の番号つき）。field があれば欄の理由も付ける */
export const errReply = (status: number, code: string, field?: string): Reply => ({
  status,
  body: {
    error: status === 409 ? "conflict" : status === 404 ? "not_found" : "validation_failed",
    code,
    message: msgOf(code),
    ...(field ? { field, details: [{ field, message: msgOf(code) }] } : {}),
  },
});
export const SERVER_ERROR: Reply = { status: 500, body: { error: "server_error", code: "INTERNAL" } };

// ---------------------------------------------------------------- 詳細（期限の行）
/** 下絵の見本と同じチケット（モックの TICKET） */
export const NUMBER = "EG-119";
export const TITLE = "問い合わせ（山田様）に一次返信する";
/** 承認待ちの帯つき（承認する人 高本が分かる・「期限を延ばすと承認する人に知らせが出る」の注記を出す） */
export const WITH_APPROVER: Band = { stage: "awaiting_approval", approval: pending() };

export interface DetailDue {
  /** 期限を変える口（updateTicket）に届いた要求 */
  patches: { body: Record<string, unknown>; key: string | undefined }[];
  /** getTicket を読んだ回数 */
  ticketReads: number;
  /** いま決まっている期限（getTicket の ticket.due_on） */
  due: string;
  /** 書く口の答えを止めておく。返した関数を呼ぶと答える（時間で待たない・二度押しを見る） */
  hold: () => () => void;
  gate: Promise<void>;
  /** 成功の答え（200・changed true）。期限を書き換える */
  ok: (req: Request) => Reply;
  on: { patch: (req: Request) => Reply | Promise<Reply> };
}
export interface DueOptions {
  /** 見ているチケットの期限（既定 2026-11-27） */
  due_on?: string;
  band?: Band;
  /** 番号と題名（既定は下絵の見本の EG-119。小窓の頭の対象の行に出る） */
  number?: string;
  title?: string;
}

/** 詳細（土台 mockApi）に、期限の小窓に要る答え（getTicket の期限・updateTicket の期限の組）を足す */
export async function setupDue(page: Page, o: DueOptions = {}): Promise<{ api: Mock; d: DetailDue }> {
  const band: Band = o.band ?? { stage: "doing" };
  const api = await mockApi(page, band);
  const d: DetailDue = {
    patches: [],
    ticketReads: 0,
    due: o.due_on ?? "2026-11-27",
    gate: Promise.resolve(),
    hold: () => {
      let open = () => {};
      d.gate = new Promise<void>((r) => (open = r));
      return () => open();
    },
    ok: (req) => {
      const b = req.postDataJSON() as { due_on?: string };
      if (b.due_on) d.due = b.due_on;
      return ok({
        ticket: { id: TICKET, number: o.number ?? NUMBER, updated_at: "2026-11-23T01:00:00.000Z", due_on: d.due },
        changed: true,
        message_id: "0193c5a0-0000-7000-8000-00000000c4e2",
      });
    },
    on: { patch: (req) => d.ok(req) },
  };
  api.on.ticket = () => {
    d.ticketReads++;
    const base = ticketOf(band) as unknown as { ticket: Record<string, unknown> } & Record<string, unknown>;
    return ok(
      withBand(band, {
        ...base,
        ticket: {
          ...base.ticket,
          number: o.number ?? NUMBER,
          title: o.title ?? TITLE,
          due_on: d.due,
          start_on: "2026-11-20",
          scope_id: SCOPE,
          kind_id: TASK,
        },
      }),
    );
  };
  await page.route(API_RE, async (route: Route, req: Request) => {
    if (req.method() !== "PATCH" || new URL(req.url()).pathname !== `/api/v1/tickets/${TICKET}`)
      return route.fallback();
    d.patches.push({ body: req.postDataJSON() as Record<string, unknown>, key: req.headers()["idempotency-key"] });
    await d.gate;
    const r = await d.on.patch(req);
    await route.fulfill({ status: r.status, contentType: "application/json", body: JSON.stringify(r.body) });
  });
  return { api, d };
}

// ---------------------------------------------------------------- モックとの突き合わせの役（小窓。モック /dev/mock/f4 と本番で同じセレクタ・同じ部品）
const TEXT = ["font-size", "font-weight", "color", "line-height", "texts"];
const CTRL = [
  "width",
  "height",
  "x",
  "y",
  "font-size",
  "color",
  "background-color",
  "border-top-color",
  "opacity",
  "texts",
];
export const DUE_PAIRS: FidelityPair[] = [
  ["dialog", ".k-dialog", ["width", "x", "y", "background-color", "border-top-left-radius"]],
  ["head", ".k-dialog-head", ["x", "y", "width", "height", "texts"]],
  ["quick", ".k-f4-due-q", CTRL],
  ["quick-on", ".k-f4-due-q[aria-pressed='true']", CTRL],
  ["month", ".k-f4-due-month", ["height", "font-size", "texts"]],
  ["day", ".k-f4-due-day", ["width", "height", "x", "opacity", "background-color", "color", "font-size"]],
  ["day-on", ".k-f4-due-day[aria-pressed='true']", ["width", "height", "x", "background-color", "color", "font-size"]],
  ["time", ".k-f4-due-time", ["x", "width", "height", "opacity", "texts"]],
  ["err", ".k-dialog .k-err", ["x", ...TEXT]],
  ["note", ".k-f4-due-note", ["x", "width", ...TEXT]],
  ["label", ".k-dialog .k-label", ["font-size", "font-weight", "texts"]],
  ["reason", ".k-dialog textarea", ["width", "height", "x", "y", "border-top-color", "font-size"]],
  ["btn", ".k-dialog-actions button", CTRL],
].map(([role, sel, props]) => ({
  name: String(role),
  role: String(role),
  canvas: String(sel),
  app: String(sel),
  props: props as string[],
}));
