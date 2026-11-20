// K-445「業務の型を選ぶ」の画面の試験の道具（K-445 の試験だけが読む・K-445 が carry で運ぶ・2026-11-20）。
//   口は網の手前で差し替える。口の形は口の葉の md にそろえた（口の葉が直ったら、この道具と K-445 の md の字を合わせる）：
//     GET   /api/v1/work-type-candidates → { data: [{ id, name, purpose, version, fields }], meta: { limit } }
//           （listWorkTypeCandidates・K-439：チケットの id の無い道。型を選ぶ小窓を開くときに読む＝作る面・詳細を開いたときは読まない）
//     PATCH /api/v1/tickets/:id（updateTicket）← { work_type_id: uuid }（頭 idempotency-key）→ 200
//           { data: { ticket: { id, number, work_type_id, work_type_version, updated_at }, changed, message_id } }（K-459）
//           失敗は KanameError の形 { error, code, message }（404・409 に field・details は付かない）：選べない型＝404 E-WT-001（欄なし・控え帳）／承認の手続きに入った・完了した＝409 E-WT-020／書けない＝403
//     GET   /api/v1/tickets/:id（getTicket）→ 前からの答えの ticket に work_type_id・work_type_version（0071 の列・前から在る）
//   作る面の口（createTicket・下書き）は前からの土台 create-mock.ts の mockCreate をそのまま使う。
//   名前・版は下絵 /dev/mock/f4 の見本（f4-wt-auto・f4-wt-pick・f4-wt-none）と同じ（請求書を作る v3・請求書（シンプル） v1）にする。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Page, Request, Route } from "@playwright/test";
import type { FidelityPair } from "../../../../scripts/ci/fidelity_compare.mjs";
import {
  API_RE,
  TICKET,
  mockApi,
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

export const ok = (data: unknown, meta?: Record<string, unknown>): Reply => ({
  status: 200,
  body: { data, ...(meta ? { meta } : {}) },
});
/** 口の断り（正本の番号つき・404・409 に field・details は付けない：控え帳） */
export const errReply = (status: number, code: string): Reply => ({
  status,
  body: {
    error: status === 409 ? "conflict" : status === 404 ? "not_found" : "forbidden",
    code,
    message: msgOf(code),
  },
});
export const SERVER_ERROR: Reply = { status: 500, body: { error: "server_error", code: "INTERNAL" } };

// ---------------------------------------------------------------- 候補（下絵の見本と同じ名前・版）
export const CANDIDATES_RE = /\/api\/v1\/work-type-candidates$/;
export interface Cand {
  id: string;
  name: string;
  purpose: string;
  version: number;
  fields: Record<string, unknown>;
}
export const WT_A: Cand = {
  id: "0193c5a0-0000-7000-8000-00000000c451",
  name: "請求書を作る",
  purpose: "月末に請求書を作って送る",
  version: 3,
  fields: {},
};
export const WT_B: Cand = {
  id: "0193c5a0-0000-7000-8000-00000000c452",
  name: "請求書（シンプル）",
  purpose: "定額の請求書だけを作る",
  version: 1,
  fields: {},
};
/** 取り下げた型（候補の条件に合わない）の id。下書きや詳細が覚えているだけで、候補には無い */
export const WT_GONE = "0193c5a0-0000-7000-8000-00000000c4ff";
export const labelOf = (c: Cand): string => `${c.name} v${c.version}`;

export interface CandState {
  items: Cand[];
  /** 候補の口に届いた回数 */
  calls: number;
  /** 候補の口の答えの状態。200 以外なら体はエラー */
  status: number;
  /** 答えを止めておく。返した関数を呼ぶと答える（時間で待たない） */
  hold: () => () => void;
  gate: Promise<void>;
}

/** 候補の口を差し替える（作る面・詳細のどちらにも足せる） */
export async function routeCandidates(page: Page, items: Cand[] = [WT_A, WT_B]): Promise<CandState> {
  const s: CandState = {
    items,
    calls: 0,
    status: 200,
    gate: Promise.resolve(),
    hold: () => {
      let open = () => {};
      s.gate = new Promise<void>((r) => (open = r));
      return () => open();
    },
  };
  await page.route(CANDIDATES_RE, async (route: Route, req: Request) => {
    if (req.method() !== "GET") return route.fallback();
    s.calls++;
    await s.gate;
    const r = s.status !== 200 ? SERVER_ERROR : ok(s.items, { limit: s.items.length });
    await route.fulfill({ status: r.status, contentType: "application/json", body: JSON.stringify(r.body) });
  });
  return s;
}

// ---------------------------------------------------------------- 詳細（業務の型の行）
export interface DetailType {
  /** 業務の型を書く口（updateTicket）に届いた要求 */
  patches: { body: Record<string, unknown>; key: string | undefined }[];
  /** getTicket（見ているチケット）を読んだ回数 */
  ticketReads: number;
  /** いま選んである型（getTicket の ticket.work_type_id・work_type_version） */
  workTypeId: string | null;
  version: number | null;
  /** 書く口の答えを止めておく。返した関数を呼ぶと答える（二度押しを見る） */
  hold: () => () => void;
  gate: Promise<void>;
  /** 書く口の答え。既定は 200（選んだ型を書き換える） */
  on: { patch: (req: Request) => Reply | Promise<Reply> };
}
export interface DetailOptions {
  workTypeId?: string | null;
  version?: number | null;
  items?: Cand[];
}

/** 詳細（土台 mockApi）に、業務の型の行に要る答え（getTicket の work_type_id・version・updateTicket の組・候補の口）を足す */
export async function setupDetail(
  page: Page,
  o: DetailOptions = {},
): Promise<{ api: Mock; d: DetailType; c: CandState }> {
  const band: Band = { stage: "doing" };
  const api = await mockApi(page, band);
  const c = await routeCandidates(page, o.items ?? [WT_A, WT_B]);
  const d: DetailType = {
    patches: [],
    ticketReads: 0,
    workTypeId: o.workTypeId ?? null,
    version: o.version ?? null,
    gate: Promise.resolve(),
    hold: () => {
      let open = () => {};
      d.gate = new Promise<void>((r) => (open = r));
      return () => open();
    },
    on: {
      patch: (req) => {
        const b = req.postDataJSON() as { work_type_id?: string };
        const hit = c.items.find((x) => x.id === b.work_type_id);
        const same = hit !== undefined && hit.id === d.workTypeId;
        if (hit && !same) {
          d.workTypeId = hit.id;
          d.version = hit.version;
        }
        return ok({
          ticket: {
            id: TICKET,
            number: "EG-133",
            work_type_id: d.workTypeId,
            work_type_version: d.version,
            updated_at: "2026-11-23T01:00:00.000Z",
          },
          changed: !same,
          message_id: same ? null : "0193c5a0-0000-7000-8000-00000000c4e2",
        });
      },
    },
  };
  api.on.ticket = () => {
    d.ticketReads++;
    const base = ticketOf(band) as unknown as { ticket: Record<string, unknown> } & Record<string, unknown>;
    return ok(
      withBand(band, {
        ...base,
        ticket: {
          ...base.ticket,
          scope_id: SCOPE,
          kind_id: TASK,
          work_type_id: d.workTypeId,
          work_type_version: d.version,
        },
      }),
    );
  };
  await page.route(API_RE, async (route: Route, req: Request) => {
    if (req.method() !== "PATCH" || new URL(req.url()).pathname !== `/api/v1/tickets/${TICKET}`) return route.fallback();
    d.patches.push({ body: req.postDataJSON() as Record<string, unknown>, key: req.headers()["idempotency-key"] });
    await d.gate;
    const r = await d.on.patch(req);
    await route.fulfill({ status: r.status, contentType: "application/json", body: JSON.stringify(r.body) });
  });
  return { api, d, c };
}

// ---------------------------------------------------------------- モックとの突き合わせの役（モック /dev/mock/f4 と本番で同じセレクタ・同じ部品）
//   候補は小窓を開いたときに読むので、下絵の 3 つは次のように読み替えて、モックにも本番にも在る役だけを比べる：
//     f4-wt-pick＝小窓（候補 2 件・最初が選ばれた形）の箱・題・探す欄・候補の数と幅・ボタン（欄の字は比べない：下絵は「選んでください（候補 2）」・本番は「選ぶ」）
//     f4-wt-auto＝小窓を開いて 1 件だけで選ばれている形を決めたあとの欄の名前（下絵の「自動で入りました」の注は本番に無い）
//     f4-wt-none＝入口を押して候補が 0 件だったあとの欄の注「使える型がまだありません。このまま作れます」
const TEXT = ["font-size", "font-weight", "color", "line-height", "texts"];
const CTRL = ["width", "height", "font-size", "color", "background-color", "border-top-color", "opacity", "texts"];
const mk = (rows: [string, string, string[]][]): FidelityPair[] =>
  rows.map(([role, sel, props]) => ({ name: role, role, canvas: sel, app: sel, props }));
export const WT_DIALOG_PAIRS: FidelityPair[] = mk([
  ["dialog", ".k-dialog", ["width", "background-color", "border-top-left-radius"]],
  ["title", ".k-dialog h2", TEXT],
  ["search", ".k-dialog input[name='pick_query']", ["width", "height", "border-top-color", "font-size"]],
  // 候補の行の数と幅だけ比べる（行の中の字は、モックの見本の「出どころ・使った回数」と口の答えの「説明」で違う・下絵の直し）
  ["item", ".k-f4-pick-item", ["width"]],
  ["btn", ".k-dialog button[data-variant]", CTRL],
]);
export const WT_NAME_PAIRS: FidelityPair[] = mk([["name", ".k-f4-wt-name", TEXT]]);
export const WT_NOTE_PAIRS: FidelityPair[] = mk([["note", ".k-f4-wt-note", TEXT]]);
