// K-1521 確かめのカード：道具の答え（下書き・押した答え・断り）→ カードの形（純粋な関数・React も器も読まない・試験が読む）。
//   読み方の順は 11_tickets/K-1521.md「答え → 形」のまま：① 答えがまだ（取りやめ・つなぎの失敗・読み込み中）② 押した答え
//   ③ 控えの送った後 ④ 断り ⑤ 下書き ⑥ 下書きの無い 2xx（戻す・「そのまま」で直に作った）。道具ごとの字は confirm-kinds.ts。
//   断りの読み分けは K-1519 の outcomeOf（字では読まない・プランは code MCP_PLAN_CLOSED）。
//   何件かをまとめて作る・直す（K-1608・create_tickets・update_tickets）は、同じ読み方で決めた形に行の並び（rows）を足す。字と行は confirm-batch.ts。
import { outcomeOf } from "../../lib/outcome";
import { BATCH_KINDS, isBatch, retryCall, withBatch, type ConfirmRow } from "./confirm-batch";
import {
  INVALID_WHY,
  KINDS,
  checkFields,
  isRec,
  numberOf,
  rec,
  str,
  timeText,
  todayOf,
  type Kind,
  type KindCtx,
  type RawFact,
  type Rec,
  type Target,
} from "./confirm-kinds";

export interface ToolReply {
  isError?: boolean;
  structuredContent?: Record<string, unknown>;
  content?: readonly { type: string; text?: string }[];
}
export type Phase = { at: "shown" } | { at: "sending" } | { at: "pressed"; reply: ToolReply } | { at: "lost" };
export interface CardMemory {
  last: { target: string | null; input: Record<string, unknown> } | null;
  done: { reply: ToolReply; at: string } | null;
}
export interface ShapeInput {
  tool: string | null;
  args: Record<string, unknown> | null;
  reply: ToolReply | null;
  phase: Phase;
  stopped: "cancelled" | "failed" | null;
  now: Date;
  memory: CardMemory;
}
export interface Fact {
  label: string;
  value: string;
  before?: string;
  mark?: { tone: "fixed" | "bad"; text: string };
}
export interface ConfirmAct {
  key: "open" | "press" | "retry" | "redraft" | "login" | "reread";
  label: string;
  variant: "primary" | "outlined" | "danger";
  off: boolean;
  path?: string;
  query?: readonly (readonly [string, string])[];
}
export type ConfirmState =
  | "loading"
  | "draft"
  | "sending"
  | "done"
  | "conflict"
  | "send-error"
  | "refused"
  | "notfound"
  | "off-plan"
  | "auth"
  | "read-error"
  | "cancelled"
  | "failed"
  | "unknown";
export interface ConfirmView {
  state: ConfirmState;
  title: string;
  sub: string | null;
  badge: { tone: "success" | "warning"; text: string } | null;
  facts: Fact[];
  /** 何件かの道具の行の並び（K-1608）。1 本の道具の形には無い */
  rows?: ConfirmRow[];
  acts: ConfirmAct[];
  why: string | null;
  note: string | null;
  sent: string | null;
  callout: { title: string; body: string } | null;
  skel: boolean;
  busy: boolean;
}
export interface ToolCall {
  name: string;
  arguments: Record<string, unknown>;
}

/** 確かめのカードを出す道具（表の並び） */
export const CONFIRM_TOOLS: readonly string[] = [
  "create_ticket",
  "update_ticket",
  "update_ticket_body",
  "complete_ticket",
  "delete_ticket",
  "restore_ticket_version",
  "restore_ticket_items",
  "create_ticket_handover",
  "answer_ticket_handover",
  "update_ticket_guest_shares",
  "accept_client_request",
  "decline_client_request",
  "reply_client_request",
  "invite_members",
];

const ROLE_WHY = "できるようにするには、ワークスペースの管理者に役割を頼んでください";
const MAX_FACTS = 5;
const BLANK: Omit<ConfirmView, "state" | "title" | "sub" | "facts" | "acts"> = {
  badge: null,
  why: null,
  note: null,
  sent: null,
  callout: null,
  skel: false,
  busy: false,
};

// ---------------------------------------------------------------- 読む

const kindOf = (tool: string | null): Kind | null => {
  if (tool === null) return null;
  if (isBatch(tool)) return BATCH_KINDS[tool] ?? null;
  return CONFIRM_TOOLS.includes(tool) ? (KINDS[tool] ?? null) : null;
};
const draftOf = (reply: ToolReply | null): Rec | null =>
  reply === null || reply.isError === true ? null : rec(reply.structuredContent?.["draft"]);

/** 道具の名前：器から来た名前が 14 個に在ればそれ・無ければ draft.tool */
function toolOf(tool: string | null, reply: ToolReply | null): string | null {
  if (kindOf(tool) !== null) return tool;
  const fromDraft = str(draftOf(reply)?.["tool"]);
  return kindOf(fromDraft) !== null ? fromDraft : null;
}

function labelsOf(draft: Rec): Readonly<Record<string, string>> {
  const l = rec(draft["labels"]);
  if (l === null) return {};
  return Object.fromEntries(Object.entries(l).filter((e): e is [string, string] => typeof e[1] === "string"));
}

function ctxOf(tool: string, args: Record<string, unknown> | null, reply: ToolReply | null, now: Date): KindCtx {
  const draft = draftOf(reply);
  const input = draft === null ? (args ?? {}) : (rec(draft["input"]) ?? draft);
  return { tool, draft, input, labels: draft === null ? null : labelsOf(draft), today: todayOf(now) };
}

const textOf = (r: ToolReply): string =>
  r.content?.find((x) => x.type === "text" && typeof x.text === "string")?.text ?? "";
const statusOf = (r: ToolReply): number | null => {
  const s = r.structuredContent?.["status"];
  return typeof s === "number" ? s : null;
};
const outcome = (r: ToolReply) =>
  outcomeOf({
    ...(r.isError === undefined ? {} : { isError: r.isError }),
    ...(r.structuredContent === undefined ? {} : { structuredContent: r.structuredContent }),
  });
const dataOf = (r: ToolReply): Rec => {
  const d = r.structuredContent?.["data"];
  return isRec(d) ? d : {};
};

// ---------------------------------------------------------------- 形の部品

function finish(facts: readonly RawFact[]): Fact[] {
  const shown =
    facts.length > MAX_FACTS
      ? [...facts.slice(0, MAX_FACTS - 1), { label: "ほか", value: `${facts.length - (MAX_FACTS - 1)} 件` }]
      : facts;
  return shown.map((f) => ({
    label: f.label,
    value: f.value,
    ...(f.before === undefined ? {} : { before: f.before }),
    ...(f.mark === undefined ? {} : { mark: { tone: f.mark.tone, text: f.mark.text } }),
  }));
}

const openAct = (t: Target, off: boolean, label = "Kaname で開く"): ConfirmAct => ({
  key: "open",
  label,
  variant: "outlined",
  off,
  path: t.path,
  ...(t.query === undefined ? {} : { query: t.query }),
});

function pressActs(kind: Kind, c: KindCtx, off: boolean): ConfirmAct[] {
  const p = kind.press(c);
  return [
    openAct(kind.open(c), false),
    ...(p === null ? [] : [{ key: "press" as const, label: p.label, variant: p.variant, off }]),
  ];
}

const subOf = (kind: Kind, c: KindCtx): string => {
  const n = numberOf(c);
  return n === null ? kind.sub : `${n}・${kind.sub}`;
};

const failOf = (kind: Kind, c: KindCtx): string => kind.press(c)?.fail ?? "送れませんでした";

/** 下書きの頭と値（押した後の形が共通で使う） */
const head = (kind: Kind, c: KindCtx) => ({ title: kind.title(c), sub: subOf(kind, c), facts: finish(kind.facts(c)) });

const UNKNOWN: ConfirmView = {
  ...BLANK,
  state: "unknown",
  title: "この下書きは表示できません",
  sub: "Kaname で開いて確かめてください",
  facts: [],
  acts: [openAct({ path: "/" }, false)],
};
const FAILED: ConfirmView = {
  ...BLANK,
  state: "failed",
  title: "カードを表示できませんでした",
  sub: "Claude の会話の中で開き直してください。",
  facts: [],
  acts: [],
};
const AUTH: ConfirmView = {
  ...BLANK,
  state: "auth",
  title: "Kaname へのログインが切れました",
  sub: "もう一度ログインすると、この下書きの続きから使えます。下書きはまだ Kaname に書いていません",
  facts: [],
  acts: [{ key: "login", label: "Kaname にログインする", variant: "primary", off: false, path: "/login" }],
};

// ---------------------------------------------------------------- ① 答えがまだ

function beforeReply(i: ShapeInput): ConfirmView {
  if (i.stopped === "failed") return FAILED;
  const tool = toolOf(i.tool, null);
  const kind = kindOf(tool);
  const c = tool === null ? null : ctxOf(tool, i.args, null, i.now);
  if (i.stopped === "cancelled") {
    return {
      ...BLANK,
      state: "cancelled",
      title: "読み込みを取りやめました",
      sub: "もう一度読むと、下書きを表示します。",
      facts: [],
      acts: [
        { key: "reread", label: "もう一度読む", variant: "outlined", off: kind === null },
        openAct(kind === null || c === null ? { path: "/" } : kind.open(c), false),
      ],
    };
  }
  if (kind === null || c === null) {
    return {
      ...BLANK,
      state: "loading",
      title: "下書きを読み込んでいます",
      sub: null,
      facts: [],
      acts: [openAct({ path: "/" }, true)],
      skel: true,
    };
  }
  return {
    ...BLANK,
    state: "loading",
    title: kind.title(c),
    sub: subOf(kind, c),
    facts: [],
    acts: pressActs(kind, c, true).map((a) => ({ ...a, off: true })),
    skel: true,
  };
}

// ---------------------------------------------------------------- 断り（下書きの呼び・押した答えで共通）

function refusedView(kind: Kind, c: KindCtx, why: string, extra: Partial<ConfirmView> = {}): ConfirmView {
  return { ...BLANK, state: "refused", ...head(kind, c), acts: pressActs(kind, c, true), why, ...extra };
}

/** プラン・401・404・open_url・403 の断り。当たらなければ null */
function shared(kind: Kind, c: KindCtx, r: ToolReply): ConfirmView | null {
  const o = outcome(r);
  const text = textOf(r);
  if (o === "plan") {
    return {
      ...BLANK,
      state: "off-plan",
      ...head(kind, c),
      acts: pressActs(kind, c, true),
      why: `今のプランでは、Claude から${kind.plan}。プランは管理者が Kaname で変えられます`,
    };
  }
  if (o === "auth") return AUTH;
  if (o === "notfound") {
    const what = kind.request ? "依頼" : "チケット";
    const n = numberOf(c);
    return {
      ...BLANK,
      state: "notfound",
      title: `${what}を開けません`,
      sub: `${n ?? `その${what}`}${n === null ? "" : " "}は見つからないか、見る権限がありません。番号を確かめて、会話でもう一度頼んでください`,
      facts: [],
      acts: [openAct({ path: kind.request ? "/requests" : "/tickets" }, false, `Kaname で${what}を探す`)],
    };
  }
  const openUrl = str(r.structuredContent?.["open_url"]);
  if (openUrl !== null && /^https?:\/\//.test(openUrl)) {
    const p = kind.press(c);
    return refusedView(kind, c, text, {
      acts: [
        openAct({ path: openUrl }, false),
        ...(p === null ? [] : [{ key: "press" as const, label: p.label, variant: p.variant, off: true }]),
      ],
    });
  }
  if (o === "forbidden") {
    const why = r.structuredContent?.["code"] === "FORBIDDEN" ? `${text}。${ROLE_WHY}` : text;
    return refusedView(kind, c, why);
  }
  return null;
}

function draftRefusal(kind: Kind, c: KindCtx, r: ToolReply): ConfirmView {
  const s = shared(kind, c, r);
  if (s !== null) return s;
  const status = statusOf(r);
  if (status === 400 || status === 409 || status === 422) return refusedView(kind, c, textOf(r));
  return {
    ...BLANK,
    state: "read-error",
    title: "下書きを読めませんでした",
    sub: textOf(r),
    facts: [],
    acts: [{ key: "reread", label: "もう一度読む", variant: "primary", off: false }],
  };
}

// ---------------------------------------------------------------- ② 押した答え・③ 送った後

function sendError(kind: Kind, c: KindCtx, body: string): ConfirmView {
  return {
    ...BLANK,
    state: "send-error",
    ...head(kind, c),
    acts: [openAct(kind.open(c), false), { key: "retry", label: "もう一度送る", variant: "primary", off: false }],
    callout: { title: failOf(kind, c), body },
  };
}

function doneView(kind: Kind, c: KindCtx, data: Rec, at: Date): ConfirmView {
  const d = kind.done(c, data);
  const t = rec(data["ticket"]);
  const tk = rec(c.draft?.["ticket"]);
  const num = str(data["number"]) ?? str(t?.["number"]) ?? numberOf(c);
  const name = str(data["title"]) ?? str(t?.["title"]) ?? d.itemTitle ?? str(tk?.["title"]);
  return {
    ...BLANK,
    state: "done",
    title: num !== null && name !== null ? `${num} ${name}` : kind.title(c),
    sub: null,
    badge: { tone: d.badge.tone, text: d.badge.text },
    facts: finish(d.facts),
    acts: [openAct(d.open, false)],
    sent: d.sent(timeText(at)),
  };
}

function pressedView(kind: Kind, c: KindCtx, r: ToolReply, now: Date): ConfirmView {
  if (r.structuredContent?.["code"] === "HOST_CALL_FAILED") {
    return sendError(kind, c, `Kaname とつながりませんでした。${kind.pending}`);
  }
  if (r.isError !== true) return doneView(kind, c, dataOf(r), now);
  const s = shared(kind, c, r);
  if (s !== null) return s;
  const status = statusOf(r);
  const text = textOf(r);
  if (status === 409) {
    return {
      ...BLANK,
      state: "conflict",
      ...head(kind, c),
      acts: [
        openAct(kind.open(c), false),
        { key: "redraft", label: "出し直してもらう", variant: "primary", off: false },
      ],
      callout: { title: failOf(kind, c), body: `${text}。Kaname には何も書いていません` },
      note: "今の値で案を作り直すよう会話に送ります",
    };
  }
  if (status === 400 || status === 422) {
    return refusedView(kind, c, "直す所を会話で Claude に伝えてください", {
      callout: { title: failOf(kind, c), body: text },
    });
  }
  return sendError(kind, c, text);
}

// ---------------------------------------------------------------- ⑤ 下書き

const targetOf = (input: Readonly<Record<string, unknown>>): string | null =>
  str(input["ticket_id"]) ?? str(input["id"]);
const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);

/** 「直しました」：同じ下書きの続き（相手が同じ・相手の無い作るは前と同じ題名）で、値の元の欄が前と違う */
function withFixed(facts: readonly RawFact[], c: KindCtx, last: CardMemory["last"]): readonly RawFact[] {
  if (last === null) return facts;
  const target = targetOf(c.input);
  if (target !== null) {
    if (last.target !== target) return facts;
  } else {
    const before = str(last.input["title"])?.trim();
    const now = str(c.input["title"])?.trim();
    if (before === undefined || now === undefined || before !== now) return facts;
  }
  return facts.map((f) =>
    f.src !== undefined && f.mark === undefined && !same(last.input[f.src], c.input[f.src])
      ? { ...f, mark: { tone: "fixed", text: "直しました" } }
      : f,
  );
}

function draftView(kind: Kind, c: KindCtx, memory: CardMemory, sending: boolean): ConfirmView {
  const p = kind.press(c);
  if (sending) {
    return {
      ...BLANK,
      state: "sending",
      ...head(kind, c),
      acts: [
        openAct(kind.open(c), true),
        ...(p === null ? [] : [{ key: "press" as const, label: p.sending, variant: p.variant, off: true }]),
      ],
      note: p === null ? null : `閉じても${p.label}のは 1 回だけです`,
      busy: true,
    };
  }
  let facts = withFixed(kind.facts(c), c, memory.last);
  let why = kind.block(c);
  if (why === null && kind.checksFields) {
    const checked = checkFields(facts, c);
    facts = checked.facts;
    if (checked.bad) why = INVALID_WHY;
  }
  return {
    ...BLANK,
    state: "draft",
    title: kind.title(c),
    sub: subOf(kind, c),
    facts: finish(facts),
    acts: pressActs(kind, c, why !== null),
    why,
  };
}

// ---------------------------------------------------------------- 出す物

/** 押した答え（押した後・控え・「そのまま」で直に書いた答え）。下書きのままなら null（何件かの道具の行の状態に使う） */
function outcomeReply(i: ShapeInput, c: KindCtx): ToolReply | null {
  if (i.phase.at === "pressed") return i.phase.reply;
  if (i.phase.at === "lost") return null;
  if (i.memory.done !== null) return i.memory.done.reply;
  return i.reply !== null && c.draft === null ? i.reply : null;
}

export function confirmView(i: ShapeInput): ConfirmView {
  const view = plainView(i);
  const tool = toolOf(i.tool, i.reply);
  if (tool === null || !isBatch(tool) || i.reply === null) return view;
  const c = ctxOf(tool, i.args, i.reply, i.now);
  return withBatch(view, c, outcomeReply(i, c));
}

function plainView(i: ShapeInput): ConfirmView {
  if (i.reply === null) return beforeReply(i);
  const tool = toolOf(i.tool, i.reply);
  const kind = kindOf(tool);
  if (tool === null || kind === null) return UNKNOWN;
  const c = ctxOf(tool, i.args, i.reply, i.now);
  if (i.phase.at === "pressed") return pressedView(kind, c, i.phase.reply, i.now);
  if (i.phase.at === "lost") return sendError(kind, c, `Kaname とつながりませんでした。${kind.pending}`);
  if (i.memory.done !== null) {
    const at = new Date(i.memory.done.at);
    return doneView(kind, c, dataOf(i.memory.done.reply), Number.isNaN(at.getTime()) ? i.now : at);
  }
  if (i.reply.isError === true) return draftRefusal(kind, c, i.reply);
  if (c.draft !== null) return draftView(kind, c, i.memory, i.phase.at === "sending");
  return doneView(kind, c, dataOf(i.reply), i.now);
}

/** カードが使う道具の名前（器の名前が 14 個に在ればそれ・無ければ draft.tool・どちらも無ければ null） */
export const confirmTool = (tool: string | null, reply: ToolReply | null): string | null => toolOf(tool, reply);

/** 押す（もう一度送る）呼び。下書きでない答えは null。何件かの道具は、前の答え（after）にできなかった行が在ればその行だけを送る */
export function pressCall(tool: string, reply: ToolReply | null, after: ToolReply | null = null): ToolCall | null {
  const kind = kindOf(tool);
  if (kind === null || draftOf(reply) === null) return null;
  const call = kind.call(ctxOf(tool, null, reply, new Date()));
  return call === null || !isBatch(tool) ? call : retryCall(call, after);
}

export function rereadCall(tool: string, args: Record<string, unknown> | null): ToolCall {
  return { name: tool, arguments: args ?? {} };
}

/** 「出し直してもらう」が会話に送る字 */
export function redraftText(tool: string, reply: ToolReply | null): string {
  const kind = kindOf(tool);
  const n = kind === null ? null : numberOf(ctxOf(tool, null, reply, new Date()));
  const verb = kind?.verb ?? "直す";
  return `${n === null ? "このチケットの" : `${n} の`}${verb}案を、今の値でもう一度作ってください`;
}

/** 押した答えの控えの鍵：合言葉 → request_id → 道具の名前と input */
export function memoryKey(tool: string, args: Record<string, unknown> | null, reply: ToolReply | null): string {
  const draft = draftOf(reply);
  const token = str(draft?.["draft_token"]);
  if (token !== null) return `kaname.confirm.done.${token}`;
  const requestId = str(draft?.["request_id"]);
  if (requestId !== null) return `kaname.confirm.done.${requestId}`;
  return `kaname.confirm.done.${tool}.${JSON.stringify(draft?.["input"] ?? args ?? {})}`;
}

/** 前の下書きの控え（「直しました」）の鍵 */
export const lastKey = (tool: string): string => `kaname.confirm.last.${tool}`;

/** 控えに書く今の下書き（相手と入力） */
export function lastOf(
  tool: string,
  args: Record<string, unknown> | null,
  reply: ToolReply | null,
): CardMemory["last"] {
  const draft = draftOf(reply);
  if (draft === null || kindOf(tool) === null) return null;
  const c = ctxOf(tool, args, reply, new Date());
  return { target: targetOf(c.input), input: { ...c.input } };
}
