// K-1527 MCP の道具（M2・5 個）：探す・グループの全体・会社の人・自分の下書きを見る／残す（D-191.5・answer=ce184b1a0f0d）。
//   道具は今の口を中で呼ぶだけ。役割・権限・行の守り・上限・値の中身の確かめは口の入口（contract/op.ts）が決める。
//   入力の形（inputSchema）・識別子の整え（description の「uuid」）・プラン・記録・例外の文は土台 K-1516 の server.ts が全部の道具の前後で見る。
//   答えは K-1516 の toResult の形。住所は ctx.openLink だけ（PM14 の P3）。api が投げたらそのまま投げる（飲み込まない）。
import { randomUUID } from "node:crypto";
import { toResult } from "../gate.js";
import type { McpTool } from "../types.js";

type Input = Record<string, unknown>;
type Obj = Record<string, unknown>;

const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
/** 2xx で体が物ならその体、そうでなければ null（toResult にそのまま任せる） */
const okBody = (reply: { status: number; body: unknown }): Obj | null =>
  reply.status >= 200 && reply.status < 300 && isObj(reply.body) ? reply.body : null;
const str = (v: unknown): string | undefined => (typeof v === "string" ? v : undefined);

/** 渡された欄だけを字にして問い合わせにする（渡されなかった欄は入れない） */
function queryOf(entries: readonly (readonly [string, unknown])[]): Record<string, string> {
  return Object.fromEntries(
    entries
      .filter(([, v]) => v !== undefined && v !== null)
      .map(([k, v]) => [k, Array.isArray(v) ? v.map(String).join(",") : String(v)]),
  );
}

/** 本文の字 → 段落の木（1 行＝1 段落・空の行は中身の無い段落・\r\n は \n にそろえる） */
function textToDoc(text: string): { type: "doc"; content: Obj[] } {
  const content = text
    .replace(/\r\n/g, "\n")
    .split("\n")
    .map((line) =>
      line === "" ? { type: "paragraph" } : { type: "paragraph", content: [{ type: "text", text: line }] },
    );
  return { type: "doc", content };
}

const draftLink = (open: (path: string) => string, draftId: unknown): string =>
  open(`/tickets?new=1&draft=${encodeURIComponent(String(draftId))}`);

/** 下書き 1 件に open_url を足した新しい物 */
const withOpenUrl = (open: (path: string) => string, d: unknown): unknown =>
  isObj(d) ? { ...d, open_url: draftLink(open, d["draft_id"]) } : d;

const DRAFT_FIELDS = ["title", "scope_id", "kind_id", "assignee_member_id", "due_on"] as const;

/** 道具の入力 → 下書きの体の body（Kaname の作る面の DraftBody の形・渡された欄だけ） */
function draftBodyOf(input: Input): Obj {
  const fields = Object.fromEntries(DRAFT_FIELDS.filter((k) => input[k] !== undefined).map((k) => [k, input[k]]));
  const text = str(input["body_text"]);
  return text === undefined ? fields : { ...fields, body: { doc: textToDoc(text), edited: true, dismissed: true } };
}

const NEED_TITLE_OR_BODY = "題名か本文のどちらかを入れてください";
const DRAFT_USED_MESSAGE = "この下書きはもうチケットになっています。新しく残すときは draft_id を付けずに呼んでください";

export const tools: readonly McpTool[] = [
  {
    name: "search",
    title: "Kaname を探す",
    description:
      "チケット・決定・自分の会話・ナレッジを、呼んだ人が見られる物だけから探します（kinds で種類を絞り、limit で件数を決めます）。チケットの snippet は 1 行目が番号と段の名前です。本文だけで当たった時は、snippet の 2 行目に一致した所の前後の抜き書きが入ります。チケットは 番号 → 題名 → 本文の一致の順に並び、意味が近い物もその後ろに出ます（本人の PC がつながっている時だけ）。どちらで探したかは答えの meta.mode で分かります。lexical の時は、言葉の一致だけで探した結果です（意味の近さでは探せていません。言い換えた言葉でも探してください）。hybrid の時は意味の近いチケットも入っています。",
    readOnly: true,
    destructive: false,
    group: "view",
    card: null,
    inputSchema: {
      type: "object",
      properties: {
        q: { type: "string", description: "探す言葉" },
        kinds: {
          type: "array",
          description: "探す種類（無ければ全部）",
          items: { type: "string", enum: ["ticket", "decision", "conversation", "knowledge"] },
        },
        limit: { type: "integer", description: "種類ごとの件数の上限" },
      },
      required: ["q"],
      additionalProperties: false,
    },
    operationIds: ["search"],
    run: async (input, api, ctx) =>
      toResult(
        await api("search", {
          query: queryOf([
            ["q", input["q"]],
            ["kinds", input["kinds"]],
            ["limit", input["limit"]],
          ]),
        }),
        ctx.openLink("/"),
      ),
  },
  {
    name: "get_scope_overview",
    title: "グループの全体を見る",
    description: "グループのチケットの数（状態ごと）・節目・最近の動きを見ます。",
    readOnly: true,
    destructive: false,
    group: "view",
    card: "list",
    inputSchema: {
      type: "object",
      properties: {
        scope_id: { type: "string", description: "グループの id（uuid）" },
      },
      required: ["scope_id"],
      additionalProperties: false,
    },
    operationIds: ["getScopeOverview"],
    run: async (input, api, ctx) =>
      toResult(await api("getScopeOverview", { params: { id: String(input["scope_id"]) } }), ctx.openLink("/")),
  },
  {
    name: "list_members",
    title: "会社の人を見る",
    description:
      "会社の人の一覧を見ます（担当や渡す相手を選ぶため）。scope_id でグループの人に絞り、cursor で続きを読みます。",
    readOnly: true,
    destructive: false,
    group: "view",
    card: null,
    inputSchema: {
      type: "object",
      properties: {
        scope_id: { type: "string", description: "絞るグループの id（uuid）" },
        limit: { type: "integer", description: "1 回に返す人数" },
        cursor: { type: "string", description: "前の答えの meta.cursor（続きを読む）" },
      },
      additionalProperties: false,
    },
    operationIds: ["listMembers"],
    run: async (input, api, ctx) =>
      toResult(
        await api("listMembers", {
          query: queryOf([
            ["limit", input["limit"]],
            ["cursor", input["cursor"]],
            ["scope_id", input["scope_id"]],
          ]),
        }),
        ctx.openLink("/"),
      ),
  },
  {
    name: "list_my_ticket_drafts",
    title: "自分のチケットの下書きを見る",
    description:
      "自分が残したチケットの下書きを新しい順に見ます。open_url で Kaname の作る画面に開いて仕上げられます。",
    readOnly: true,
    destructive: false,
    group: "create",
    card: null,
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    operationIds: ["listMyTicketDrafts"],
    run: async (_input, api, ctx) => {
      const reply = await api("listMyTicketDrafts", {});
      const env = okBody(reply);
      const list = env?.["data"];
      if (env === null || !Array.isArray(list)) return toResult(reply, ctx.openLink("/"));
      const body = { ...env, data: list.map((d: unknown) => withOpenUrl(ctx.openLink, d)) };
      return toResult({ status: reply.status, body }, ctx.openLink("/"));
    },
  },
  {
    name: "save_ticket_draft",
    title: "チケットの下書きを残す",
    description:
      "チケットの下書きを残すだけで、チケットは作りません。仕上げて作るのは Kaname の画面（open_url）か create_ticket です。draft_id を付けるとその下書きを上書きします。",
    readOnly: false,
    destructive: false,
    group: "create",
    card: null,
    inputSchema: {
      type: "object",
      properties: {
        draft_id: { type: "string", description: "上書きする下書きの id（uuid）。無ければ新しく残す" },
        title: { type: "string", description: "題名" },
        body_text: { type: "string", description: "本文（1 行が 1 段落）" },
        scope_id: { type: "string", description: "グループの id（uuid）" },
        kind_id: { type: "string", description: "種別の id（uuid）" },
        assignee_member_id: { type: "string", description: "担当の人の id（uuid）" },
        due_on: { type: "string", description: "期日（YYYY-MM-DD）" },
      },
      additionalProperties: false,
    },
    operationIds: ["saveMyTicketDraft"],
    run: async (input, api, ctx) => {
      const web = ctx.openLink("/");
      const hasTitle = (str(input["title"]) ?? "").trim() !== "";
      const hasText = (str(input["body_text"]) ?? "").trim() !== "";
      if (!hasTitle && !hasText)
        return toResult({ status: 422, body: { code: "VALIDATION_ERROR", message: NEED_TITLE_OR_BODY } }, web);
      const draftId = str(input["draft_id"]) ?? randomUUID();
      const reply = await api("saveMyTicketDraft", { body: { draft_id: draftId, body: draftBodyOf(input) } });
      const env = okBody(reply);
      const saved = env?.["data"];
      if (env === null || !isObj(saved)) return toResult(reply, web);
      // 作るに使った下書き（app.ticket_drafts_used・K-60）は口が 201 と saved_at null で返す
      if (saved["saved_at"] === null)
        return toResult({ status: 409, body: { code: "DRAFT_USED", message: DRAFT_USED_MESSAGE } }, web);
      return toResult({ status: reply.status, body: { ...env, data: withOpenUrl(ctx.openLink, saved) } }, web);
    },
  },
];
