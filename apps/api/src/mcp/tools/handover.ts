// K-1531 MCP の道具（M6・9 個）：渡す（渡しを読む・渡す・受ける／断る・引き取る・促す・取り下げる・渡しの決まりを読む・ゲストに見せる相手を読む・変える）。
// 道具は今の口（op.ts の入口：上限→認証→役→権限の言葉→行の守り）を中で呼び、答えを toResult で写すだけ。
// 渡せる人・答える人・引き取れる人・二度押しの断り（E-HND-004・005）は口と DB の関数のまま（道具の側で役割を見ない）。
// 確かめの 3 つ（card confirm）は direct が真でない呼びでは書く口を呼ばず、下書きで読む口（operationIds の 2 つ目）だけを呼んで
//   structuredContent { draft: { tool, input, preview | handovers | current } } を返す。カードの「押す」は同じ道具を draft.input と direct: true で呼ぶ（D-191.11）。
//   ゲストに見せる相手の下書きは、読んだ current から名前の表 labels（id → 名前）も入れる（K-1608・口は増やさない）。
// 識別子の前後の空白と形・小文字は K-1516 の checkInput が見る（description の「uuid」が印・P5・P13）。ここでは整えない。
// 照らしの検査が字で読むので、1 つの道具は name → … → operationIds の順に字で書く（名前の参照・定数を使わない）。
import type { ApiReply, McpTool, ToolResult } from "../types.js";
import { toResult } from "../gate.js";
import { labelsOfRows } from "../ticket-labels.js";

type Input = Record<string, unknown>;

/** 渡した欄だけを新しい物に写す（渡さなかった欄は鍵ごと入れない） */
const pick = (input: Input, keys: readonly string[]): Input =>
  Object.fromEntries(keys.filter((k) => input[k] !== undefined).map((k) => [k, input[k]]));

/** query は渡した欄だけを字で */
const queryOf = (input: Input, keys: readonly string[]): Record<string, string> =>
  Object.fromEntries(keys.filter((k) => input[k] !== undefined).map((k) => [k, String(input[k])]));

/**
 * 口の message の差し込み（errors.json の文の {名前} など）を、同じ体の detail の値で埋めた写し（K1531-API-010：本文に相手の名前）。
 * 値の無い鍵・字か数でない値はそのまま残す。状態・番号・ほかの欄は変えない（判定を持たない・字を埋めるだけ）
 */
const filled = (r: ApiReply): ApiReply => {
  const b = r.body;
  if (b === null || typeof b !== "object" || Array.isArray(b)) return r;
  const body = b as Input;
  const message = body["message"];
  const detail = body["detail"];
  if (typeof message !== "string" || detail === null || typeof detail !== "object" || Array.isArray(detail)) return r;
  const d = detail as Input;
  const text = message.replace(/\{([^{}]+)\}/g, (m: string, k: string) => {
    const v = d[k];
    return typeof v === "string" || typeof v === "number" ? String(v) : m;
  });
  return text === message ? r : { status: r.status, body: { ...body, message: text } };
};

/** 口の答え → 道具の答え（差し込みを埋めてから toResult） */
const reply = (r: ApiReply, web: string): ToolResult => toResult(filled(r), web);

/** 本人が「そのまま」と言った呼び（カードの押すも同じ） */
const isDirect = (input: Input): boolean => input["direct"] === true;

/**
 * 下書きの答え：読む口が断ればその断りを、通れば { draft: { tool, input（direct を除いたまま）, <key>: 読む口の data } }。
 * 下書きはサーバーに置かない（押すは同じ道具を direct: true で呼ぶ）。
 */
const draftOf = (
  tool: string,
  input: Input,
  key: string,
  read: ApiReply,
  web: string,
  labels?: (value: unknown) => Record<string, string>,
): ToolResult => {
  if (read.status < 200 || read.status >= 300) return reply(read, web);
  const body = read.body;
  const value = body !== null && typeof body === "object" && "data" in body ? (body as Input)["data"] : body;
  const rest = Object.fromEntries(Object.entries(input).filter(([k]) => k !== "direct"));
  const draft = { tool, input: rest, [key]: value, ...(labels ? { labels: labels(value) } : {}) };
  return toResult({ status: 200, body: { draft } }, web);
};

/**
 * ゲストに見せる相手の下書きの名前の表（K-1608：カードが add・remove の id を名前で出す）。
 * 読んだ今の相手（shared・鍵 guest_group_id）と選べる相手（choices・鍵 id）から取る（口は増やさない）。名前の無い id は入れない（カードは「—」）
 */
const guestLabels =
  (input: Input) =>
  (current: unknown): Record<string, string> => {
    const c = current !== null && typeof current === "object" && !Array.isArray(current) ? (current as Input) : {};
    const ids = [input["add"], input["remove"]].flatMap((v) => (Array.isArray(v) ? v : []));
    return { ...labelsOfRows(c["shared"], "guest_group_id", ids), ...labelsOfRows(c["choices"], "id", ids) };
  };

const DIRECT = {
  type: "boolean",
  description: "本人が「そのまま」と言った時だけ真（カードで押した時も真）。無ければ下書きのカードを出すだけで書かない",
} as const;

export const tools: readonly McpTool[] = [
  {
    name: "list_ticket_handovers",
    title: "渡しを読む",
    description:
      "チケットの渡し（今の返事待ちと前の渡し）を新しい順に返します。状態・渡した人・相手・理由・できること（can）が載ります。そのチケットが見える人が読めます。",
    operationIds: ["listTicketHandovers"],
    readOnly: true,
    destructive: false,
    group: "view",
    card: null,
    inputSchema: {
      type: "object",
      properties: {
        ticket_id: { type: "string", description: "チケットの id（uuid）" },
        cursor: { type: "string", description: "続きを読むときの印（前の答えの next_cursor）" },
        limit: { type: "integer", description: "返す件数" },
      },
      required: ["ticket_id"],
      additionalProperties: false,
    },
    run: async (input, api, ctx) =>
      reply(
        await api("listTicketHandovers", {
          params: { id: String(input["ticket_id"]) },
          query: queryOf(input, ["cursor", "limit"]),
        }),
        ctx.openLink("/"),
      ),
  },
  {
    name: "create_ticket_handover",
    title: "チケットを渡す",
    description:
      "チケットを渡します。理由が要ります。pass＝人を選んで引き継いでもらう（相手が受けるまで担当者は今のまま）・offer＝担当者でない人が今の担当者に引き継ぎを申し出る（相手・グループ・返事の期限は選ばない）・distribute＝人かグループに配る（人に配ると担当者がすぐ替わる）。呼ぶと下書きのカードを出し、本人が押して送る。本人が『そのまま』と言った時だけ direct: true。",
    operationIds: ["createTicketHandover", "previewTicketHandover"],
    readOnly: false,
    destructive: false,
    group: "handover",
    card: "confirm",
    inputSchema: {
      type: "object",
      properties: {
        ticket_id: { type: "string", description: "渡すチケットの id（uuid）" },
        kind: {
          type: "string",
          description:
            "渡し方：pass（人を選んで引き継いでもらう・相手が受けるまで担当者は今のまま）・offer（担当者でない人が今の担当者に引き継ぎを申し出る）・distribute（人かグループに配る・人に配ると担当者がすぐ替わる）",
          enum: ["pass", "offer", "distribute"],
        },
        to_member_id: {
          type: "string",
          description: "渡す相手の人の id（uuid・pass と distribute（人へ）のとき・offer では入れない）",
        },
        to_scope_id: {
          type: "string",
          description: "配るグループの id（uuid・distribute（グループへ）のとき・offer では入れない）",
        },
        reason: { type: "string", description: "渡す理由（空白だけは不可）" },
        ask: { type: "string", description: "相手へのお願い（書き添え）" },
        reply_due: { type: "string", description: "返事の期限（日時・ISO 8601・offer では付けない）" },
        switch: { type: "object", description: "一緒に渡す物（children・links・group・axes）" },
        notify_managers: { type: "boolean", description: "マネージャーにも知らせるか" },
        replaces: { type: "string", description: "置き換える返事待ちの渡しの id（uuid・pass のとき）" },
        direct: DIRECT,
      },
      required: ["ticket_id", "kind", "reason"],
      additionalProperties: false,
    },
    run: async (input, api, ctx) => {
      const id = String(input["ticket_id"]);
      if (!isDirect(input)) {
        const read = await api("previewTicketHandover", { params: { id } });
        return draftOf("create_ticket_handover", input, "preview", read, ctx.openLink("/"));
      }
      return reply(
        await api("createTicketHandover", {
          params: { id },
          body: pick(input, [
            "kind",
            "to_member_id",
            "to_scope_id",
            "reason",
            "ask",
            "reply_due",
            "switch",
            "notify_managers",
            "replaces",
          ]),
        }),
        ctx.openLink("/"),
      );
    },
  },
  {
    name: "answer_ticket_handover",
    title: "渡しに答える",
    description:
      "自分あての渡しを受ける（accept）か断る（decline・理由が要る）。受けると担当者が自分に替わります。答えた渡しは戻せません。呼ぶと下書きのカードを出し、本人が押して送る。本人が『そのまま』と言った時だけ direct: true。",
    operationIds: ["answerTicketHandover", "listTicketHandovers"],
    readOnly: false,
    destructive: true,
    group: "handover",
    card: "confirm",
    inputSchema: {
      type: "object",
      properties: {
        ticket_id: { type: "string", description: "渡しのあるチケットの id（uuid・下書きで渡しを読む）" },
        handover_id: { type: "string", description: "答える渡しの id（uuid）" },
        decision: { type: "string", description: "accept（受ける）か decline（断る）", enum: ["accept", "decline"] },
        decline_reason: { type: "string", description: "断る理由（decline のときは要る）" },
        switch: { type: "object", description: "一緒に受ける物（children・links・group・axes）" },
        direct: DIRECT,
      },
      required: ["ticket_id", "handover_id", "decision"],
      additionalProperties: false,
    },
    run: async (input, api, ctx) => {
      if (!isDirect(input)) {
        const read = await api("listTicketHandovers", { params: { id: String(input["ticket_id"]) } });
        return draftOf("answer_ticket_handover", input, "handovers", read, ctx.openLink("/"));
      }
      return reply(
        await api("answerTicketHandover", {
          params: { id: String(input["handover_id"]) },
          body: pick(input, ["decision", "decline_reason", "switch"]),
        }),
        ctx.openLink("/"),
      );
    },
  },
  {
    name: "claim_ticket_handover",
    title: "配られた渡しを人に決める",
    description:
      "グループに配られた渡しを、グループの人に決めます。決めた人が担当者になります。グループを管理する人ができます。",
    operationIds: ["claimTicketHandover"],
    readOnly: false,
    destructive: false,
    group: "handover",
    card: null,
    inputSchema: {
      type: "object",
      properties: {
        handover_id: { type: "string", description: "配られた渡しの id（uuid）" },
        member_id: { type: "string", description: "担当者に決める人の id（uuid）" },
      },
      required: ["handover_id", "member_id"],
      additionalProperties: false,
    },
    run: async (input, api, ctx) =>
      reply(
        await api("claimTicketHandover", {
          params: { id: String(input["handover_id"]) },
          body: pick(input, ["member_id"]),
        }),
        ctx.openLink("/"),
      ),
  },
  {
    name: "remind_ticket_handover",
    title: "渡しの返事を促す",
    description: "返事待ちの渡しの相手に、返事を促す知らせを送ります。渡した人ができ、同じ日に 2 回は送れません。",
    operationIds: ["remindTicketHandover"],
    readOnly: false,
    destructive: false,
    group: "handover",
    card: null,
    inputSchema: {
      type: "object",
      properties: {
        handover_id: { type: "string", description: "促す渡しの id（uuid）" },
      },
      required: ["handover_id"],
      additionalProperties: false,
    },
    run: async (input, api, ctx) =>
      reply(
        await api("remindTicketHandover", { params: { id: String(input["handover_id"]) }, body: {} }),
        ctx.openLink("/"),
      ),
  },
  {
    name: "withdraw_ticket_handover",
    title: "渡しを取り下げる",
    description: "返事待ちの渡しを取り下げます。相手に取り下げた知らせが届きます。渡した人ができます。",
    operationIds: ["withdrawTicketHandover"],
    readOnly: false,
    destructive: false,
    group: "handover",
    card: null,
    inputSchema: {
      type: "object",
      properties: {
        handover_id: { type: "string", description: "取り下げる渡しの id（uuid）" },
      },
      required: ["handover_id"],
      additionalProperties: false,
    },
    run: async (input, api, ctx) =>
      reply(
        await api("withdrawTicketHandover", { params: { id: String(input["handover_id"]) }, body: {} }),
        ctx.openLink("/"),
      ),
  },
  {
    name: "list_handover_rules",
    title: "渡しの決まりを読む",
    description: "渡すときに一緒に切り替わる物の決まりを読みます。",
    operationIds: ["listHandoverRules"],
    readOnly: true,
    destructive: false,
    group: "settings_read",
    card: null,
    inputSchema: {
      type: "object",
      properties: {
        cursor: { type: "string", description: "続きを読むときの印（前の答えの next_cursor）" },
        limit: { type: "integer", description: "返す件数" },
      },
      additionalProperties: false,
    },
    run: async (input, api, ctx) =>
      reply(await api("listHandoverRules", { query: queryOf(input, ["cursor", "limit"]) }), ctx.openLink("/")),
  },
  {
    name: "list_ticket_guest_shares",
    title: "ゲストに見せる相手を読む",
    description:
      "チケットを見せているゲストのグループ（shared）と、選べるグループ（choices）、変えられるか（can_change）を返します。そのチケットが見える人が読めます。",
    operationIds: ["listTicketGuestShares"],
    readOnly: true,
    destructive: false,
    group: "view",
    card: null,
    inputSchema: {
      type: "object",
      properties: {
        ticket_id: { type: "string", description: "チケットの id（uuid）" },
        cursor: { type: "string", description: "続きを読むときの印（前の答えの next_cursor）" },
        limit: { type: "integer", description: "返す件数" },
      },
      required: ["ticket_id"],
      additionalProperties: false,
    },
    run: async (input, api, ctx) =>
      reply(
        await api("listTicketGuestShares", {
          params: { id: String(input["ticket_id"]) },
          query: queryOf(input, ["cursor", "limit"]),
        }),
        ctx.openLink("/"),
      ),
  },
  {
    name: "update_ticket_guest_shares",
    title: "ゲストに見せる相手を変える",
    description:
      "チケットを見せるゲストのグループを足す（add）・外す（remove）。足すとそのゲストに知らせが届き、外すとゲストから見えなくなります。見せる相手は 20 まで。呼ぶと下書きのカードを出し、本人が押して送る。本人が『そのまま』と言った時だけ direct: true。",
    operationIds: ["updateTicketGuestShares", "listTicketGuestShares"],
    readOnly: false,
    destructive: true,
    group: "handover",
    card: "confirm",
    inputSchema: {
      type: "object",
      properties: {
        ticket_id: { type: "string", description: "チケットの id（uuid）" },
        add: {
          type: "array",
          description: "見せるゲストのグループの id の並び（uuid）",
          items: { type: "string", description: "ゲストのグループの id（uuid）" },
        },
        remove: {
          type: "array",
          description: "外すゲストのグループの id の並び（uuid）",
          items: { type: "string", description: "ゲストのグループの id（uuid）" },
        },
        direct: DIRECT,
      },
      required: ["ticket_id"],
      additionalProperties: false,
    },
    run: async (input, api, ctx) => {
      const id = String(input["ticket_id"]);
      if (!isDirect(input)) {
        const read = await api("listTicketGuestShares", { params: { id } });
        return draftOf("update_ticket_guest_shares", input, "current", read, ctx.openLink("/"), guestLabels(input));
      }
      return reply(
        await api("updateTicketGuestShares", { params: { id }, body: pick(input, ["add", "remove"]) }),
        ctx.openLink("/"),
      );
    },
  },
];
