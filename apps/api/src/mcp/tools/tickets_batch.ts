// MCP の道具（2 個）：チケットを何件かまとめて作る・直す（create_tickets・update_tickets）。K-1608。
//   訳：MCP Apps のカードは、カードを持つ道具の呼び 1 回につき 1 枚。1 本の道具を本数ぶん呼ぶと確かめのカードが本数ぶん出るので、
//     何件かを 1 回の呼びで下書きにし、カード 1 枚で確かめて 1 回押す。
//   中は 1 本の道具（tickets.ts）と同じ口を 1 本ずつ呼ぶだけ（新しい口・契約の変更は無い・判定を道具の側に持たない）。
//     本文の形（K-1600 の withCreateBody）・開始日（K-1605：送らなければ口が登録日を入れる）・読んだ印（K-1606 の expected_*）・
//     全部許可のつなぎ（K-1601：server.ts が direct 真を足す）は 1 本の道具と同じ動き。部品は tickets.ts の物を使い、写しを持たない。
//   入力：items（1〜20 個・1 個は 1 本の道具の入力から direct・draft_token を除いた形）＋ direct ＋ draft_token。
//     items の中の形は K-1516 の checkInput が見ない（入れ子の欄の形を持てない）ので、ここで同じ関数（checkInput・normalizeIds）を 1 個ずつ当てる。
//     外れたら口を呼ばずに 422（何行目のどの欄か）。
//   下書き：draft = { tool, input: { items: [{ row, …1 本ぶん }] }, rows: [{ row, title, …, can_apply, reason? }], labels, can_apply, reason?, draft_token }。
//     row は元の並びの番号（1 から）。押せない行が 1 つでも在れば全部を押せない（下絵の A 案）。
//   押す：行を順に 1 本ずつ書き、失敗しても続ける。答えは data = { updated: [{ row, id, number, title }], skipped: [{ row, title, status, code, reason }] }。
//     isError は 1 本もできなかった時だけ真（その時も structuredContent.data に行ごとの訳を入れる）。
//     作るの冪等の鍵は「合言葉:行の番号」（押し直し・できなかった行だけの送り直しで二重に作らない）。
import { isUuid } from "@kaname/contracts";
import { checkInput, normalizeIds } from "../gate.js";
import { withCreateBody } from "../ticket-body.js";
import { CREATE_LABEL_FIELDS, labelsFor, wantedOf } from "../ticket-labels.js";
import type { ApiReply, CallApi, JsonProp, JsonSchema, McpTool, ToolContext, ToolResult } from "../types.js";
import {
  CREATE_INPUT,
  MSG,
  PUSH,
  UPDATE_INPUT,
  UPDATE_KEYS,
  answer,
  badToken,
  createVerdict,
  dataOf,
  draftResult,
  idemOf,
  isOk,
  isReply,
  params,
  pick,
  readUpdateCore,
  unreadMarks,
  wantedOfChanges,
  type DraftPart,
} from "./tickets.js";

type Input = Record<string, unknown>;
type Json = Record<string, unknown>;

/** 1 回に受ける数の上限。直すの下書きは 1 行ごとに getTicket 1 回（120 回／分）・押すと 1 行ごとに書く口 1 回（60 回／分）に当たらない数 */
export const MAX_ITEMS = 20;

const TEXT = {
  notList: "items（並びで入れてください）",
  empty: "items（1 件以上を入れてください）",
  tooMany: `items（${MAX_ITEMS} 件までに分けてください）`,
  notObject: "物で入れてください",
  badId: "uuid の形で入れてください",
  badRow: `row（1〜${MAX_ITEMS} の整数）`,
  sameRow: "row（同じ番号が 2 回）",
  sameTicket: "ticket_id（同じチケットが 2 回）",
  noneDone: "1 件もできませんでした",
} as const;
const lineOf = (n: number, what: string): string => `${n} 行目 ${what}`;

const isObj = (v: unknown): v is Input => typeof v === "object" && v !== null && !Array.isArray(v);

// ── 入力の形 ──
const ROW: JsonProp = {
  type: "integer",
  description: "行の番号（下書きが入れる。できなかった行だけを送り直す時も同じ番号のまま送る）",
};
const PUSH_KEYS = Object.keys(PUSH);
/** 1 個ぶんの形：1 本の道具の入力から direct・draft_token を除き、行の番号 row を足す */
const itemSchema = (base: JsonSchema): JsonSchema => ({
  type: "object",
  properties: {
    ...Object.fromEntries(Object.entries(base.properties).filter(([k]) => !PUSH_KEYS.includes(k))),
    row: ROW,
  },
  required: base.required ?? [],
  additionalProperties: false,
});
const CREATE_ITEM = itemSchema(CREATE_INPUT);
const UPDATE_ITEM = itemSchema(UPDATE_INPUT);
/** 道具の入力。items の説明に識別子の印の字を書かない（書くと K-1516 の normalizeIds が並びの中身を識別子の字として確かめる） */
const batchSchema = (about: string): JsonSchema => ({
  type: "object",
  properties: {
    items: {
      type: "array",
      items: { type: "object", description: "チケット 1 本ぶんの入力" },
      description: about,
    },
    ...PUSH,
  },
  required: ["items"],
  additionalProperties: false,
});

// ── 境界の確かめ（口を呼ぶ前） ──
interface Row {
  /** 元の並びの番号（1 から） */
  row: number;
  /** 1 本ぶんの入力（row を除く・識別子は小文字にそろえた後） */
  input: Input;
}
function invalid(errors: readonly string[], tail = ""): ToolResult {
  return {
    content: [{ type: "text", text: `${MSG.fixInput}：${errors.join("、")}${tail}` }],
    structuredContent: { status: 422, code: "VALIDATION_ERROR" },
    isError: true,
  };
}
/** 1 個を確かめて行にする。誤りは「n 行目 欄（訳）」の並び */
function readItem(item: unknown, n: number, schema: JsonSchema): { row: Row } | { errors: string[] } {
  if (!isObj(item)) return { errors: [lineOf(n, TEXT.notObject)] };
  const errs = checkInput(schema, item);
  if (errs.length) return { errors: errs.map((e) => lineOf(n, e)) };
  const ids = normalizeIds(schema, item);
  if (!ids.ok) return { errors: ids.fields.map((f) => lineOf(n, `${f}（${TEXT.badId}）`)) };
  const { row, ...input } = ids.input;
  if (row !== undefined && row !== null && (typeof row !== "number" || row < 1 || row > MAX_ITEMS))
    return { errors: [lineOf(n, TEXT.badRow)] };
  return { row: { row: typeof row === "number" ? row : n, input } };
}
/** items → 行の並び。件数・1 個ずつの形・行の番号の重なり（直すは同じチケットの重なりも）を見る */
function readRows(items: unknown, schema: JsonSchema, uniqueTicket: boolean): { rows: Row[] } | { errors: string[] } {
  if (!Array.isArray(items)) return { errors: [TEXT.notList] };
  if (items.length === 0) return { errors: [TEXT.empty] };
  if (items.length > MAX_ITEMS) return { errors: [TEXT.tooMany] };
  const read = items.map((item, i) => readItem(item, i + 1, schema));
  const errors = read.flatMap((r) => ("errors" in r ? r.errors : []));
  if (errors.length) return { errors };
  const rows = read.flatMap((r) => ("row" in r ? [r.row] : []));
  const twice = <T>(values: readonly T[]): boolean => new Set(values).size !== values.length;
  if (twice(rows.map((r) => r.row))) return { errors: [TEXT.sameRow] };
  if (uniqueTicket) {
    const seen = new Set<string>();
    for (const [i, r] of rows.entries()) {
      const id = String(r.input["ticket_id"]);
      if (seen.has(id)) return { errors: [lineOf(i + 1, TEXT.sameTicket)] };
      seen.add(id);
    }
  }
  return { rows };
}
/** 下書き／押すの分かれ道（1 本の道具の draftOrApply と同じ決まり）。合言葉が決まりに合わなければ null */
function pushOf(raw: Input): { direct: boolean; token: string | null } | null {
  const direct = raw["direct"] === true;
  const token = raw["draft_token"];
  if (token === undefined) return { direct, token: null };
  if (!direct || typeof token !== "string" || !isUuid(token)) return null;
  return { direct, token };
}

// ── 答えの部品 ──
const textOf = (r: ToolResult): string => r.content[0]?.text ?? "";
const itemsOf = (rows: readonly Row[]): Json[] => rows.map((r) => ({ row: r.row, ...r.input }));
/** 全部の行を押せるか。押せない行が 1 つでも在れば全部を押せない（訳は、全部の行が同じ訳ならその訳・違えば行の数） */
function verdictOf(rows: readonly Json[], verb: string): { can_apply: boolean; reason?: string } {
  const blocked = rows.filter((r) => r["can_apply"] !== true);
  if (blocked.length === 0) return { can_apply: true };
  const reasons = new Set(blocked.map((r) => String(r["reason"] ?? "")));
  const [only] = [...reasons];
  if (blocked.length === rows.length && reasons.size === 1 && only) return { can_apply: false, reason: only };
  return {
    can_apply: false,
    reason: `${verb}ない行が ${blocked.length} 件あります。その行を外すよう会話で Claude に伝えてください`,
  };
}

/** 行を順に 1 本ずつ書く（失敗しても続ける）。できた行とできなかった行（訳つき）に分けて返す */
async function applyRows(
  rows: readonly Row[],
  write: (r: Row) => Promise<ApiReply>,
  ctx: ToolContext,
): Promise<ToolResult> {
  const updated: Json[] = [];
  const skipped: Json[] = [];
  for (const r of rows) {
    const reply = await write(r);
    const title = r.input["title"] ?? null;
    if (isOk(reply)) {
      const data = dataOf(reply);
      const t = isObj(data["ticket"]) ? data["ticket"] : data;
      updated.push({
        row: r.row,
        id: t["id"] ?? r.input["ticket_id"] ?? null,
        number: t["number"] ?? null,
        title: t["title"] ?? title,
      });
    } else {
      const refused = answer(reply, ctx);
      skipped.push({
        row: r.row,
        title,
        status: reply.status,
        code: refused.structuredContent?.["code"] ?? null,
        reason: textOf(refused),
      });
    }
  }
  if (updated.length > 0) return answer({ status: 200, body: { data: { updated, skipped } } }, ctx);
  const first = skipped[0]!;
  return {
    content: [
      {
        type: "text",
        text: `${TEXT.noneDone}：${skipped.map((s) => lineOf(Number(s["row"]), String(s["reason"]))).join("、")}`,
      },
    ],
    structuredContent: { status: first["status"], code: first["code"], data: { updated, skipped } },
    isError: true,
  };
}

// ── まとめて作る ──
async function draftCreate(rows: readonly Row[], api: CallApi, ctx: ToolContext): Promise<ToolResult> {
  const scopes = await api("listScopes", {});
  if (!isOk(scopes)) return answer(scopes, ctx);
  const wanted = rows.flatMap((r) => wantedOf(r.input, CREATE_LABEL_FIELDS));
  const labels = await labelsFor(api, wanted, { listScopes: scopes });
  const out = rows.map((r) => ({ row: r.row, title: r.input["title"] ?? null, ...createVerdict(r.input, scopes) }));
  const part = { input: { items: itemsOf(rows) }, rows: out, labels, ...verdictOf(out, "作れ") };
  return draftResult("create_tickets", {}, part);
}
async function runCreate(raw: Input, api: CallApi, ctx: ToolContext): Promise<ToolResult> {
  const push = pushOf(raw);
  if (push === null) return badToken();
  const read = readRows(raw["items"], CREATE_ITEM, false);
  if ("errors" in read) return invalid(read.errors);
  const rows = read.rows.map((r) => ({ row: r.row, input: withCreateBody(r.input) }));
  if (!push.direct) return draftCreate(rows, api, ctx);
  const keyOf = (r: Row) => idemOf(push.token === null ? null : `${push.token}:${r.row}`);
  return applyRows(rows, (r) => api("createTicket", { body: r.input, ...keyOf(r) }), ctx);
}

// ── まとめて直す ──
/** 読めなかった行（見えない・無い）は、その行だけ押せない行にする（訳は口の断りの字） */
function updateRow(r: Row, part: DraftPart | ApiReply, ctx: ToolContext): Json {
  const head = { row: r.row, ticket_id: r.input["ticket_id"] };
  if (isReply(part))
    return { ...head, number: null, title: null, changes: [], can_apply: false, reason: textOf(answer(part, ctx)) };
  return {
    ...head,
    number: part.ticket?.["number"] ?? null,
    title: part.ticket?.["title"] ?? null,
    changes: part.changes ?? [],
    can_apply: part.can_apply,
    ...(part.reason ? { reason: part.reason } : {}),
  };
}
async function draftUpdate(rows: readonly Row[], api: CallApi, ctx: ToolContext): Promise<ToolResult> {
  const parts: (DraftPart | ApiReply)[] = [];
  for (const r of rows) parts.push(await readUpdateCore(r.input, api));
  const first = parts[0]!;
  // 全部の行が読めなかった時（ログインが切れた・混み合いなど）は、口の断りをそのまま返す
  if (isReply(first) && parts.every(isReply)) return answer(first, ctx);
  const read = rows.map((r, i) => ({ r, part: parts[i]! }));
  const out = read.map(({ r, part }) => updateRow(r, part, ctx));
  const next = read.map(({ r, part }) => ({ row: r.row, input: isReply(part) ? r.input : (part.input ?? r.input) }));
  const wanted = parts.flatMap((p) => (isReply(p) ? [] : wantedOfChanges(p.changes)));
  const labels = await labelsFor(api, wanted);
  const draft = { input: { items: itemsOf(next) }, rows: out, labels, ...verdictOf(out, "直せ") };
  return draftResult("update_tickets", {}, draft);
}
async function runUpdate(raw: Input, api: CallApi, ctx: ToolContext): Promise<ToolResult> {
  const push = pushOf(raw);
  if (push === null) return badToken();
  const read = readRows(raw["items"], UPDATE_ITEM, true);
  if ("errors" in read) return invalid(read.errors);
  if (!push.direct) return draftUpdate(read.rows, api, ctx);
  // K-1606：期限・開始日を直す行に読んだ印が無ければ、1 本も書かずに断る
  const unread = read.rows.flatMap((r) => unreadMarks({ ...r.input, direct: true }).map((mark) => lineOf(r.row, mark)));
  if (unread.length) return invalid(unread, `（${MSG.readFirst}）`);
  return applyRows(
    read.rows,
    (r) => api("updateTicket", { params: params(r.input["ticket_id"]), body: pick(r.input, UPDATE_KEYS) }),
    ctx,
  );
}

const ONCE = "何本かを扱う時は、この道具を 1 回だけ呼ぶ（1 本の道具を本数ぶん呼ぶと、確かめのカードが本数ぶん出る）。";
const RESULT =
  "押した後の答えは data.updated（できた行）と data.skipped（できなかった行と訳）。一部だけできなかった時は、できなかった行だけを同じ row のまま送り直す。";

export const tools: readonly McpTool[] = [
  {
    name: "create_tickets",
    title: "チケットをまとめて作る",
    description:
      `Kaname にチケットを 2 本以上まとめて作る（1 回 ${MAX_ITEMS} 件まで）。${ONCE}` +
      "既定は下書き（書かない）を返し、利用者が確かめのカード 1 枚で行の一覧を確かめて押すと全部を作る。利用者に「そのまま作って」と言われた時だけ direct を真にする。" +
      "items の 1 個は create_ticket の入力と同じ欄（scope_id・kind_id・title・assignee_member_id・due_on が要る。本文 body の形も同じ。direct・draft_token は入れない）。" +
      RESULT,
    operationIds: ["createTicket", "listScopes", "listMembers"],
    readOnly: false,
    destructive: false,
    group: "create",
    card: "confirm",
    inputSchema: batchSchema(`作るチケットの並び（1〜${MAX_ITEMS} 個）。1 個は create_ticket の入力と同じ欄の物`),
    run: (input, api, ctx) => runCreate(input, api, ctx),
  },
  {
    name: "update_tickets",
    title: "チケットをまとめて直す",
    description:
      `Kaname のチケットを 2 本以上まとめて直す（1 回 ${MAX_ITEMS} 件まで・同じチケットは 1 回だけ）。${ONCE}` +
      "既定は下書き（行ごとの今の値と直した後の値）を返し、利用者が確かめのカード 1 枚で確かめて押すと全部を書く。「そのまま直して」と言われた時だけ direct を真にする" +
      "（期限・開始日を direct で直す行は、下書きか get_ticket で読んだ今の値を expected_due_on・expected_start_on に入れる。無い行が 1 つでも在れば 1 本も書かずに断る）。" +
      "items の 1 個は update_ticket の入力と同じ欄（ticket_id が要る。direct・draft_token は入れない）。担当を変える時はこの道具でなく渡す道具を使う。" +
      RESULT,
    operationIds: [
      "updateTicket",
      "getTicket",
      "listScopes",
      "listTicketKinds",
      "listTicketStages",
      "listTicketPriorities",
      "listTicketMilestones",
    ],
    readOnly: false,
    destructive: false,
    group: "update",
    card: "confirm",
    inputSchema: batchSchema(`直すチケットの並び（1〜${MAX_ITEMS} 個）。1 個は update_ticket の入力と同じ欄の物`),
    run: (input, api, ctx) => runUpdate(input, api, ctx),
  },
];
