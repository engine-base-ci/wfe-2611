// K-1536 MCP の道具（M11・13 個）：自分（知らせ・お知らせ・障害・見方・自分の設定）。
//   どれも今の契約の口を K-1516 の中の呼び出し（api）で 1 回呼ぶだけ。役割・行の守り・上限・字の細かい決まりは口の入口のまま
//   （MCP の側に判定を持たない・口の 422 がそのまま返る）。この葉が持つのは道具の定義と、まとめた 2 つの振り分けだけ。
//   識別子の欄は description に「uuid」を書き、前後の空白・大文字の揺れは K-1516 の checkInput に任せる（PM14 の決め P5・P13）。
//   人の id（member_id）は受けない：人は鍵から口の入口が決める。Kaname の住所は ctx.openLink だけで作る（P3）。
import { toResult } from "../gate.js";
import type { ApiCall, CallApi, McpTool, ToolContext, ToolResult } from "../types.js";

type In = Record<string, unknown>;
type Props = McpTool["inputSchema"]["properties"];

/** 口を 1 回呼び、答えをそのまま道具の答えに写す（読み替えない） */
const pass = async (api: CallApi, op: string, call: ApiCall, ctx: ToolContext): Promise<ToolResult> =>
  toResult(await api(op, call), ctx.openLink("/"));

/** 口を呼ばない入力の断り（JsonSchema で書けない片方だけの決まり） */
const refuse = (why: string): ToolResult => ({
  isError: true,
  content: [{ type: "text", text: `入力を直してください：${why}` }],
});

/** 在る欄だけを問いの字にした呼び（真偽・数も字に）。欄が 1 つも無ければ問いを付けない */
const queryOf = (input: In, keys: readonly string[], extra: Record<string, string> = {}): ApiCall => {
  const q: Record<string, string> = {
    ...Object.fromEntries(
      keys.filter((k) => input[k] !== undefined && input[k] !== null).map((k) => [k, String(input[k])]),
    ),
    ...extra,
  };
  return Object.keys(q).length > 0 ? { query: q } : {};
};

/** 入力から欄を除いた新しい物（体に道の id を入れない） */
const without = (input: In, ...keys: readonly string[]): In =>
  Object.fromEntries(Object.entries(input).filter(([k]) => !keys.includes(k)));

const NONE: Props = {};
const CURSOR: Props[string] = { type: "string", description: "続きを読むときの印（前の答えの next_cursor）" };
const VIEW_BODY: Props = {
  name: { type: "string", description: "見方の名前（1〜60 字）" },
  share: { type: "string", description: "見える人（self は自分だけ・group はグループ）", enum: ["self", "group"] },
  scope_id: { type: "string", description: "share が group の時のグループの id（uuid）" },
  filters: { type: "object", description: "検索の条件（欄の名前 → 値・8 個まで）" },
  columns: { type: "array", description: "一覧に出す列の並び", items: { type: "string", description: "列の名前" } },
  density: { type: "string", description: "一覧の詰め具合", enum: ["normal", "compact"] },
};
const SETTINGS_BODY: Props = {
  workspace_id: { type: "string", description: "直す会社のワークスペースの id（uuid・無ければ今の会社）" },
  email_digest: { type: "boolean", description: "メールのまとめを送るか" },
  quiet_hours: {
    type: "object",
    description:
      '静かにする時間 { night: { start, end } | null, off_days, holidays }。night は毎日の夜の枠（"HH:MM" の 30 分きざみ・同じ時刻は不可・終わりが前なら翌日まで・null で使わない）。off_days は一日中止める曜日（mon〜sun・重ならない）。holidays は祝日も一日中止めるか',
  },
  pause: {
    type: "string",
    description: "知らせを止める間（null で止めない）",
    enum: ["1h", "today", "tomorrow_morning"],
  },
  urgent_override: {
    type: "array",
    description: "静かな時間でも知らせる急ぎの種類",
    items: { type: "string", description: "急ぎの種類", enum: ["approval_due_today", "clone_stopped"] },
  },
  events: {
    type: "array",
    description: "出来事ごとの知らせ方の並び（{ key, bell, mail }・7 個まで）",
    items: { type: "object", description: "key（出来事）と bell（鈴）・mail（メール）の真偽" },
  },
};
const SETTINGS_KEYS = Object.keys(SETTINGS_BODY);

export const tools: readonly McpTool[] = [
  {
    name: "list_notifications",
    title: "自分宛ての知らせを読む",
    description: "自分宛ての知らせ（鈴）を新しい順に読みます。未読だけ・知らせた人で絞れます。",
    operationIds: ["listNotifications"],
    readOnly: true,
    destructive: false,
    group: "self",
    card: null,
    inputSchema: {
      type: "object",
      properties: {
        unread: { type: "boolean", description: "true で未読だけ・false で全部" },
        actor_member_id: { type: "string", description: "知らせた人のメンバーの id（uuid）で絞る" },
        cursor: CURSOR,
        limit: { type: "integer", description: "1 回に読む数（1〜50）" },
      },
      additionalProperties: false,
    },
    run: (input, api, ctx) =>
      pass(api, "listNotifications", queryOf(input, ["unread", "actor_member_id", "cursor", "limit"]), ctx),
  },
  {
    name: "mark_notifications_read",
    title: "知らせを読んだにする",
    description:
      "自分宛ての知らせを読んだにします。notification_id で 1 件（read false で未読に戻す）か、all true で未読の全部。どちらか片方だけを渡します。",
    operationIds: ["readNotification", "readAllNotifications"],
    readOnly: false,
    destructive: false,
    group: "self",
    card: null,
    inputSchema: {
      type: "object",
      properties: {
        notification_id: { type: "string", description: "読んだにする知らせの id（uuid）" },
        read: { type: "boolean", description: "1 件の時の読んだ印（既定 true・false で未読に戻す）" },
        all: { type: "boolean", description: "true で自分の未読を全部読んだにする", enum: [true] },
      },
      additionalProperties: false,
    },
    run: (input, api, ctx) => {
      const hasId = input["notification_id"] !== undefined;
      const all = input["all"];
      if (hasId && all !== undefined) return Promise.resolve(refuse("notification_id と all はどちらか片方だけ"));
      if (all !== undefined) {
        if (all !== true) return Promise.resolve(refuse("all は true だけ"));
        return pass(api, "readAllNotifications", { body: {} }, ctx);
      }
      if (!hasId) return Promise.resolve(refuse("notification_id か all のどちらかが要ります"));
      const read = input["read"] ?? true;
      return pass(api, "readNotification", { params: { id: String(input["notification_id"]) }, body: { read } }, ctx);
    },
  },
  {
    name: "list_notices",
    title: "運営からのお知らせを読む",
    description: "Kaname の運営からのお知らせ（障害・保守・新しい機能）を読みます。種類と未読だけで絞れます。",
    operationIds: ["listNotices"],
    readOnly: true,
    destructive: false,
    group: "self",
    card: null,
    inputSchema: {
      type: "object",
      properties: {
        kind: { type: "string", description: "種類", enum: ["incident", "maintenance", "release"] },
        unread: { type: "boolean", description: "true で未読だけ" },
        cursor: CURSOR,
        limit: { type: "integer", description: "1 回に読む数（1〜200）" },
      },
      additionalProperties: false,
    },
    run: (input, api, ctx) => {
      const unread: Record<string, string> = input["unread"] === true ? { unread: "true" } : {};
      return pass(api, "listNotices", queryOf(input, ["kind", "cursor", "limit"], unread), ctx);
    },
  },
  {
    name: "mark_notice_read",
    title: "お知らせを読んだにする",
    description: "運営からのお知らせを 1 つ読んだにします。もう一度呼んでも最初の時刻のままです。",
    operationIds: ["markNoticeRead"],
    readOnly: false,
    destructive: false,
    group: "self",
    card: null,
    inputSchema: {
      type: "object",
      properties: { notice_id: { type: "string", description: "お知らせの id（uuid）" } },
      required: ["notice_id"],
      additionalProperties: false,
    },
    run: (input, api, ctx) =>
      pass(api, "markNoticeRead", { params: { id: String(input["notice_id"]) }, body: {} }, ctx),
  },
  {
    name: "get_service_status",
    title: "Kaname の障害・保守の今を読む",
    description: "Kaname に今起きている障害と予定の保守を読みます。",
    operationIds: ["getServiceStatusForMember"],
    readOnly: true,
    destructive: false,
    group: "self",
    card: null,
    inputSchema: { type: "object", properties: NONE, additionalProperties: false },
    run: (_input, api, ctx) => pass(api, "getServiceStatusForMember", {}, ctx),
  },
  {
    name: "list_saved_views",
    title: "保存した見方を読む",
    description: "保存した見方（検索の条件）を読みます。自分だけの物とグループの物で絞れます。",
    operationIds: ["listSavedViews"],
    readOnly: true,
    destructive: false,
    group: "self",
    card: null,
    inputSchema: {
      type: "object",
      properties: {
        share: {
          type: "string",
          description: "self は自分だけの見方・group はグループの見方",
          enum: ["self", "group"],
        },
        cursor: CURSOR,
        limit: { type: "integer", description: "1 回に読む数（1〜200）" },
      },
      additionalProperties: false,
    },
    run: (input, api, ctx) => pass(api, "listSavedViews", queryOf(input, ["share", "cursor", "limit"]), ctx),
  },
  {
    name: "create_saved_view",
    title: "今の条件を見方として保存する",
    description: "検索の条件に名前を付けて見方として保存します。作った人は自分です。",
    operationIds: ["createSavedView"],
    readOnly: false,
    destructive: false,
    group: "self",
    card: null,
    inputSchema: { type: "object", properties: VIEW_BODY, required: ["name"], additionalProperties: false },
    run: (input, api, ctx) => pass(api, "createSavedView", { body: input }, ctx),
  },
  {
    name: "update_saved_view",
    title: "保存した見方を直す",
    description: "保存した見方の名前・見える人・条件・列を直します。自分が作った物だけ直せます。",
    operationIds: ["updateSavedView"],
    readOnly: false,
    destructive: false,
    group: "self",
    card: null,
    inputSchema: {
      type: "object",
      properties: { saved_view_id: { type: "string", description: "直す見方の id（uuid）" }, ...VIEW_BODY },
      required: ["saved_view_id"],
      additionalProperties: false,
    },
    run: (input, api, ctx) =>
      pass(
        api,
        "updateSavedView",
        { params: { id: String(input["saved_view_id"]) }, body: without(input, "saved_view_id") },
        ctx,
      ),
  },
  {
    name: "delete_saved_view",
    title: "保存した見方を消す",
    description: "保存した見方を消します。消すと一覧に出なくなります。自分が作った物だけ消せます。",
    operationIds: ["deleteSavedView"],
    readOnly: false,
    destructive: true,
    group: "self",
    card: null,
    inputSchema: {
      type: "object",
      properties: { saved_view_id: { type: "string", description: "消す見方の id（uuid）" } },
      required: ["saved_view_id"],
      additionalProperties: false,
    },
    run: (input, api, ctx) => pass(api, "deleteSavedView", { params: { id: String(input["saved_view_id"]) } }, ctx),
  },
  {
    name: "get_me",
    title: "自分（名前・役割・今のワークスペース）を読む",
    description: "自分の名前・呼び名・役割・今のワークスペースと表示の設定を読みます。",
    operationIds: ["getMe"],
    readOnly: true,
    destructive: false,
    group: "self",
    card: null,
    inputSchema: { type: "object", properties: NONE, additionalProperties: false },
    run: (_input, api, ctx) => pass(api, "getMe", {}, ctx),
  },
  {
    name: "update_my_profile",
    title: "自分の名前・呼び名・言語・時間帯などを直す",
    description: "自分の名前・呼び名・言語・見た目・週の始まり・時間帯を直します。渡した欄だけが変わります。",
    operationIds: ["updateMe"],
    readOnly: false,
    destructive: false,
    group: "self",
    card: null,
    inputSchema: {
      type: "object",
      properties: {
        name: { type: "string", description: "名前（100 字まで）" },
        call_name: { type: "string", description: "呼び名（20 字まで）" },
        language: { type: "string", description: "言語", enum: ["ja"] },
        theme: { type: "string", description: "見た目", enum: ["system", "light", "dark"] },
        week_start: { type: "integer", description: "週の始まり（0 は日曜・1 は月曜）" },
        timezone: { type: "string", description: "時間帯", enum: ["Asia/Tokyo", "UTC"] },
      },
      additionalProperties: false,
    },
    run: (input, api, ctx) => pass(api, "updateMe", { body: input }, ctx),
  },
  {
    name: "get_notification_settings",
    title: "自分の知らせの設定を読む",
    description: "自分の知らせの設定（メールのまとめ・静かにする時間・出来事ごとの知らせ方）を読みます。",
    operationIds: ["getNotificationSettings"],
    readOnly: true,
    destructive: false,
    group: "self",
    card: null,
    inputSchema: {
      type: "object",
      properties: {
        workspace_id: { type: "string", description: "読む会社のワークスペースの id（uuid・無ければ今の会社）" },
      },
      additionalProperties: false,
    },
    run: (input, api, ctx) => pass(api, "getNotificationSettings", queryOf(input, ["workspace_id"]), ctx),
  },
  {
    name: "update_notification_settings",
    title: "自分の知らせの設定を直す（別の会社へ写すも）",
    description:
      "自分の知らせの設定を直します。copy を渡すと、ある会社の設定を自分が入っている別の会社へ写します（copy と直す欄は一緒に渡せません）。",
    operationIds: ["updateNotificationSettings", "copyNotificationSettings"],
    readOnly: false,
    destructive: false,
    group: "self",
    card: null,
    inputSchema: {
      type: "object",
      properties: {
        ...SETTINGS_BODY,
        copy: {
          type: "object",
          description:
            "写す時だけ：{ from_workspace_id（写し元のワークスペースの id）, to_workspace_ids（写し先のワークスペースの id の並び・1〜20） }",
        },
      },
      additionalProperties: false,
    },
    run: (input, api, ctx) => {
      if (input["copy"] === undefined) return pass(api, "updateNotificationSettings", { body: input }, ctx);
      if (SETTINGS_KEYS.some((k) => input[k] !== undefined))
        return Promise.resolve(refuse("copy と直す欄は一緒に渡せません"));
      return pass(api, "copyNotificationSettings", { body: input["copy"] }, ctx);
    },
  },
];
