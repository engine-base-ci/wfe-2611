// K-1534「MCP の道具（M9・21 個）：ナレッジ」。どの道具も契約の口を 1 つ中で呼ぶだけ（判定・DB・外への送りを持たない・D-191.5）。
//   まとまりは全部 knowledge（知識）・カードは無し。ナレッジの承認 3 口と帯を消す口は道具にしない（answer=ce184b1a0f0d ①）。
//   識別子の欄の表記ゆらぎは土台 K-1516 の checkInput（description の「uuid」が印・P5・P13）。住所は ctx.openLink("/") だけ（P3）。
import type { McpTool } from "../types.js";
import { toResult } from "../gate.js";

// 土台の型は McpTool から引く（土台の名前の外に頼らない）
type Run = McpTool["run"];
type Input = Parameters<Run>[0];
type CallApi = Parameters<Run>[1];
type ToolContext = Parameters<Run>[2];
type ToolResult = Awaited<ReturnType<Run>>;
type JsonProp = McpTool["inputSchema"]["properties"][string];
/** 道の値に写す入力の欄（入力の欄名 → 契約の道の :名前） */
type PathMap = Readonly<Record<string, string>>;
/** 残りの欄の送り方：GET は問い合わせ・ほかは体。"body!" は残りが無くても体 {} を付ける・"none" は体を付けない */
type Rest = "query" | "body" | "body!" | "none";

/** 入力を道の値・問い合わせ・体に分け、口を 1 回呼び、口の答えを道具の答えに写す（呼び直さない・答えを直さない） */
const callOne = async (
  op: string,
  input: Input,
  api: CallApi,
  ctx: ToolContext,
  path: PathMap,
  rest: Rest,
): Promise<ToolResult> => {
  const params: Record<string, string> = {};
  const others: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(input)) {
    if (v === undefined) continue;
    const p = path[k];
    if (p !== undefined) params[p] = String(v);
    else others[k] = v;
  }
  const query: Record<string, string> = {};
  if (rest === "query") for (const [k, v] of Object.entries(others)) query[k] = String(v);
  const hasBody = rest === "body!" || (rest === "body" && Object.keys(others).length > 0);
  const reply = await api(op, {
    ...(Object.keys(params).length > 0 ? { params } : {}),
    ...(Object.keys(query).length > 0 ? { query } : {}),
    ...(hasBody ? { body: others } : {}),
  });
  return toResult(reply, ctx.openLink("/"));
};

const PAGE: PathMap = { page_id: "id" };
const FOLDER: PathMap = { folder_id: "id" };
const NONE: PathMap = {};

const str = (description: string): JsonProp => ({ type: "string", description });
const int = (description: string): JsonProp => ({ type: "integer", description });
const pageId = str("ナレッジのページの uuid");
const SHELF: JsonProp = {
  type: "string",
  description: "棚（company＝会社・group＝グループ・me＝自分）",
  enum: ["company", "group", "me"],
};

export const tools: readonly McpTool[] = [
  {
    name: "get_knowledge_tree",
    title: "ナレッジの棚を読む",
    description: "会社・グループ・自分の棚にあるフォルダとページの木を読みます。見える物だけが出ます。",
    operationIds: ["getKnowledgeTree"],
    readOnly: true,
    destructive: false,
    group: "knowledge",
    card: null,
    inputSchema: { type: "object", properties: {}, required: [], additionalProperties: false },
    run: (input, api, ctx) => callOne("getKnowledgeTree", input, api, ctx, NONE, "query"),
  },
  {
    name: "get_knowledge_page",
    title: "ナレッジのページを読む",
    description: "ナレッジのページを 1 つ読みます（題名・説明・本文・版）。",
    operationIds: ["getKnowledgePage"],
    readOnly: true,
    destructive: false,
    group: "knowledge",
    card: null,
    inputSchema: {
      type: "object",
      properties: { page_id: pageId },
      required: ["page_id"],
      additionalProperties: false,
    },
    run: (input, api, ctx) => callOne("getKnowledgePage", input, api, ctx, PAGE, "query"),
  },
  {
    name: "list_knowledge_versions",
    title: "ページの版の一覧",
    description: "ナレッジのページの公開した版を新しい順に並べます。続きは cursor で読みます。",
    operationIds: ["listKnowledgeVersions"],
    readOnly: true,
    destructive: false,
    group: "knowledge",
    card: null,
    inputSchema: {
      type: "object",
      properties: {
        page_id: pageId,
        cursor: str("続きを読む位置（前の答えの next_cursor・1〜9 桁の数字の字）"),
        limit: int("1 回に読む数（1〜200）"),
      },
      required: ["page_id"],
      additionalProperties: false,
    },
    run: (input, api, ctx) => callOne("listKnowledgeVersions", input, api, ctx, PAGE, "query"),
  },
  {
    name: "get_knowledge_page_version",
    title: "ページの前の版を読む",
    description: "ナレッジのページの決まった版の本文を読みます。",
    operationIds: ["getKnowledgePageVersion"],
    readOnly: true,
    destructive: false,
    group: "knowledge",
    card: null,
    inputSchema: {
      type: "object",
      properties: { page_id: pageId, version: int("版の番号（1 以上の整数）") },
      required: ["page_id", "version"],
      additionalProperties: false,
    },
    run: (input, api, ctx) => callOne("getKnowledgePageVersion", input, api, ctx, { ...PAGE, version: "v" }, "query"),
  },
  {
    name: "find_similar_knowledge",
    title: "似たページを探す",
    description:
      "題名・説明・本文の似たナレッジのページを探します（書き込みはしません）。同じ物を作る前の確かめに使います。",
    operationIds: ["findSimilarKnowledge"],
    readOnly: true,
    destructive: false,
    group: "knowledge",
    card: null,
    inputSchema: {
      type: "object",
      properties: {
        title: str("探す題名（200 字まで）"),
        desc: str("探す説明（200 字まで）"),
        text: str("探す本文（10,000 字まで）"),
        exclude_page_id: str("結果から外すページの uuid"),
      },
      required: ["title"],
      additionalProperties: false,
    },
    run: (input, api, ctx) => callOne("findSimilarKnowledge", input, api, ctx, NONE, "body"),
  },
  {
    name: "get_knowledge_review",
    title: "見直すページを読む",
    description: "見直しが要るページ（使われていない・食い違う・リンク切れ）を読みます。管理者だけが読めます。",
    operationIds: ["getKnowledgeReview"],
    readOnly: true,
    destructive: false,
    group: "knowledge",
    card: null,
    inputSchema: { type: "object", properties: {}, required: [], additionalProperties: false },
    run: (input, api, ctx) => callOne("getKnowledgeReview", input, api, ctx, NONE, "query"),
  },
  {
    name: "create_knowledge_page",
    title: "ナレッジのページを作る",
    description:
      "棚に新しいナレッジのページを下書きで作ります。本文は save_knowledge_draft で書き、publish_knowledge_page で書き終えます。",
    operationIds: ["createKnowledgePage"],
    readOnly: false,
    destructive: false,
    group: "knowledge",
    card: null,
    inputSchema: {
      type: "object",
      properties: {
        shelf: SHELF,
        title: str("題名（200 字まで）"),
        group_id: str("グループの棚に作るときのグループの uuid"),
        folder_id: str("入れるフォルダの uuid"),
        desc: str("説明（200 字まで）"),
      },
      required: ["shelf", "title"],
      additionalProperties: false,
    },
    run: (input, api, ctx) => callOne("createKnowledgePage", input, api, ctx, NONE, "body"),
  },
  {
    name: "save_knowledge_draft",
    title: "ページの下書きを書く",
    description: "ナレッジのページの下書きを書きます。公開している版は書き終えるまで変わりません。",
    operationIds: ["saveKnowledgeDraft"],
    readOnly: false,
    destructive: false,
    group: "knowledge",
    card: null,
    inputSchema: {
      type: "object",
      properties: {
        page_id: pageId,
        title: str("題名（200 字まで）"),
        desc: str("説明（200 字まで）"),
        doc: {
          type: "object",
          description: "本文の文書（get_knowledge_page の答えの doc と同じ形・段落の並び・本文は 10,000 字まで）",
        },
      },
      required: ["page_id"],
      additionalProperties: false,
    },
    run: (input, api, ctx) => callOne("saveKnowledgeDraft", input, api, ctx, PAGE, "body"),
  },
  {
    name: "discard_knowledge_draft",
    title: "ページの下書きを捨てる",
    description: "ナレッジのページの書きかけの下書きを捨てます。公開している版は残ります。捨てた下書きは戻せません。",
    operationIds: ["discardKnowledgeDraft"],
    readOnly: false,
    destructive: true,
    group: "knowledge",
    card: null,
    inputSchema: {
      type: "object",
      properties: { page_id: pageId },
      required: ["page_id"],
      additionalProperties: false,
    },
    run: (input, api, ctx) => callOne("discardKnowledgeDraft", input, api, ctx, PAGE, "none"),
  },
  {
    name: "publish_knowledge_page",
    title: "ページを書き終える",
    description: "ナレッジのページの下書きを公開し、新しい版にします。",
    operationIds: ["publishKnowledgePage"],
    readOnly: false,
    destructive: false,
    group: "knowledge",
    card: null,
    inputSchema: {
      type: "object",
      properties: { page_id: pageId },
      required: ["page_id"],
      additionalProperties: false,
    },
    run: (input, api, ctx) => callOne("publishKnowledgePage", input, api, ctx, PAGE, "body!"),
  },
  {
    name: "move_knowledge_page",
    title: "ページを動かす",
    description:
      "ナレッジのページを同じ棚の中で別のフォルダや位置へ動かします。folder_id を null にすると棚の直下へ動きます。",
    operationIds: ["updateKnowledgePage"],
    readOnly: false,
    destructive: false,
    group: "knowledge",
    card: null,
    inputSchema: {
      type: "object",
      properties: {
        page_id: pageId,
        folder_id: str("動かす先のフォルダの uuid（null で棚の直下）"),
        position: int("並びの位置（0〜2147483647）"),
      },
      required: ["page_id"],
      additionalProperties: false,
    },
    run: (input, api, ctx) => callOne("updateKnowledgePage", input, api, ctx, PAGE, "body"),
  },
  {
    name: "copy_knowledge_page",
    title: "ページを自分の棚に写す",
    description: "会社やグループのナレッジのページを自分の棚に写します。",
    operationIds: ["copyKnowledgePage"],
    readOnly: false,
    destructive: false,
    group: "knowledge",
    card: null,
    inputSchema: {
      type: "object",
      properties: {
        page_id: pageId,
        folder_id: str("写す先の自分の棚のフォルダの uuid（null で棚の直下）"),
      },
      required: ["page_id"],
      additionalProperties: false,
    },
    run: (input, api, ctx) => callOne("copyKnowledgePage", input, api, ctx, PAGE, "body!"),
  },
  {
    name: "delete_knowledge_page",
    title: "ページを消す",
    description: "ナレッジのページを消します。必ず守るのページは消せません。消したページは戻せません。",
    operationIds: ["deleteKnowledgePage"],
    readOnly: false,
    destructive: true,
    group: "knowledge",
    card: null,
    inputSchema: {
      type: "object",
      properties: { page_id: pageId },
      required: ["page_id"],
      additionalProperties: false,
    },
    run: (input, api, ctx) => callOne("deleteKnowledgePage", input, api, ctx, PAGE, "none"),
  },
  {
    name: "set_knowledge_must",
    title: "必ず守るにする・外す",
    description: "ナレッジのページを必ず守るにする（true）か外します（false）。",
    operationIds: ["setKnowledgeMust"],
    readOnly: false,
    destructive: false,
    group: "knowledge",
    card: null,
    inputSchema: {
      type: "object",
      properties: {
        page_id: pageId,
        must: { type: "boolean", description: "必ず守るにするなら true・外すなら false" },
      },
      required: ["page_id", "must"],
      additionalProperties: false,
    },
    run: (input, api, ctx) => callOne("setKnowledgeMust", input, api, ctx, PAGE, "body"),
  },
  {
    name: "create_knowledge_folder",
    title: "フォルダを作る",
    description: "ナレッジの棚にフォルダを作ります。",
    operationIds: ["createKnowledgeFolder"],
    readOnly: false,
    destructive: false,
    group: "knowledge",
    card: null,
    inputSchema: {
      type: "object",
      properties: {
        shelf: SHELF,
        name: str("フォルダの名前（100 字まで）"),
        group_id: str("グループの棚に作るときのグループの uuid"),
        parent_folder_id: str("親のフォルダの uuid"),
      },
      required: ["shelf", "name"],
      additionalProperties: false,
    },
    run: (input, api, ctx) => callOne("createKnowledgeFolder", input, api, ctx, NONE, "body"),
  },
  {
    name: "update_knowledge_folder",
    title: "フォルダを直す",
    description: "ナレッジのフォルダの名前・親・並びの位置を直します。",
    operationIds: ["updateKnowledgeFolder"],
    readOnly: false,
    destructive: false,
    group: "knowledge",
    card: null,
    inputSchema: {
      type: "object",
      properties: {
        folder_id: str("直すフォルダの uuid"),
        name: str("フォルダの名前（100 字まで）"),
        parent_folder_id: str("親のフォルダの uuid（null で棚の直下）"),
        position: int("並びの位置（0 以上の整数）"),
      },
      required: ["folder_id"],
      additionalProperties: false,
    },
    run: (input, api, ctx) => callOne("updateKnowledgeFolder", input, api, ctx, FOLDER, "body"),
  },
  {
    name: "delete_knowledge_folder",
    title: "フォルダを消す",
    description:
      "空のナレッジのフォルダを消します。中にページやフォルダがあると消せません。消したフォルダは戻せません。",
    operationIds: ["deleteKnowledgeFolder"],
    readOnly: false,
    destructive: true,
    group: "knowledge",
    card: null,
    inputSchema: {
      type: "object",
      properties: { folder_id: str("消すフォルダの uuid") },
      required: ["folder_id"],
      additionalProperties: false,
    },
    run: (input, api, ctx) => callOne("deleteKnowledgeFolder", input, api, ctx, FOLDER, "none"),
  },
  {
    name: "get_knowledge_shares",
    title: "共有しているグループを読む",
    description:
      "ナレッジのページかフォルダを共有しているグループを読みます。page_id か folder_id のどちらかを渡します。",
    operationIds: ["getKnowledgeShares"],
    readOnly: true,
    destructive: false,
    group: "knowledge",
    card: null,
    inputSchema: {
      type: "object",
      properties: {
        page_id: str("共有を読むページの uuid"),
        folder_id: str("共有を読むフォルダの uuid"),
      },
      required: [],
      additionalProperties: false,
    },
    run: (input, api, ctx) => callOne("getKnowledgeShares", input, api, ctx, NONE, "query"),
  },
  {
    name: "set_knowledge_shares",
    title: "共有するグループを置き換える",
    description:
      "ナレッジのページかフォルダを共有するグループを、渡したグループに置き換える頼みを出します。外したグループの共有は戻せません。",
    operationIds: ["setKnowledgeShares"],
    readOnly: false,
    destructive: true,
    group: "knowledge",
    card: null,
    inputSchema: {
      type: "object",
      properties: {
        group_ids: {
          type: "array",
          description: "共有するグループの uuid の並び（50 まで）",
          items: { type: "string", description: "グループの uuid" },
        },
        page_id: str("共有するページの uuid"),
        folder_id: str("共有するフォルダの uuid"),
        message: str("相手へのひとこと（1,000 字まで・null 可）"),
      },
      required: ["group_ids"],
      additionalProperties: false,
    },
    run: (input, api, ctx) => callOne("setKnowledgeShares", input, api, ctx, NONE, "body"),
  },
  {
    name: "request_knowledge_raise",
    title: "上の棚へ上げるよう頼む",
    description:
      "ナレッジのページを上の棚（グループか会社）へ上げるよう頼みます。承認されるまでページは今の棚のままです。",
    operationIds: ["requestKnowledgeRaise"],
    readOnly: false,
    destructive: false,
    group: "knowledge",
    card: null,
    inputSchema: {
      type: "object",
      properties: {
        page_id: pageId,
        group_id: str("上げる先のグループの uuid（渡さなければ会社の棚）"),
        folder_id: str("上げる先のフォルダの uuid（null で棚の直下）"),
        message: str("承認する人へのひとこと（1,000 字まで・null 可）"),
      },
      required: ["page_id"],
      additionalProperties: false,
    },
    run: (input, api, ctx) => callOne("requestKnowledgeRaise", input, api, ctx, PAGE, "body!"),
  },
  {
    name: "withdraw_knowledge_request",
    title: "上げる・共有の頼みを取り下げる",
    description: "自分が出した、上の棚へ上げる頼みか共有の頼みを取り下げます。決まった頼みは取り下げられません。",
    operationIds: ["withdrawKnowledgeRequest"],
    readOnly: false,
    destructive: false,
    group: "knowledge",
    card: null,
    inputSchema: {
      type: "object",
      properties: { request_id: str("取り下げる頼みの uuid") },
      required: ["request_id"],
      additionalProperties: false,
    },
    run: (input, api, ctx) => callOne("withdrawKnowledgeRequest", input, api, ctx, { request_id: "id" }, "none"),
  },
];
