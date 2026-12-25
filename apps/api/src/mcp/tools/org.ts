// K-1538 MCP の道具（M13・19 個）：会社の組み立て（グループ・層・ゲストのグループ・招く・人の並び・会社の設定）。
//   どれも今の契約の口を K-1516 の中の呼び出し（api）で 1 回呼ぶだけ。役割の判定・入力の確かめ・断りの番号は口のまま（MCP の側に判定を持たない）。
//   この葉が持つのは、道具の定義と、招くの下書き（invite_members）・管理者として招く断り（D-191.13・answer=ce184b1a0f0d）だけ。
//   識別子の欄は description に「uuid」を書き、前後の空白・大文字の揺れは K-1516 の checkInput に任せる（PM の決め P5・P13）。
//   ログに宛てのメール・名前・リンクの住所を出さない。
import { COLOR_KEYS, COLOR_NAMES } from "@kaname/contracts";
import { randomUUID } from "node:crypto";
import { toResult } from "../gate.js";
import type { ApiCall, CallApi, McpTool, ToolContext, ToolResult } from "../types.js";

type In = Record<string, unknown>;
type Reply = Awaited<ReturnType<CallApi>>;
type Props = McpTool["inputSchema"]["properties"];

/** toResult に渡す Kaname の画面の元（ctx.openLink("/") の末尾の / を落とす・PM の決め P3） */
const webOf = (ctx: ToolContext): string => ctx.openLink("/").replace(/\/$/, "");

/** 道の :id */
const pathId = (input: In): Record<string, string> => ({ id: String(input["id"]) });

/** 入力から欄を除いた新しい物（体に道の id や冪等の鍵を入れない） */
const without = (input: In, ...keys: readonly string[]): In =>
  Object.fromEntries(Object.entries(input).filter(([k]) => !keys.includes(k)));

/** 一覧の絞り・cursor・limit を問いの字に（在る物だけ） */
const queryOf = (input: In, keys: readonly string[]): ApiCall => {
  const q = Object.fromEntries(
    keys.filter((k) => input[k] !== undefined && input[k] !== null).map((k) => [k, String(input[k])]),
  );
  return Object.keys(q).length > 0 ? { query: q } : {};
};

/** 口の答えをそのまま道具の答えに（読み替えない） */
const pass = (reply: Reply, ctx: ToolContext): ToolResult => toResult(reply, webOf(ctx));

/** 管理者として招く断り（本人確認 admin_role は MCP の中で取り直せない）。口を呼ばない＝記録 mcp.tool_call も無い */
const refuseAdminInvite = (input: In, ctx: ToolContext): ToolResult | null => {
  if (input["role_key"] !== "admin") return null;
  const url = ctx.openLink("/members");
  return {
    isError: true,
    content: [{ type: "text", text: `管理者として招くのは Kaname で行ってください。招待の画面を開きます：${url}` }],
    structuredContent: { open_url: url },
  };
};

/** 答えの体のどこかに在る { id, name } の name（無ければ null） */
const findName = (body: unknown, id: string): string | null => {
  if (Array.isArray(body)) {
    for (const x of body) {
      const n = findName(x, id);
      if (n !== null) return n;
    }
    return null;
  }
  if (body === null || typeof body !== "object") return null;
  const o = body as In;
  if (o["id"] === id && typeof o["name"] === "string") return o["name"];
  return findName(Object.values(o), id);
};

type Named = { ok: true; ref: { id: string; name: string | null } | null } | { ok: false; reply: Reply };

/** 下書きの名前を引く（id が無ければ口を呼ばない・読む口が 2xx でなければその断りを返す） */
const lookupName = async (api: CallApi, op: string, id: unknown): Promise<Named> => {
  if (typeof id !== "string") return { ok: true, ref: null };
  const reply = await api(op);
  if (reply.status < 200 || reply.status >= 300) return { ok: false, reply };
  return { ok: true, ref: { id, name: findName(reply.body, id) } };
};

const DRAFT_TEXT =
  "下書きを作りました。確かめのカードで宛て・役割・グループを確かめて「送る」を押してください（まだ送っていません）";

/** 送った答えの本文の頭（N 人に送った・送れなかった宛て。口の体は { data: { invitations } }） */
const sentHead = (body: unknown): string => {
  const data = (body as In | null)?.["data"] as In | null | undefined;
  const list = (data?.["invitations"] ?? []) as In[];
  const failed = list.filter((x) => x["mail"] === "failed").length;
  const head = `${list.length} 人に招待を送りました`;
  return failed > 0 ? `${head}。送れなかった宛て：${failed} 人（resend_invitation で送り直せます）` : head;
};

/** 色の説明（選べる色 16・一覧は契約の COLOR_KEYS）。16 の外は道具で止めず、口の答え（E-GRP-005）を返す */
const COLOR_NOTE = `色（16 色から：${COLOR_KEYS.map((k) => `${k}＝${COLOR_NAMES[k]}`).join("・")}）`;
const INVITE_ROLES = ["member", "manager", "viewer", "admin", "requester"];
const LINK_ROLES = ["member", "manager", "viewer", "admin"];
const PAGE: Props = {
  cursor: { type: "string", description: "続きを読むときの印（前の答えの next_cursor）" },
  limit: { type: "integer", description: "1 回に読む数" },
};
const ID: Props = { id: { type: "string", description: "対象の id（uuid）" } };
const INVITE_PROPS: Props = {
  emails: {
    type: "array",
    description: "招く人のメールアドレス",
    items: { type: "string", description: "メールアドレス" },
  },
  role_key: { type: "string", description: "役割（requester はゲスト）", enum: INVITE_ROLES },
  scope_id: { type: "string", description: "入れるグループの id（uuid）" },
  guest_group_id: { type: "string", description: "ゲストとして入れるゲストのグループの id（uuid）" },
  message: { type: "string", description: "招待のメールに添える一言" },
};
const MEMBER_IDS = (what: string): Props[string] => ({
  type: "array",
  description: `${what}の id（uuid）の並び`,
  items: { type: "string", description: "メンバーの id（uuid）" },
});

const ADMIN_NOTE = "管理者だけが呼べます。";
const INVITER_NOTE = "管理者と招く権限の人だけが呼べます。";

export const tools: readonly McpTool[] = [
  {
    name: "list_scopes",
    title: "グループを読む",
    description: "会社のグループ（名前・番号の頭・親・色）を読みます。社内の人が呼べます。",
    operationIds: ["listScopes"],
    readOnly: true,
    destructive: false,
    group: "settings_read",
    card: null,
    inputSchema: {
      type: "object",
      properties: { layer_id: { type: "string", description: "層の id（uuid）で絞る" }, ...PAGE },
      additionalProperties: false,
    },
    run: async (input, api, ctx) => pass(await api("listScopes", queryOf(input, ["layer_id", "cursor", "limit"])), ctx),
  },
  {
    name: "create_scope",
    title: "グループを作る",
    description: `グループを作ります。${ADMIN_NOTE}`,
    operationIds: ["createScope"],
    readOnly: false,
    destructive: false,
    group: "settings_write",
    card: null,
    inputSchema: {
      type: "object",
      properties: {
        name: { type: "string", description: "グループの名前" },
        ticket_prefix: { type: "string", description: "チケットの番号の頭（英字）" },
        parent_id: { type: "string", description: "親のグループの id（uuid）" },
        layer_id: { type: "string", description: "層の id（uuid）" },
        color: { type: "string", description: COLOR_NOTE },
        manager_member_ids: MEMBER_IDS("マネージャー"),
        member_ids: MEMBER_IDS("メンバー"),
      },
      required: ["name", "ticket_prefix"],
      additionalProperties: false,
    },
    run: async (input, api, ctx) => pass(await api("createScope", { body: input }), ctx),
  },
  {
    name: "update_scope",
    title: "グループを直す",
    description: `グループの名前・色・並び・マネージャーを直します。送らない欄は変わりません。${ADMIN_NOTE}`,
    operationIds: ["updateScope"],
    readOnly: false,
    destructive: false,
    group: "settings_write",
    card: null,
    inputSchema: {
      type: "object",
      properties: {
        ...ID,
        name: { type: "string", description: "グループの名前" },
        color: { type: "string", description: `${COLOR_NOTE}。null で色なしに戻す` },
        position: { type: "integer", description: "並びの位置" },
        manager_member_ids: MEMBER_IDS("マネージャー"),
      },
      required: ["id"],
      additionalProperties: false,
    },
    run: async (input, api, ctx) =>
      pass(await api("updateScope", { params: pathId(input), body: without(input, "id") }), ctx),
  },
  {
    name: "list_layers",
    title: "層を読む",
    description: "層の名前と並びを読みます。社内の人が呼べます。",
    operationIds: ["listLayers"],
    readOnly: true,
    destructive: false,
    group: "settings_read",
    card: null,
    inputSchema: { type: "object", properties: { ...PAGE }, additionalProperties: false },
    run: async (input, api, ctx) => pass(await api("listLayers", queryOf(input, ["cursor", "limit"])), ctx),
  },
  {
    name: "create_layer",
    title: "層を作る",
    description: `層を作ります。${ADMIN_NOTE}`,
    operationIds: ["createLayer"],
    readOnly: false,
    destructive: false,
    group: "settings_write",
    card: null,
    inputSchema: {
      type: "object",
      properties: {
        label: { type: "string", description: "層の名前" },
        order_no: { type: "integer", description: "並びの番号" },
      },
      required: ["label"],
      additionalProperties: false,
    },
    run: async (input, api, ctx) => pass(await api("createLayer", { body: input }), ctx),
  },
  {
    name: "update_layer",
    title: "層を直す",
    description: `層の名前と並びを直します。${ADMIN_NOTE}`,
    operationIds: ["updateLayer"],
    readOnly: false,
    destructive: false,
    group: "settings_write",
    card: null,
    inputSchema: {
      type: "object",
      properties: {
        ...ID,
        label: { type: "string", description: "層の名前" },
        order_no: { type: "integer", description: "並びの番号" },
      },
      required: ["id"],
      additionalProperties: false,
    },
    run: async (input, api, ctx) =>
      pass(await api("updateLayer", { params: pathId(input), body: without(input, "id") }), ctx),
  },
  {
    name: "list_guest_groups",
    title: "ゲストのグループを読む",
    description: "ゲスト（社外の依頼者）のグループを読みます。届け先のグループで絞れます。",
    operationIds: ["listGuestGroups"],
    readOnly: true,
    destructive: false,
    group: "settings_read",
    card: null,
    inputSchema: {
      type: "object",
      properties: { scope_id: { type: "string", description: "届け先のグループの id（uuid）で絞る" }, ...PAGE },
      additionalProperties: false,
    },
    run: async (input, api, ctx) =>
      pass(await api("listGuestGroups", queryOf(input, ["scope_id", "cursor", "limit"])), ctx),
  },
  {
    name: "create_guest_group",
    title: "ゲストのグループを作る",
    description: `ゲストのグループを作ります。依頼の届け先のグループを決めます。${INVITER_NOTE}`,
    operationIds: ["createGuestGroup"],
    readOnly: false,
    destructive: false,
    group: "settings_write",
    card: null,
    inputSchema: {
      type: "object",
      properties: {
        name: { type: "string", description: "ゲストのグループの名前（会社名など）" },
        request_scope_id: { type: "string", description: "依頼の届け先のグループの id（uuid）" },
      },
      required: ["name", "request_scope_id"],
      additionalProperties: false,
    },
    run: async (input, api, ctx) => pass(await api("createGuestGroup", { body: input }), ctx),
  },
  {
    name: "update_guest_group",
    title: "ゲストのグループの名前を直す",
    description: `ゲストのグループの名前を直します。${INVITER_NOTE}`,
    operationIds: ["updateGuestGroup"],
    readOnly: false,
    destructive: false,
    group: "settings_write",
    card: null,
    inputSchema: {
      type: "object",
      properties: { ...ID, name: { type: "string", description: "ゲストのグループの名前" } },
      required: ["id", "name"],
      additionalProperties: false,
    },
    run: async (input, api, ctx) =>
      pass(await api("updateGuestGroup", { params: pathId(input), body: without(input, "id") }), ctx),
  },
  {
    name: "delete_guest_group",
    title: "ゲストのグループを消す",
    description: `ゲストのグループを消します。中のゲストは会社から抜けた扱いになります。${INVITER_NOTE}`,
    operationIds: ["deleteGuestGroup"],
    readOnly: false,
    destructive: true,
    group: "settings_write",
    card: null,
    inputSchema: { type: "object", properties: { ...ID }, required: ["id"], additionalProperties: false },
    run: async (input, api, ctx) => pass(await api("deleteGuestGroup", { params: pathId(input) }), ctx),
  },
  {
    name: "invite_members",
    title: "人をメールで招く（下書き）",
    description:
      "人をメールで招く下書きを作ります。この道具は送りません。下書きを確かめのカードに出し、本人が押して送ります。" +
      `管理者として招くのは Kaname で行います（断って招待の画面を開きます）。${INVITER_NOTE}`,
    operationIds: ["listScopes", "listGuestGroups"],
    readOnly: true,
    destructive: false,
    group: "settings_write",
    card: "confirm",
    visibility: ["model", "app"],
    inputSchema: {
      type: "object",
      properties: { ...INVITE_PROPS },
      required: ["emails", "role_key"],
      additionalProperties: false,
    },
    run: async (input, api, ctx) => {
      const refused = refuseAdminInvite(input, ctx);
      if (refused) return refused;
      const scope = await lookupName(api, "listScopes", input["scope_id"]);
      if (!scope.ok) return pass(scope.reply, ctx);
      const guest = await lookupName(api, "listGuestGroups", input["guest_group_id"]);
      if (!guest.ok) return pass(guest.reply, ctx);
      const draft = {
        emails: input["emails"],
        role_key: input["role_key"],
        scope: scope.ref,
        guest_group: guest.ref,
        message: typeof input["message"] === "string" ? input["message"] : null,
        request_id: randomUUID(),
      };
      return { content: [{ type: "text", text: DRAFT_TEXT }], structuredContent: { sent: false, draft } };
    },
  },
  {
    name: "send_invitations",
    title: "招待を送る",
    description:
      "確かめのカードの「送る」だけが呼びます。下書きの宛てに招待を送ります。メールが相手に届きます（戻せません）。" +
      `同じ下書き（request_id）は 1 回だけ送ります。${INVITER_NOTE}`,
    operationIds: ["createInvitations"],
    readOnly: false,
    destructive: true,
    group: "settings_write",
    card: "confirm",
    visibility: ["app"],
    inputSchema: {
      type: "object",
      properties: {
        ...INVITE_PROPS,
        request_id: { type: "string", description: "下書きの印（invite_members の draft.request_id をそのまま）" },
      },
      required: ["emails", "role_key", "request_id"],
      additionalProperties: false,
    },
    run: async (input, api, ctx) => {
      const refused = refuseAdminInvite(input, ctx);
      if (refused) return refused;
      const reply = await api("createInvitations", {
        body: without(input, "request_id"),
        headers: { "idempotency-key": String(input["request_id"]) },
      });
      const r = pass(reply, ctx);
      if (r.isError) return r;
      return { ...r, content: [{ type: "text", text: sentHead(reply.body) }, ...r.content] };
    },
  },
  {
    name: "create_invitation_link",
    title: "参加のリンクを作る",
    description: `会社に参加するリンク（7 日・1 回だけ使える）を作ります。管理者のリンクは Kaname で作ります。${INVITER_NOTE}`,
    operationIds: ["createInvitationLink"],
    readOnly: false,
    destructive: false,
    group: "settings_write",
    card: null,
    inputSchema: {
      type: "object",
      properties: {
        scope_id: { type: "string", description: "入れるグループの id（uuid）" },
        role_key: { type: "string", description: "役割", enum: LINK_ROLES },
      },
      additionalProperties: false,
    },
    run: async (input, api, ctx) => {
      const refused = refuseAdminInvite(input, ctx);
      if (refused) return refused;
      return pass(await api("createInvitationLink", { body: input }), ctx);
    },
  },
  {
    name: "resend_invitation",
    title: "招待をもう一度送る",
    description: `招待中の人に招待をもう一度送ります。メールが相手に届きます。${INVITER_NOTE}`,
    operationIds: ["resendInvitation"],
    readOnly: false,
    destructive: true,
    group: "settings_write",
    card: null,
    inputSchema: { type: "object", properties: { ...ID }, required: ["id"], additionalProperties: false },
    run: async (input, api, ctx) => pass(await api("resendInvitation", { params: pathId(input) }), ctx),
  },
  {
    name: "revoke_invitation",
    title: "招待を取り消す",
    description: `招待を取り消します。取り消した招待では入れません。${INVITER_NOTE}`,
    operationIds: ["revokeInvitation"],
    readOnly: false,
    destructive: true,
    group: "settings_write",
    card: null,
    inputSchema: { type: "object", properties: { ...ID }, required: ["id"], additionalProperties: false },
    run: async (input, api, ctx) => pass(await api("revokeInvitation", { params: pathId(input) }), ctx),
  },
  {
    name: "get_member",
    title: "人を読む",
    description: `1 人の所属（兼務）と役割を読みます。${ADMIN_NOTE}`,
    operationIds: ["getMember"],
    readOnly: true,
    destructive: false,
    group: "settings_read",
    card: null,
    inputSchema: { type: "object", properties: { ...ID }, required: ["id"], additionalProperties: false },
    run: async (input, api, ctx) => pass(await api("getMember", { params: pathId(input) }), ctx),
  },
  {
    name: "list_workspace_members",
    title: "人の並びを読む",
    description: `グループごとの人と招待中の人を読みます。${ADMIN_NOTE}`,
    operationIds: ["getWorkspaceMembers"],
    readOnly: true,
    destructive: false,
    group: "settings_read",
    card: null,
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    run: async (_input, api, ctx) => pass(await api("getWorkspaceMembers"), ctx),
  },
  {
    name: "get_workspace_settings",
    title: "会社の設定を読む",
    description: `会社の設定（名前など）を読みます。${ADMIN_NOTE}`,
    operationIds: ["getWorkspaceSettings"],
    readOnly: true,
    destructive: false,
    group: "settings_read",
    card: null,
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    run: async (_input, api, ctx) => pass(await api("getWorkspaceSettings"), ctx),
  },
  {
    name: "update_workspace_settings",
    title: "会社の設定を直す",
    description: `会社の名前を直します。${ADMIN_NOTE}`,
    operationIds: ["updateWorkspace"],
    readOnly: false,
    destructive: false,
    group: "settings_write",
    card: null,
    inputSchema: {
      type: "object",
      properties: { name: { type: "string", description: "会社の名前" } },
      required: ["name"],
      additionalProperties: false,
    },
    run: async (input, api, ctx) => pass(await api("updateWorkspace", { body: input }), ctx),
  },
];
