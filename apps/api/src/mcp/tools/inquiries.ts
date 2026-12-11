// K-1537 MCP の道具（M12・5 個）：運営への問い合わせ。
//   今の問い合わせの口（K-949〜K-952・K-950 の上げ終わりの受け口）を K-1516 の `api` と `ctx.send` で呼ぶだけ。
//   判定（認証・役・権限・行の守り・上限・字の上限）は口が持つ。道具は口の答えを toResult に通して返す。
//   添付は base64 で受け、解いて上げ先へ置き（ctx.send・関門 C1）、上げ終わった id を口に渡す（決め A1・answer=b738a900d1dd）。
//   ログ・答えの文に題・内容・ファイルの名前を出さない。
import type { ApiReply, CallApi, McpTool, ToolContext, ToolResult } from "../types.js";
import { toResult } from "../gate.js";

/** 1 回で付けられる添付の数と、解いた中身の合計（/mcp の体の上限 4.5MB に base64 の 4/3 倍で収まる大きさ） */
const MAX_FILES = 5;
const MAX_TOTAL_BYTES = 3 * 1024 * 1024;
const BASE64_RE = /^[A-Za-z0-9+/]*={0,2}$/;

/** 入力の欄の形（K-1516 の JsonProp を McpTool から引く） */
type Prop = McpTool["inputSchema"]["properties"][string];

const ATTACHMENTS_PROP: Prop = {
  type: "array",
  description:
    "添付するファイル（5 つまで・解いた中身の合計 3MB まで）。1 つは { name: ファイルの名前, content_type: 種類（image/png・application/pdf など）, content_base64: 中身を base64 にした字 }。",
  items: { type: "object", description: "{ name, content_type, content_base64 }" },
};

const INQUIRY_ID_PROP: Prop = { type: "string", description: "問い合わせの id（uuid）。list_my_inquiries の id。" };

/** Kaname の画面の元（末尾の / を外す）。住所は ctx.openLink だけで作る（PM の決め P3） */
const webOf = (ctx: ToolContext): string => ctx.openLink("/").replace(/\/+$/, "");

/** 口を呼ばずに返す道具の失敗（structuredContent なし） */
const refuse = (text: string): ToolResult => ({ content: [{ type: "text", text }], isError: true });

const isOk = (r: ApiReply): boolean => r.status >= 200 && r.status < 300;

interface Decoded {
  name: string;
  contentType: string;
  bytes: Buffer;
}
type Checked = { ok: true; files: Decoded[] } | { ok: false; result: ToolResult };
type Uploaded = { ok: true; ids: string[] } | { ok: false; result: ToolResult };

/** base64 の字を解く。base64 でない・解いて 0 バイトなら null */
function decode(s: unknown): Buffer | null {
  if (typeof s !== "string") return null;
  const t = s.replace(/\s+/g, "");
  if (t.length === 0 || t.length % 4 !== 0 || !BASE64_RE.test(t)) return null;
  const b = Buffer.from(t, "base64");
  return b.length > 0 ? b : null;
}

/** 口を呼ぶ前に、数・中身・合計の大きさを全部確かめる */
function checkAll(raw: unknown, ctx: ToolContext): Checked {
  const list = Array.isArray(raw) ? raw : [];
  if (list.length > MAX_FILES) return { ok: false, result: refuse(`添付は ${MAX_FILES} つまでです`) };
  const files: Decoded[] = [];
  for (const [i, x] of list.entries()) {
    const item = (x ?? {}) as Record<string, unknown>;
    const bytes = decode(item["content_base64"]);
    const name = item["name"];
    const contentType = item["content_type"];
    if (!bytes || typeof name !== "string" || typeof contentType !== "string")
      return { ok: false, result: refuse(`添付 ${i + 1} つ目の中身を読めません（base64 で渡してください）`) };
    files.push({ name, contentType, bytes });
  }
  const total = files.reduce((n, f) => n + f.bytes.length, 0);
  if (total > MAX_TOTAL_BYTES)
    return {
      ok: false,
      result: refuse(
        `Claude からの添付は合わせて 3MB までです。大きいファイルは Kaname の問い合わせの画面で付けてください：${ctx.openLink("/inquiry")}`,
      ),
    };
  return { ok: true, files };
}

/** 上げ先を求める口の答えから id・上げ先・上げ終わりの受け口を読む */
function targetOf(r: ApiReply): { id: string; upload: string; done: string } {
  const d = ((r.body ?? {}) as Record<string, unknown>)["data"] as Record<string, unknown> | undefined;
  const id = d?.["id"];
  const upload = d?.["upload_url"];
  const done = d?.["done_url"];
  if (typeof id !== "string" || typeof upload !== "string" || typeof done !== "string")
    throw new Error("uploadInquiryAttachment の答えの形が違う");
  return { id, upload, done };
}

/** 添付を 1 つずつ順に上げる（上げ先を求める → PUT → 上げ終わり）。どこかが 2xx でなければその答えを返し、残りを上げない */
async function uploadAll(raw: unknown, api: CallApi, ctx: ToolContext): Promise<Uploaded> {
  const checked = checkAll(raw, ctx);
  if (!checked.ok) return checked;
  const web = webOf(ctx);
  const ids: string[] = [];
  for (const f of checked.files) {
    const asked = await api("uploadInquiryAttachment", {
      body: { name: f.name, content_type: f.contentType, size: f.bytes.length },
    });
    if (!isOk(asked)) return { ok: false, result: toResult(asked, web) };
    const t = targetOf(asked);
    const put = await ctx.send(t.upload, { method: "PUT", headers: { "content-type": f.contentType }, body: f.bytes });
    if (!isOk(put)) return { ok: false, result: toResult(put, web) };
    const done = await ctx.send(t.done, { method: "POST" });
    if (!isOk(done)) return { ok: false, result: toResult(done, web) };
    ids.push(t.id);
  }
  return { ok: true, ids };
}

const hasAttachments = (input: Record<string, unknown>): boolean =>
  Array.isArray(input["attachments"]) && (input["attachments"] as unknown[]).length > 0;

export const tools: readonly McpTool[] = [
  {
    name: "list_my_inquiries",
    title: "自分の問い合わせを見る",
    description:
      "自分が Kaname の運営に送った問い合わせを新しい順に見ます（題・状態・運営の返事の有無）。返事が来ているかを確かめたいときに使います。続きは meta.next_cursor を cursor に渡します。",
    operationIds: ["listMyInquiries"],
    readOnly: true,
    destructive: false,
    group: "self",
    card: null,
    inputSchema: {
      type: "object",
      properties: {
        limit: { type: "integer", description: "1 回に返す件数（1〜200）" },
        cursor: { type: "string", description: "続きの鍵（前の答えの meta.next_cursor）" },
      },
      additionalProperties: false,
    },
    run: async (input, api, ctx) => {
      const query: Record<string, string> = {};
      if (input["limit"] !== undefined) query["limit"] = String(input["limit"]);
      if (typeof input["cursor"] === "string") query["cursor"] = input["cursor"];
      return toResult(await api("listMyInquiries", { query }), webOf(ctx));
    },
  },
  {
    name: "get_my_inquiry",
    title: "問い合わせを読む",
    description:
      "自分の問い合わせ 1 件を、運営とのやり取り（添付を含む）と一緒に読みます。読むと運営の返事は読んだことになります。",
    operationIds: ["getMyInquiry"],
    readOnly: true,
    destructive: false,
    group: "self",
    card: null,
    inputSchema: {
      type: "object",
      properties: { inquiry_id: INQUIRY_ID_PROP },
      required: ["inquiry_id"],
      additionalProperties: false,
    },
    run: async (input, api, ctx) =>
      toResult(await api("getMyInquiry", { params: { id: String(input["inquiry_id"]) } }), webOf(ctx)),
  },
  {
    name: "create_inquiry",
    title: "運営に問い合わせる",
    description:
      "Kaname の運営に新しい問い合わせを送ります（運営に届きます）。使い方・困りごと・請求などを聞きたいときに使います。送る前に本人に題と内容（添付があればそれも）を見せて確かめてください。同じ物を 2 回呼ぶと 2 件になります。",
    operationIds: ["createInquiry", "uploadInquiryAttachment"],
    readOnly: false,
    destructive: true,
    group: "self",
    card: null,
    inputSchema: {
      type: "object",
      properties: {
        topic: {
          type: "string",
          description: "種類（usage 使い方・trouble 困りごと・billing 請求・other そのほか）",
          enum: ["usage", "trouble", "billing", "other"],
        },
        title: { type: "string", description: "題（100 字まで）" },
        body: { type: "string", description: "内容（4000 字まで）" },
        attachments: ATTACHMENTS_PROP,
      },
      required: ["topic", "title", "body"],
      additionalProperties: false,
    },
    run: async (input, api, ctx) => {
      const body: Record<string, unknown> = { topic: input["topic"], title: input["title"], body: input["body"] };
      if (hasAttachments(input)) {
        const up = await uploadAll(input["attachments"], api, ctx);
        if (!up.ok) return up.result;
        body["attachment_ids"] = up.ids;
      }
      return toResult(await api("createInquiry", { body }), webOf(ctx));
    },
  },
  {
    name: "post_inquiry_message",
    title: "問い合わせに続きを書く",
    description:
      "自分の問い合わせに続きを書きます（運営に届きます）。済みにした問い合わせに書くと開き直ります。送る前に本人に文面（添付があればそれも）を見せて確かめてください。",
    operationIds: ["postInquiryMessage", "uploadInquiryAttachment"],
    readOnly: false,
    destructive: true,
    group: "self",
    card: null,
    inputSchema: {
      type: "object",
      properties: {
        inquiry_id: INQUIRY_ID_PROP,
        body: { type: "string", description: "書く内容（4000 字まで）" },
        attachments: ATTACHMENTS_PROP,
      },
      required: ["inquiry_id", "body"],
      additionalProperties: false,
    },
    run: async (input, api, ctx) => {
      const body: Record<string, unknown> = { body: input["body"] };
      if (hasAttachments(input)) {
        const up = await uploadAll(input["attachments"], api, ctx);
        if (!up.ok) return up.result;
        body["attachment_ids"] = up.ids;
      }
      return toResult(
        await api("postInquiryMessage", { params: { id: String(input["inquiry_id"]) }, body }),
        webOf(ctx),
      );
    },
  },
  {
    name: "resolve_my_inquiry",
    title: "問い合わせを解決にする",
    description:
      "自分の問い合わせを済み（解決）にします。困りごとが解決したときに使います。済みにした後も続きを書けば開き直ります。",
    operationIds: ["resolveMyInquiry"],
    readOnly: false,
    destructive: false,
    group: "self",
    card: null,
    inputSchema: {
      type: "object",
      properties: { inquiry_id: INQUIRY_ID_PROP },
      required: ["inquiry_id"],
      additionalProperties: false,
    },
    run: async (input, api, ctx) =>
      toResult(await api("resolveMyInquiry", { params: { id: String(input["inquiry_id"]) }, body: {} }), webOf(ctx)),
  },
];
