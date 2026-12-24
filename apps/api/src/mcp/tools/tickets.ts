// MCP の道具 M1（13 個）：チケット本体（一覧・1 本・作る・直す・本文・完了・消す・戻す・つながり 3・参照・添付）。K-1526・D-191.5・mcp-tools.md（answer=ce184b1a0f0d）。
//   中は契約の口（op）を api で呼ぶだけ（判定を道具の側に持たない）。答えは K-1516 の toResult のまま。
//   作る・直す・本文・完了・消すは既定で下書き（structuredContent.draft・書く口を呼ばない・D-191.11）。
//   押す＝同じ道具を draft.input＋direct: true＋draft_token（冪等の鍵）で呼ぶ。「そのまま作って」と言われた時だけ Claude が direct 真で呼ぶ。
//   道具が自分で断るのは draft_token の 2 つ（direct の無い合言葉・uuid の形でない合言葉）だけ。識別子の欄の形は K-1516 の checkInput（description の「uuid」が印）。
//   参照（list_ticket_references）と添付（add_ticket_attachment）は主の口が 501 で、K-1516 の tools/list が出さない（定義だけ・口ができた版で出す）。
import { randomUUID } from "node:crypto";
import { isUuid } from "@kaname/contracts";
import { toResult } from "../gate.js";
import type { McpTool } from "../types.js";

type Run = McpTool["run"];
type CallApi = Parameters<Run>[1];
type Ctx = Parameters<Run>[2];
type ToolResult = Awaited<ReturnType<Run>>;
type ApiCall = NonNullable<Parameters<CallApi>[1]>;
type ApiReply = Awaited<ReturnType<CallApi>>;
type Schema = McpTool["inputSchema"];
type Prop = Schema["properties"][string];
type Input = Record<string, unknown>;
type Json = Record<string, unknown>;

const DRAFT_TEXT = "下書きを作りました。カードで確かめて押してください";
const MSG = {
  readOnlyRole: "閲覧のみの役割では作れません。作れるようにするには、ワークスペースの管理者に役割を頼んでください",
  scopeClosed: "このグループには作れません。作れるグループを選んでください",
  noChange: "変わる所がありません",
  noEdit: "このチケットを直す権限がありません",
  noComplete: "このチケットは完了にできません",
  badToken: "入力を直してください：draft_token",
} as const;

// ── 入力の形の部品（JsonProp は type・enum・items・description だけ） ──
const str = (description: string): Prop => ({ type: "string", description });
const int = (description: string): Prop => ({ type: "integer", description });
const obj = (description: string): Prop => ({ type: "object", description });
const oneOf = (values: readonly string[], description: string): Prop => ({ type: "string", enum: values, description });
const id = (what: string): Prop => str(`${what}の id（uuid）`);
const schema = (properties: Record<string, Prop>, required: readonly string[] = []): Schema => ({
  type: "object",
  properties,
  required,
  additionalProperties: false,
});
const PUSH: Record<string, Prop> = {
  direct: {
    type: "boolean",
    description:
      "真なら下書きを出さずにすぐ書く。利用者に「そのまま」と言われた時か、確かめのカードで押された時だけ真にする",
  },
  draft_token: str("下書きの合言葉（下書きの draft.draft_token・uuid の形）。押す時に direct 真と一緒に送る"),
};
const PAGE: Record<string, Prop> = {
  cursor: str("続きの鍵（前の答えの meta.next_cursor）"),
  limit: int("1 回に返す数（1〜100）"),
};
const DATE = "日付（YYYY-MM-DD）";

// ── 口の答え・下書きの答え ──
const isOk = (r: ApiReply): boolean => r.status >= 200 && r.status < 300;
const dataOf = (r: ApiReply): Json => {
  const b = r.body as Json | null;
  return ((b && typeof b === "object" ? b["data"] : null) ?? {}) as Json;
};
const answer = (r: ApiReply, ctx: Ctx): ToolResult => toResult(r, ctx.openLink("")) as ToolResult;
const call = (api: CallApi, op: string, req: ApiCall, ctx: Ctx): Promise<ToolResult> =>
  api(op, req).then((r) => answer(r, ctx));
const params = (ticketId: unknown): Record<string, string> => ({ id: String(ticketId) });
/** 問い合わせの欄（値を字に・空の欄は送らない） */
function queryOf(input: Input, keys: readonly string[]): Record<string, string> {
  const q: Record<string, string> = {};
  for (const k of keys) {
    const v = input[k];
    if (v !== undefined && v !== null) q[k] = String(v);
  }
  return q;
}
function pick(input: Input, keys: readonly string[]): Input {
  return Object.fromEntries(keys.filter((k) => input[k] !== undefined).map((k) => [k, input[k]]));
}
function omit(input: Input, keys: readonly string[]): Input {
  return Object.fromEntries(Object.entries(input).filter(([k]) => !keys.includes(k)));
}
const idemOf = (token: string | null): Pick<ApiCall, "headers"> =>
  token ? { headers: { "idempotency-key": token } } : {};

/** 下書きの中身（tool・input・draft_token は draftOrApply が入れる） */
interface DraftPart {
  input?: Input;
  changes?: readonly { field: string; before: unknown; after: unknown }[];
  impact?: Json;
  can_apply: boolean;
  reason?: string;
}
type ReadStep = (input: Input, api: CallApi) => Promise<DraftPart | ApiReply>;
type ApplyStep = (input: Input, api: CallApi, token: string | null) => Promise<ApiReply>;
const isReply = (x: DraftPart | ApiReply): x is ApiReply => "status" in x;

function badToken(): ToolResult {
  return {
    content: [{ type: "text", text: MSG.badToken }],
    structuredContent: { status: 422, code: "VALIDATION_ERROR" },
    isError: true,
  } as ToolResult;
}
function draftResult(name: string, input: Input, part: DraftPart): ToolResult {
  const draft: Json = { tool: name, input: part.input ?? input };
  if (part.changes) draft["changes"] = part.changes;
  if (part.impact) draft["impact"] = part.impact;
  draft["can_apply"] = part.can_apply;
  if (part.reason) draft["reason"] = part.reason;
  draft["draft_token"] = randomUUID();
  return { content: [{ type: "text", text: DRAFT_TEXT }], structuredContent: { draft }, isError: false } as ToolResult;
}

/** 下書き／押すの分かれ道（D-191.11）。direct が真でなければ read（GET の口だけ）で下書き、真なら apply（主の書く口 1 つ）で書く */
async function draftOrApply(
  name: string,
  raw: Input,
  api: CallApi,
  ctx: Ctx,
  steps: { read?: ReadStep; apply: ApplyStep },
): Promise<ToolResult> {
  const direct = raw["direct"] === true;
  const token = raw["draft_token"];
  if (token !== undefined && (!direct || typeof token !== "string" || !isUuid(token))) return badToken();
  const input = omit(raw, ["direct", "draft_token"]);
  if (direct) return answer(await steps.apply(input, api, typeof token === "string" ? token : null), ctx);
  const part = steps.read ? await steps.read(input, api) : { can_apply: true };
  return isReply(part) ? answer(part, ctx) : draftResult(name, input, part);
}

// ── 作る：書けるグループ（listScopes の meta.writable）で押せるかを見る（answer=6f60569499fe） ──
const readCreate: ReadStep = async (input, api) => {
  const r = await api("listScopes", {});
  if (!isOk(r)) return r;
  const meta = ((r.body as Json | null)?.["meta"] ?? {}) as Json;
  const writable = Array.isArray(meta["writable"]) ? (meta["writable"] as unknown[]).map(String) : [];
  if (writable.length === 0) return { can_apply: false, reason: MSG.readOnlyRole };
  if (!writable.includes(String(input["scope_id"]))) return { can_apply: false, reason: MSG.scopeClosed };
  return { can_apply: true };
};

// ── 直す：今の値と比べて前 → 後（比べる欄と読む所は K-1526.md の表） ──
const PLAIN_FIELDS = [
  "title",
  "kind_id",
  "scope_id",
  "parent_ticket_id",
  "milestone_id",
  "priority",
  "estimate_minutes",
  "actual_minutes",
];
const DATE_FIELDS = ["due_on", "start_on"];
const day = (v: unknown): string | null => (typeof v === "string" && v ? v.slice(0, 10) : null);
const same = (a: unknown, b: unknown): boolean => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

function beforeOf(field: string, data: Json): unknown {
  const ticket = (data["ticket"] ?? {}) as Json;
  const stage = (data["stage"] ?? {}) as Json;
  if (PLAIN_FIELDS.includes(field)) return ticket[field] ?? null;
  if (DATE_FIELDS.includes(field)) return day(ticket[field]);
  if (field === "stage_id") return stage["id"] ?? null;
  if (field === "stage_key") return stage["key"] ?? null;
  return undefined;
}
function fieldChanges(sent: unknown, data: Json): { field: string; before: unknown; after: unknown }[] {
  const have = Array.isArray(data["fields"]) ? (data["fields"] as Json[]) : [];
  return Object.entries((sent ?? {}) as Json)
    .map(([key, after]) => ({
      field: `fields.${key}`,
      before: have.find((f) => f["id"] === key)?.["value"] ?? null,
      after,
    }))
    .filter((c) => !same(c.before, c.after));
}
function changesOf(input: Input, data: Json): { field: string; before: unknown; after: unknown }[] {
  const out: { field: string; before: unknown; after: unknown }[] = [];
  for (const [field, after] of Object.entries(input)) {
    if (field === "fields") {
      out.push(...fieldChanges(after, data));
      continue;
    }
    const before = beforeOf(field, data);
    if (before === undefined) continue; // 比べない欄（理由・保留の字・expected_*・ticket_id）
    const now = DATE_FIELDS.includes(field) ? day(after) : after;
    if (!same(before, now)) out.push({ field, before, after });
  }
  return out;
}
const readUpdate: ReadStep = async (input, api) => {
  const r = await api("getTicket", { params: params(input["ticket_id"]) });
  if (!isOk(r)) return r;
  const data = dataOf(r);
  const ticket = (data["ticket"] ?? {}) as Json;
  const next: Input = { ...input };
  if ("due_on" in input) next["expected_due_on"] = day(ticket["due_on"]);
  if ("start_on" in input) next["expected_start_on"] = day(ticket["start_on"]);
  const changes = changesOf(input, data);
  const can = (data["can"] ?? {}) as Json;
  if (can["actual"] !== true) return { input: next, changes, can_apply: false, reason: MSG.noEdit };
  if (changes.length === 0) return { input: next, changes, can_apply: false, reason: MSG.noChange };
  return { input: next, changes, can_apply: true };
};

const readComplete: ReadStep = async (input, api) => {
  const r = await api("getTicket", { params: params(input["ticket_id"]) });
  if (!isOk(r)) return r;
  const can = (dataOf(r)["can"] ?? {}) as Json;
  return can["complete"] === true ? { can_apply: true } : { can_apply: false, reason: MSG.noComplete };
};

const readDelete: ReadStep = async (input, api) => {
  const r = await api("previewTicketDelete", { params: params(input["ticket_id"]) });
  return isOk(r) ? { impact: dataOf(r), can_apply: true } : r;
};

// ── 入力の形 ──
const LIST_INPUT = schema({
  view: oneOf(["mine", "all"], "mine＝自分に関わる物（既定）・all＝見える物全部"),
  q: str("題名か番号（EG-12 など）で探す字（100 字まで）"),
  scope_id: id("グループ"),
  kind_id: id("種別"),
  stage_id: id("段"),
  assignee_id: id("担当の人（メンバー）"),
  done: oneOf(["true", "false"], "true＝完了だけ・false＝終わっていない物だけ"),
  due_from: str(`期限がこの日以降（${DATE}）`),
  due_to: str(`期限がこの日以前（${DATE}）`),
  overdue: oneOf(["true", "false"], "true＝期限を過ぎた物だけ"),
  ...PAGE,
  // 口の並びには due_on_desc（期限の新しい順・K-1592）も在るが、MCP には出さない：ガントが上限に届かない分を完了で埋める読みのための並びで、
  //   AI の読みは前からの 4 つのまま（足すなら MCP の道具の版と説明を一緒に直す）
  sort: oneOf(["due_on", "start_on", "updated_at", "created_at"], "並び（既定は view ごと）"),
});
const TICKET_ONLY = schema({ ticket_id: id("チケット") }, ["ticket_id"]);
const CREATE_INPUT = schema(
  {
    scope_id: id("作るグループ"),
    kind_id: id("種別"),
    title: str("題名"),
    assignee_member_id: id("担当の人（メンバー）"),
    due_on: str(`期限（${DATE}）`),
    start_on: str(`開始日（${DATE}）`),
    priority: str("優先度の key（high・mid・low など）"),
    priority_reason: str("優先度の理由（理由が要る段の時）"),
    parent_ticket_id: id("親のチケット"),
    estimate_minutes: int("見込みの時間（分）"),
    milestone_id: id("マイルストーン"),
    stage_id: id("最初の段"),
    notify_member_ids: {
      type: "array",
      items: id("知らせる人（メンバー）"),
      description: "知らせる人の id（uuid）の並び",
    },
    body: obj("本文（文書の形）"),
    fields: obj("追加項目（追加項目の id → 値）"),
    specs: { type: "array", items: str("試験の項目"), description: "試験の項目の字の並び" },
    ...PUSH,
  },
  ["scope_id", "kind_id", "title", "assignee_member_id", "due_on"],
);
const UPDATE_INPUT = schema(
  {
    ticket_id: id("直すチケット"),
    title: str("題名"),
    kind_id: id("種別"),
    scope_id: id("グループ"),
    stage_id: id("段"),
    stage_key: str("段の key（doing・done など）"),
    parent_ticket_id: id("親のチケット"),
    milestone_id: id("マイルストーン"),
    priority: str("優先度の key"),
    priority_reason: str("優先度の理由"),
    estimate_minutes: int("見込みの時間（分）"),
    actual_minutes: int("かかった時間（分）"),
    due_on: str(`期限（${DATE}）`),
    start_on: str(`開始日（${DATE}）`),
    due_reason: str("期限・開始日を変える理由"),
    hold_reason: str("保留の理由"),
    resume_condition: str("保留を解く条件"),
    fields: obj("追加項目（追加項目の id → 値）"),
    expected_due_on: str(`下書きで読んだ期限（${DATE}・下書きが入れる）`),
    expected_start_on: str(`下書きで読んだ開始日（${DATE}・下書きが入れる）`),
    ...PUSH,
  },
  ["ticket_id"],
);
const BODY_INPUT = schema(
  {
    ticket_id: id("チケット"),
    version: int("今の本文の版（get_ticket の body.version）"),
    doc: obj("新しい本文（文書の形）"),
    ...PUSH,
  },
  ["ticket_id", "version", "doc"],
);
const COMPLETE_INPUT = schema({ ticket_id: id("完了にするチケット"), ...PUSH }, ["ticket_id"]);
const DELETE_INPUT = schema(
  {
    ticket_id: id("消すチケット"),
    children: oneOf(
      ["move", "cascade", "detach"],
      "子の扱い：move＝別の親へ移す・cascade＝一緒に消す・detach＝親を外す",
    ),
    parent_id: id("子の移し先（children が move の時）のチケット"),
    reason: str("消す理由（400 字まで）"),
    ...PUSH,
  },
  ["ticket_id"],
);
const LINKS_INPUT = schema({ ticket_id: id("チケット"), ...PAGE }, ["ticket_id"]);
const LINK_CREATE_INPUT = schema(
  {
    ticket_id: id("つなぐ元のチケット"),
    other_ticket_id: id("つなぐ相手のチケット"),
    kind: oneOf(["related", "derived_from"], "related＝関連・derived_from＝ここから生まれた"),
  },
  ["ticket_id", "other_ticket_id", "kind"],
);
const ATTACH_INPUT = schema(
  {
    ticket_id: id("チケット"),
    name: str("ファイルの名前"),
    mime: str("ファイルの種類（MIME）"),
    content_base64: str("ファイルの中身（base64）"),
  },
  ["ticket_id", "name", "mime", "content_base64"],
);
const UPDATE_KEYS = Object.keys(UPDATE_INPUT.properties).filter(
  (k) => !["ticket_id", "direct", "draft_token"].includes(k),
);

export const tools: readonly McpTool[] = [
  {
    name: "list_tickets",
    title: "チケットの一覧を読む",
    description:
      "Kaname のチケットの一覧を読む（見える物だけ）。担当・段・期限・完了で絞れる。続きは meta.next_cursor を cursor に渡す",
    operationIds: ["listTickets"],
    readOnly: true,
    destructive: false,
    group: "view",
    card: "list",
    inputSchema: LIST_INPUT,
    run: (input, api, ctx) =>
      call(api, "listTickets", { query: queryOf(input, Object.keys(LIST_INPUT.properties)) }, ctx),
  },
  {
    name: "get_ticket",
    title: "チケット 1 本を読む",
    description: "Kaname のチケット 1 本の中身（題名・番号・段・担当・期限・本文・項目・できること）を読む",
    operationIds: ["getTicket"],
    readOnly: true,
    destructive: false,
    group: "view",
    card: "ticket",
    inputSchema: TICKET_ONLY,
    run: (input, api, ctx) => call(api, "getTicket", { params: params(input["ticket_id"]) }, ctx),
  },
  {
    name: "create_ticket",
    title: "チケットを作る",
    description:
      "Kaname にチケットを作る。既定は下書き（書かない）を返し、利用者が確かめのカードで押すと作る。利用者に「そのまま作って」と言われた時だけ direct を真にする",
    operationIds: ["createTicket", "createTicketImport", "getTicketImport", "commitTicketImport", "listScopes"],
    readOnly: false,
    destructive: false,
    group: "create",
    card: "confirm",
    inputSchema: CREATE_INPUT,
    run: (input, api, ctx) =>
      draftOrApply("create_ticket", input, api, ctx, {
        read: readCreate,
        apply: (body, a, token) => a("createTicket", { body, ...idemOf(token) }),
      }),
  },
  {
    name: "update_ticket",
    title: "チケットの項目を直す",
    description:
      "Kaname のチケットの題名・期限・段・優先度などを直す。既定は下書き（今の値と直した後の値）を返し、確かめのカードで押すと書く。「そのまま直して」と言われた時だけ direct を真にする。担当を変える時はこの道具でなく渡す道具を使う",
    operationIds: ["updateTicket", "bulkUpdateTickets", "previewTicketKindChange", "getTicket"],
    readOnly: false,
    destructive: false,
    group: "update",
    card: "confirm",
    inputSchema: UPDATE_INPUT,
    run: (input, api, ctx) =>
      draftOrApply("update_ticket", input, api, ctx, {
        read: readUpdate,
        apply: (body, a) => a("updateTicket", { params: params(body["ticket_id"]), body: pick(body, UPDATE_KEYS) }),
      }),
  },
  {
    name: "update_ticket_body",
    title: "チケットの本文を書く",
    description:
      "Kaname のチケットの本文を書き替える（version は get_ticket で読んだ今の版）。既定は下書きを返し、確かめのカードで押すと書く。「そのまま書いて」と言われた時だけ direct を真にする",
    operationIds: ["updateTicketBody"],
    readOnly: false,
    destructive: false,
    group: "update",
    card: "confirm",
    inputSchema: BODY_INPUT,
    run: (input, api, ctx) =>
      draftOrApply("update_ticket_body", input, api, ctx, {
        apply: (body, a) =>
          a("updateTicketBody", { params: params(body["ticket_id"]), body: pick(body, ["version", "doc"]) }),
      }),
  },
  {
    name: "complete_ticket",
    title: "チケットを完了にする",
    description:
      "Kaname のチケットを完了にする。既定は下書きを返し、確かめのカードで押すと完了にする。「そのまま完了にして」と言われた時だけ direct を真にする",
    operationIds: ["completeTicket", "getTicket"],
    readOnly: false,
    destructive: false,
    group: "update",
    card: "confirm",
    inputSchema: COMPLETE_INPUT,
    run: (input, api, ctx) =>
      draftOrApply("complete_ticket", input, api, ctx, {
        read: readComplete,
        apply: (body, a, token) =>
          a("completeTicket", {
            params: params(body["ticket_id"]),
            body: { conditions_confirmed: true },
            ...idemOf(token),
          }),
      }),
  },
  {
    name: "delete_ticket",
    title: "チケットを消す",
    description:
      "Kaname のチケットを消す（戻せる期限までは restore_ticket で戻せる）。消すのは必ず確かめのカードで利用者が押す：既定は下書き（一緒に起きること）を返す。「そのまま消して」と言われた時だけ direct を真にする",
    operationIds: ["deleteTicket", "previewTicketDelete"],
    readOnly: false,
    destructive: true,
    group: "update",
    card: "confirm",
    inputSchema: DELETE_INPUT,
    run: (input, api, ctx) =>
      draftOrApply("delete_ticket", input, api, ctx, {
        read: readDelete,
        apply: (body, a) =>
          a("deleteTicket", {
            params: params(body["ticket_id"]),
            query: queryOf(body, ["children", "parent_id", "reason"]),
          }),
      }),
  },
  {
    name: "restore_ticket",
    title: "消したチケットを戻す",
    description: "消した Kaname のチケットを戻す（戻せる期限の内だけ）",
    operationIds: ["restoreTicket"],
    readOnly: false,
    destructive: false,
    group: "update",
    card: null,
    inputSchema: TICKET_ONLY,
    run: (input, api, ctx) => call(api, "restoreTicket", { params: params(input["ticket_id"]), body: {} }, ctx),
  },
  {
    name: "list_ticket_links",
    title: "チケットのつながりを読む",
    description: "Kaname のチケットにつながったチケット（関連・ここから生まれた）を読む",
    operationIds: ["listTicketLinks"],
    readOnly: true,
    destructive: false,
    group: "view",
    card: null,
    inputSchema: LINKS_INPUT,
    run: (input, api, ctx) =>
      call(
        api,
        "listTicketLinks",
        { params: params(input["ticket_id"]), query: queryOf(input, ["cursor", "limit"]) },
        ctx,
      ),
  },
  {
    name: "create_ticket_link",
    title: "チケットをつなぐ",
    description: "Kaname のチケット 2 本をつなぐ（related＝関連・derived_from＝ここから生まれた）",
    operationIds: ["createTicketLink"],
    readOnly: false,
    destructive: false,
    group: "update",
    card: null,
    inputSchema: LINK_CREATE_INPUT,
    run: (input, api, ctx) =>
      call(
        api,
        "createTicketLink",
        { params: params(input["ticket_id"]), body: pick(input, ["other_ticket_id", "kind"]) },
        ctx,
      ),
  },
  {
    name: "delete_ticket_link",
    title: "チケットのつながりを外す",
    description: "Kaname のチケットのつながりを外す（link_id は list_ticket_links の id）",
    operationIds: ["deleteTicketLink"],
    readOnly: false,
    destructive: true,
    group: "update",
    card: null,
    inputSchema: schema({ link_id: id("外すつながり") }, ["link_id"]),
    run: (input, api, ctx) => call(api, "deleteTicketLink", { params: { id: String(input["link_id"]) } }, ctx),
  },
  {
    name: "list_ticket_references",
    title: "チケットが参照している物を読む",
    description: "Kaname のチケットが参照している物（知識・記録など）を読む",
    operationIds: ["listTicketReferences"],
    readOnly: true,
    destructive: false,
    group: "view",
    card: null,
    inputSchema: LINKS_INPUT,
    run: (input, api, ctx) =>
      call(
        api,
        "listTicketReferences",
        { params: params(input["ticket_id"]), query: queryOf(input, ["cursor", "limit"]) },
        ctx,
      ),
  },
  {
    name: "add_ticket_attachment",
    title: "チケットにファイルを付ける",
    description: "Kaname のチケットにファイルを付ける（中身は base64）",
    operationIds: ["createTicketAttachment"],
    readOnly: false,
    destructive: false,
    group: "update",
    card: null,
    inputSchema: ATTACH_INPUT,
    run: (input, api, ctx) =>
      call(
        api,
        "createTicketAttachment",
        { params: params(input["ticket_id"]), body: pick(input, ["name", "mime", "content_base64"]) },
        ctx,
      ),
  },
];
