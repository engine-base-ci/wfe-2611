// K-1522 カード「実行の進み」の読み替え（純な関数・画面も主も触らない）。
//   道具の答え 1 つ（K-1532 の getTicketClaudeRun の体 { data: ClaudeRunView }・run_start・run_progress・run_result も同じ形）と、
//   カードの中だけの印（送った・止めるの確かめ・失敗・記録の面）から、下絵 v105-claude-cards の 19 状態の 1 つと、出す字を決める。
//   境界で形を確かめ、合わなければ「読めない」（落ちない）。断りは K-1519 の outcomeOf で読む（字で読み分けない）。
import type { BadgeTone } from "@/components/k/badge";
import type { CalloutTone } from "@/components/k/notice";
import { outcomeOf, type ToolResultLike } from "../../build/outcome";

// ---- 答えの形（K-1532 の ClaudeRunView・境界で確かめる） ----

const RUN_STATUS = ["running", "asking", "done", "stopped", "failed"] as const;
type RunStatus = (typeof RUN_STATUS)[number];
const WHYS = ["role", "stage", "busy", "empty"] as const;
type Why = (typeof WHYS)[number];

export interface Person {
  id: string;
  name: string;
}
export interface TicketPart {
  id: string;
  number: string;
  title: string;
  assignee: Person | null;
}
export interface RunEvent {
  at: string;
  kind: string;
  text: string;
}
export interface RunPart {
  id: string;
  status: RunStatus;
  by: Person;
  started_at: string;
  last_report_at: string | null;
  finished_at: string | null;
  stopped_reason: string | null;
  asking: string | null;
  events_total: number;
  events: readonly RunEvent[];
  result: { checks_ok: number; checks_total: number } | null;
}
export interface RunView {
  ticket: TicketPart;
  todo: { total: number; items: readonly { text: string }[] };
  checks: { total: number; items: readonly { title: string }[] };
  run: RunPart | null;
  busy: { agent: "pc" | "claude"; by: Person } | null;
  can: { start: boolean; why: Why | null; stop: boolean };
}

type Obj = Record<string, unknown>;
const isObj = (x: unknown): x is Obj => typeof x === "object" && x !== null && !Array.isArray(x);
const isStr = (x: unknown): x is string => typeof x === "string";
const isNum = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);
const isTime = (x: unknown): x is string => isStr(x) && !Number.isNaN(Date.parse(x));
const strOrNull = (x: unknown): x is string | null => x === null || isStr(x);
const timeOrNull = (x: unknown): x is string | null => x === null || isTime(x);

function person(x: unknown): Person | null {
  return isObj(x) && isStr(x.id) && isStr(x.name) ? { id: x.id, name: x.name } : null;
}

function ticketOf(x: unknown): TicketPart | null {
  if (!isObj(x) || !isStr(x.id) || !isStr(x.number) || !isStr(x.title)) return null;
  if (x.assignee !== null && !person(x.assignee)) return null;
  return { id: x.id, number: x.number, title: x.title, assignee: x.assignee === null ? null : person(x.assignee) };
}

function listOf<T>(x: unknown, one: (v: unknown) => T | null): T[] | null {
  if (!Array.isArray(x)) return null;
  const out = x.map(one);
  return out.every((v): v is T => v !== null) ? out : null;
}

const eventOf = (x: unknown): RunEvent | null =>
  isObj(x) && isTime(x.at) && isStr(x.kind) && isStr(x.text) ? { at: x.at, kind: x.kind, text: x.text } : null;

function resultOf(x: unknown): RunPart["result"] | undefined {
  if (x === null) return null;
  return isObj(x) && isNum(x.checks_ok) && isNum(x.checks_total)
    ? { checks_ok: x.checks_ok, checks_total: x.checks_total }
    : undefined;
}

function runOf(x: unknown): RunPart | null | undefined {
  if (x === null) return null;
  if (!isObj(x) || !isStr(x.id) || !(RUN_STATUS as readonly unknown[]).includes(x.status)) return undefined;
  const by = person(x.by);
  const events = listOf(x.events, eventOf);
  const result = resultOf(x.result);
  const ok =
    by &&
    events &&
    result !== undefined &&
    isTime(x.started_at) &&
    timeOrNull(x.last_report_at) &&
    timeOrNull(x.finished_at) &&
    strOrNull(x.stopped_reason) &&
    strOrNull(x.asking) &&
    isNum(x.events_total);
  if (!ok) return undefined;
  return {
    id: x.id,
    status: x.status as RunStatus,
    by,
    started_at: x.started_at as string,
    last_report_at: x.last_report_at as string | null,
    finished_at: x.finished_at as string | null,
    stopped_reason: x.stopped_reason as string | null,
    asking: x.asking as string | null,
    events_total: x.events_total as number,
    events,
    result,
  };
}

function busyOf(x: unknown): RunView["busy"] | undefined {
  if (x === null) return null;
  const by = isObj(x) ? person(x.by) : null;
  return isObj(x) && by && (x.agent === "pc" || x.agent === "claude") ? { agent: x.agent, by } : undefined;
}

function canOf(x: unknown): RunView["can"] | null {
  if (!isObj(x) || typeof x.start !== "boolean" || typeof x.stop !== "boolean") return null;
  if (x.why !== null && !(WHYS as readonly unknown[]).includes(x.why)) return null;
  return { start: x.start, why: x.why as Why | null, stop: x.stop };
}

/** structuredContent { data: ClaudeRunView } を確かめて読む（合わなければ null） */
export function parseView(sc: unknown): RunView | null {
  const d = isObj(sc) ? sc.data : undefined;
  if (!isObj(d) || !isObj(d.todo) || !isObj(d.checks)) return null;
  const ticket = ticketOf(d.ticket);
  const todoItems = listOf(d.todo.items, (x) => (isObj(x) && isStr(x.text) ? { text: x.text } : null));
  const checkItems = listOf(d.checks.items, (x) => (isObj(x) && isStr(x.title) ? { title: x.title } : null));
  const run = runOf(d.run);
  const busy = busyOf(d.busy);
  const can = canOf(d.can);
  if (!ticket || !todoItems || !checkItems || run === undefined || busy === undefined || !can) return null;
  if (!isNum(d.todo.total) || !isNum(d.checks.total)) return null;
  return {
    ticket,
    todo: { total: d.todo.total, items: todoItems },
    checks: { total: d.checks.total, items: checkItems },
    run,
    busy,
    can,
  };
}

// ---- 決めた字（試験が字で見る） ----

export const T = {
  cardTitle: "実行の進み",
  tools: "Kaname を読む・書く・記録する",
  none: "まだありません",
  noText: "（字がありません）",
  started: "仕事を始めました",
  waitStart: "Claude が仕事を始めるのを待っています",
  sentNote: "1 分たっても始まらないときは、会話に送った文を確かめてください",
  output: "Kaname の成果物に入れました",
  stoppedNote: "この後 Claude がこのチケットに書こうとしても Kaname が断ります",
  failed: "Claude の仕事が止まりました",
  stopConfirm:
    "止めると Kaname に止めた印が付き、Claude はこのチケットに書けなくなります。この会話にも「止めて」を送ります。途中までの記録と書いた物は残ります",
  planTitle: "Claude に頼めません",
  planWhy: "いまのプランでは Claude に頼めません。ワークスペースの管理者がプランを変えると使えます",
  authTitle: "Kaname へのログインが切れました",
  authText: "もう一度ログインすると、続きから使えます",
  noWeb: "Kaname の場所を受け取れませんでした。会話でもう一度頼んでください。",
  readFailed: "読み込めませんでした。通信を確かめて、もう一度読んでください",
  notFound: "このチケットは見られません（消されたか、見る権限がありません）",
  sendFailed: "会話に送れませんでした。文を写して、会話の欄に貼って送ってください",
  stopFailed:
    "Kaname に止めた印を付けられませんでした。会話には「止めて」を送っていません。もう一度止めるか、Kaname で止めてください",
  stopSendFailed:
    "会話に「止めて」を送れませんでした。Kaname には止めた印が付いているので、Claude はこのチケットに書けません",
  openFailed: "Kaname を開けませんでした。もう一度押してください",
  copied: "写しました",
  copyFailed: "写せませんでした。会話に送る文を選んで写してください",
} as const;

const KIND: Readonly<Record<string, string>> = {
  start: "記録",
  note: "記録",
  read: "読んだ",
  wrote: "書いた",
  ask: "聞いた",
  result: "結果",
  stop: "止めた",
  failed: "止まった",
  timeout: "止まった",
};
export const kindLabel = (k: string): string => KIND[k] ?? "記録";

export const askPrompt = (t: TicketPart): string =>
  `${t.number}「${t.title}」の実施事項を、Kaname の道具で進めてください。終わったら確認項目で確かめ、成果物と記録を Kaname に残して、承認を待ってください。`;

export const stopWhy = (name: string): string => `止められるのは頼んだ${name}さんとワークスペースの管理者だけです`;

/** 頼めない訳（can.why） */
export function offWhy(v: RunView): string {
  switch (v.can.why) {
    case "empty":
      return "実施事項が無いので、Claude に頼めません。Kaname で実施事項を書くと頼めます";
    case "role":
      return `このチケットに書ける人だけが頼めます（あなたは閲覧のみ）。${
        v.ticket.assignee ? `担当者の${v.ticket.assignee.name}さんに頼んでください` : "書ける人に頼んでください"
      }`;
    case "busy":
      return `${v.busy?.by.name ?? "ほかの人"}のAI（PC）がこのチケットで作っています。終わるか止めてから頼めます`;
    default:
      return "いまの段では Claude に頼めません。作る前・作っている・止めているチケットで頼めます";
  }
}

export type RunStateId =
  | "run-loading"
  | "run-before"
  | "run-sent"
  | "run-running"
  | "run-asking"
  | "run-stop-confirm"
  | "run-stopped"
  | "run-failed"
  | "run-done"
  | "run-records"
  | "run-empty"
  | "run-off-plan"
  | "run-off-role"
  | "run-off-busy"
  | "run-off-stop"
  | "run-error-read"
  | "run-error-send"
  | "run-error-stop"
  | "run-auth";

/** 読み直す状態（10 秒ごとに run_get・D-191.16 の決め・K1522-UI-035） */
export const POLL_STATES: ReadonlySet<RunStateId> = new Set(["run-sent", "run-running", "run-asking"]);

/** 押す物の鍵（字と動きは run-card.tsx が決める） */
export type ActKey =
  | "ask"
  | "again"
  | "open"
  | "approve"
  | "write"
  | "login"
  | "stop"
  | "stopYes"
  | "cancel"
  | "stopAgain"
  | "logs"
  | "reread"
  | "copy";

export interface ShowAct {
  key: ActKey;
  /** 押せない訳（無ければ押せる・Kaname の元が無い時の訳はカードが足す） */
  off?: string;
}

/** 値の字。tm があれば時刻の小さな字を前に置く */
export interface ShowFact {
  label: string;
  value: string;
  tm?: string;
}

export interface RecordLine {
  tm: string;
  kind: string;
  text: string;
}

export interface RecordsShow {
  lines: readonly RecordLine[];
  /** Kaname でだけ見られる古い記録の数（0 なら字を出さない） */
  older: number;
}

export interface RunShow {
  state: RunStateId;
  head: { title: string; sub?: string } | null;
  pill?: { tone: BadgeTone; text: string };
  /** 進みの今（無ければ進みを出さない） */
  steps?: number;
  facts: readonly ShowFact[];
  note?: { tone: CalloutTone; text: string };
  acts: readonly ShowAct[];
  /** 記録の面（run-records の時だけ） */
  records?: RecordsShow;
  /** Kaname で開く時のチケットの id（答えの ticket.id・無ければ入力の ticket_id） */
  ticketId: string | null;
  /** 止める時の実行の id */
  runId: string | null;
  /** 会話に送る文（頼む・写す） */
  prompt: string | null;
  /** 止めるの文 */
  stopText: string | null;
}

/** カードの中だけの印（run-act.ts が持つ） */
export interface RunLocal {
  now: Date;
  inputTicketId: string | null;
  /** 頼むを送れた（そのときの run の id）。違う id の run が出るまで run-sent */
  sent: { runId: string | null; at: Date } | null;
  sendFailed: boolean;
  /** 写した後は送れない知らせを下げる（写しましただけを出す） */
  copied: boolean;
  confirm: boolean;
  stopFailed: boolean;
  /** 主が fullscreen にした（記録の面） */
  records: boolean;
  /** 読めない時の頭（前に読めたチケット） */
  lastTicket: TicketPart | null;
}

const RECORDS_MAX = 50;
const TZ_FMT = new Intl.DateTimeFormat("ja-JP", {
  timeZone: "Asia/Tokyo",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

/** 日本の時刻 HH:MM */
export const hm = (iso: string): string => TZ_FMT.format(new Date(iso));

/** 経過の字（分は切り捨て） */
export function since(from: string, to: Date): string {
  const min = Math.floor((to.getTime() - new Date(from).getTime()) / 60_000);
  if (min < 1) return "1 分未満";
  if (min < 60) return `${min} 分`;
  return `${Math.floor(min / 60)} 時間 ${min % 60} 分`;
}

const textOf = (s: string | null | undefined): string => (s && s.trim() !== "" ? s : T.noText);

const headOf = (t: TicketPart): { title: string; sub: string } => ({
  title: t.title,
  sub: t.assignee ? `${t.number} ・ 担当 ${t.assignee.name}` : t.number,
});

const lastOf = (evs: readonly RunEvent[]): RunEvent | null => evs[evs.length - 1] ?? null;

function lastFact(run: RunPart): ShowFact[] {
  const e = lastOf(run.events);
  return e ? [{ label: "最後の記録", tm: hm(e.at), value: `${kindLabel(e.kind)}：${textOf(e.text)}` }] : [];
}

const elapsed = (run: RunPart, now: Date): ShowFact => ({
  label: "経過",
  value: `${hm(run.started_at)} から ${since(run.started_at, now)}`,
});

function nowText(run: RunPart): string {
  const note = [...run.events].reverse().find((e) => e.kind === "note");
  return note ? textOf(note.text) : T.started;
}

function beforeFacts(v: RunView): ShowFact[] {
  const first = v.todo.items[0];
  const todo =
    v.todo.total === 0 || !first
      ? T.none
      : `${v.todo.total} 件（${textOf(first.text)}${v.todo.total > 1 ? " ほか" : ""}）`;
  const checks =
    v.checks.total === 0 ? T.none : `${v.checks.total} 件（${v.checks.items.map((c) => c.title).join("・")}）`;
  return [
    { label: "実施事項", value: todo },
    { label: "確認項目", value: checks },
    { label: "Claude が使う道具", value: T.tools },
    { label: "押すと会話に送る文", value: askPrompt(v.ticket) },
  ];
}

const errorText = (r: ToolResultLike): string => {
  const sc = r.structuredContent ?? {};
  const status = typeof sc.status === "number" ? sc.status : 0;
  if (status === 404) return T.notFound;
  if (status === 0 || status >= 500) return T.readFailed;
  const first = Array.isArray(r.content) ? (r.content[0] as { text?: unknown } | undefined) : undefined;
  return typeof first?.text === "string" && first.text.trim() !== "" ? first.text : T.readFailed;
};

const base = (local: RunLocal, ticket: TicketPart | null): Omit<RunShow, "state" | "facts" | "acts"> => ({
  head: ticket ? headOf(ticket) : null,
  ticketId: ticket?.id ?? local.inputTicketId,
  runId: null,
  prompt: ticket ? askPrompt(ticket) : null,
  stopText: ticket ? `${ticket.number} の仕事を止めてください` : null,
});

/** 答え（無ければ読み込み中）とカードの印から、出す状態と字を決める */
export function readRun(result: ToolResultLike | null, local: RunLocal): RunShow {
  if (!result) return { ...base(local, null), state: "run-loading", facts: [], acts: [] };
  if (result.isError === true) return refusedShow(result, local);
  const v = parseView(result.structuredContent);
  if (!v) return readError(local.lastTicket, local.inputTicketId, T.readFailed);
  return viewShow(v, local);
}

function refusedShow(r: ToolResultLike, local: RunLocal): RunShow {
  const o = outcomeOf(r);
  const b = base(local, null);
  if (o === "plan") {
    return {
      ...b,
      state: "run-off-plan",
      head: { title: T.planTitle },
      pill: { tone: "neutral", text: "頼めません" },
      facts: [],
      acts: [{ key: "ask", off: T.planWhy }, { key: "open" }],
    };
  }
  if (o === "auth") {
    return {
      ...b,
      state: "run-auth",
      head: { title: T.authTitle, sub: T.authText },
      facts: [],
      acts: [{ key: "login" }],
    };
  }
  return readError(local.lastTicket, local.inputTicketId, errorText(r));
}

function readError(t: TicketPart | null, ticketId: string | null, text: string): RunShow {
  return {
    head: t ? headOf(t) : { title: T.cardTitle },
    ticketId: t?.id ?? ticketId,
    runId: null,
    prompt: null,
    stopText: null,
    state: "run-error-read",
    facts: [],
    note: { tone: "danger", text },
    acts: [{ key: "reread" }, { key: "open" }],
  };
}

function viewShow(v: RunView, local: RunLocal): RunShow {
  const b = { ...base(local, v.ticket), runId: v.run?.id ?? null };
  const run = v.run;
  if (!run && v.busy?.agent === "claude") return readError(local.lastTicket, local.inputTicketId, T.readFailed);
  if (local.sent && (run?.id ?? null) === local.sent.runId) {
    return {
      ...b,
      state: "run-sent",
      pill: { tone: "warning", text: "始まるのを待っています" },
      facts: [
        { label: "頼んだ時", value: `${hm(local.sent.at.toISOString())}（この会話に送りました）` },
        { label: "いま", value: T.waitStart },
      ],
      note: { tone: "info", text: T.sentNote },
      acts: [{ key: "open" }],
    };
  }
  if (local.sendFailed) {
    return {
      ...b,
      state: "run-error-send",
      pill: { tone: "warning", text: "まだ頼んでいません" },
      facts: [{ label: "会話に送る文", value: askPrompt(v.ticket) }],
      ...(local.copied ? {} : { note: { tone: "warn" as const, text: T.sendFailed } }),
      acts: [{ key: "copy" }, { key: "open" }],
    };
  }
  if (run && local.records) return recordsShow(b, v, run, local);
  if (run && (run.status === "running" || run.status === "asking")) return liveShow(b, v, run, local);
  if (run && run.status === "done") return doneShow(b, run);
  if (run) return endedShow(b, v, run);
  return idleShow(b, v);
}

type Base = ReturnType<typeof base> & { runId: string | null };

function liveShow(b: Base, v: RunView, run: RunPart, local: RunLocal): RunShow {
  const live = { ...b, pill: { tone: "progress" as const, text: "進んでいます" }, steps: 1 };
  const count: ShowFact = { label: "Kaname の記録", value: `${run.events_total} 件` };
  if (!v.can.stop) {
    return {
      ...live,
      state: "run-off-stop",
      facts: [
        { label: "頼んだ人", value: `${run.by.name}（Claude から）` },
        { label: "いま", value: run.status === "asking" ? textOf(run.asking) : nowText(run) },
        elapsed(run, local.now),
        ...lastFact(run),
      ],
      acts: [{ key: "stop", off: stopWhy(run.by.name) }, { key: "logs" }],
    };
  }
  if (local.stopFailed) {
    return {
      ...live,
      state: "run-error-stop",
      facts: [count],
      note: { tone: "danger", text: T.stopFailed },
      acts: [{ key: "stopAgain" }, { key: "open" }],
    };
  }
  if (local.confirm) {
    return {
      ...live,
      state: "run-stop-confirm",
      facts: [count],
      note: { tone: "danger", text: T.stopConfirm },
      acts: [{ key: "cancel" }, { key: "stopYes" }],
    };
  }
  if (run.status === "asking") {
    return {
      ...live,
      state: "run-asking",
      pill: { tone: "warning", text: "あなたの答えを待っています" },
      facts: [
        { label: "Claude の問い", value: `${textOf(run.asking)}（答えは会話に書く）` },
        elapsed(run, local.now),
        count,
      ],
      acts: [{ key: "stop" }, { key: "logs" }],
    };
  }
  return {
    ...live,
    state: "run-running",
    facts: [
      { label: "いま", value: nowText(run) },
      elapsed(run, local.now),
      ...lastFact(run),
      { label: "Kaname の記録", value: `${run.events_total} 件（あなたの名前・Claude から）` },
    ],
    acts: [{ key: "stop" }, { key: "logs" }],
  };
}

const span = (run: RunPart): string =>
  run.finished_at
    ? `${hm(run.started_at)}〜${hm(run.finished_at)}（${since(run.started_at, new Date(run.finished_at))}）`
    : hm(run.started_at);

function doneShow(b: Base, run: RunPart): RunShow {
  const r = run.result;
  const checks: ShowFact[] = r
    ? [
        {
          label: "確認項目",
          value:
            r.checks_ok === r.checks_total
              ? `${r.checks_total} 件とも合う`
              : `${r.checks_total} 件中 ${r.checks_ok} 件が合う`,
        },
      ]
    : [];
  return {
    ...b,
    state: "run-done",
    pill: { tone: "success", text: "承認待ち" },
    steps: 3,
    facts: [
      ...checks,
      { label: "成果物", value: T.output },
      ...(run.finished_at ? [{ label: "かかった時間", value: span(run) }] : []),
      { label: "Kaname の記録", value: `${run.events_total} 件（あなたの名前・Claude から）` },
    ],
    acts: [{ key: "approve" }, { key: "logs" }],
  };
}

function endedShow(b: Base, v: RunView, run: RunPart): RunShow {
  const again: ShowAct = v.can.start ? { key: "again" } : { key: "again", off: offWhy(v) };
  if (run.status === "failed") {
    return {
      ...b,
      state: "run-failed",
      pill: { tone: "danger", text: "止まりました" },
      steps: 1,
      facts: [...lastFact(run), { label: "Kaname の記録", value: `${run.events_total} 件` }],
      note: {
        tone: "danger",
        text: run.stopped_reason && run.stopped_reason.trim() !== "" ? run.stopped_reason : T.failed,
      },
      acts: [again, { key: "logs" }],
    };
  }
  const reason = run.stopped_reason && run.stopped_reason.trim() !== "" ? run.stopped_reason : "止めました";
  const wrote = [...run.events].reverse().find((e) => e.kind === "wrote");
  return {
    ...b,
    state: "run-stopped",
    pill: { tone: "neutral", text: "止めました" },
    steps: 1,
    facts: [
      { label: "止めた", value: `${hm(run.finished_at ?? run.last_report_at ?? run.started_at)} ・ ${reason}` },
      ...(wrote ? [{ label: "書いた物", value: `${textOf(wrote.text)}（Kaname に残っています）` }] : []),
      { label: "Kaname の記録", value: `${run.events_total} 件（止めたも記録）` },
    ],
    note: { tone: "info", text: T.stoppedNote },
    acts: [again, { key: "logs" }],
  };
}

function idleShow(b: Base, v: RunView): RunShow {
  const why = v.can.why;
  if (!v.can.start && why === "empty") {
    const checks = beforeFacts(v)[1]!;
    return {
      ...b,
      state: "run-empty",
      pill: { tone: "neutral", text: "頼めません" },
      facts: [{ label: "実施事項", value: T.none }, checks],
      acts: [{ key: "ask", off: offWhy(v) }, { key: "write" }],
    };
  }
  if (!v.can.start && (why === "role" || why === "busy" || why === "stage")) {
    return {
      ...b,
      state: why === "role" ? "run-off-role" : "run-off-busy",
      pill: { tone: "neutral", text: "頼めません" },
      facts: beforeFacts(v).slice(0, 3),
      acts: [{ key: "ask", off: offWhy(v) }, { key: "open" }],
    };
  }
  if (!v.can.start) return readError(v.ticket, b.ticketId, T.readFailed);
  return {
    ...b,
    state: "run-before",
    pill: { tone: "neutral", text: "まだ頼んでいません" },
    facts: beforeFacts(v),
    acts: [{ key: "ask" }, { key: "open" }],
  };
}

function recordsShow(b: Base, v: RunView, run: RunPart, local: RunLocal): RunShow {
  const live = run.status === "running" || run.status === "asking";
  const canStop = live && v.can.stop;
  const lines = run.events
    .slice(-RECORDS_MAX)
    .map((e) => ({ tm: hm(e.at), kind: kindLabel(e.kind), text: textOf(e.text) }));
  const time = live ? `${hm(run.started_at)} から ${since(run.started_at, local.now)}` : span(run);
  const acts: ShowAct[] = !canStop
    ? [{ key: "open" }]
    : local.stopFailed
      ? [{ key: "stopAgain" }, { key: "open" }]
      : local.confirm
        ? [{ key: "cancel" }, { key: "stopYes" }]
        : [{ key: "stop" }, { key: "open" }];
  const note =
    canStop && local.stopFailed
      ? { tone: "danger" as const, text: T.stopFailed }
      : canStop && local.confirm
        ? { tone: "danger" as const, text: T.stopConfirm }
        : undefined;
  return {
    ...b,
    state: "run-records",
    head: {
      title: `${v.ticket.number} の実行の記録`,
      sub: `${v.ticket.title} ・ ${time} ・ 記録 ${run.events_total} 件`,
    },
    steps: run.status === "done" ? 3 : 1,
    facts: [],
    ...(note ? { note } : {}),
    acts,
    records: { lines, older: Math.max(0, run.events_total - lines.length) },
  };
}
