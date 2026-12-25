// K-1608 確かめのカード：何件かをまとめて作る・直す（create_tickets・update_tickets）の題・行・押す字・押した後（純粋・React も器も読まない）。
//   下絵の A 案：行の一覧を見て 1 回押す。行は外せない（直したい時は会話で伝えて出し直す）。押せない行が 1 つでも在れば全部を押せない。
//   下書きの形（apps/api/src/mcp/tools/tickets_batch.ts）：draft = { tool, input: { items: [{ row, …1 本ぶん }] }, rows: [{ row, title, number?, changes?, can_apply, reason? }],
//     labels, can_apply, reason?, draft_token }。押した答え：data = { updated: [{ row, id, number, title }], skipped: [{ row, title, status, code, reason }] }。
//   一部だけできなかった時は、できなかった行を上に出し、その行だけを同じ row のまま送り直す（できた行はもう一度送らない）。
//   1 本の道具の字と形（confirm-kinds.ts・confirm-shape.ts）は変えない。ここは 2 つの道具の分だけ。
import {
  INVALID_WHY,
  LOG,
  ME,
  T_PEND,
  arr,
  canApplyBlock,
  dayText,
  fieldName,
  fieldText,
  filled,
  isRec,
  jstDay,
  press,
  rec,
  str,
  type Kind,
  type KindCtx,
  type Rec,
} from "./confirm-kinds";
import type { ConfirmAct, ConfirmView, ToolReply } from "./confirm-shape";

/** 何件かの確かめを出す道具（確かめのカードの 14 個とは別の並び） */
export const BATCH_TOOLS: readonly string[] = ["create_tickets", "update_tickets"];
/** 初めに見せる行の数（残りは「ほか n 件を見る」で開く） */
export const MAX_ROWS = 5;
/** 1 行に出す前 → 後の数（残りは「ほか n 件」） */
export const MAX_ROW_CHANGES = 2;

export interface RowChange {
  label: string;
  before: string;
  after: string;
}
export interface ConfirmRow {
  /** 元の並びの番号（1 から） */
  row: number;
  title: string;
  /** 題名の下の小さい字（担当者・期限・グループ） */
  metas: string[];
  /** 前 → 後（2 つまで） */
  changes: RowChange[];
  /** 出し切れない前 → 後の数の字 */
  more: string | null;
  /** 行の状態（できた・できなかった訳・押せない訳）。色だけに頼らず字で言う */
  state: { tone: "ok" | "bad"; text: string } | null;
}

export const isBatch = (tool: string | null): boolean => tool !== null && BATCH_TOOLS.includes(tool);

// ---------------------------------------------------------------- 道具ごとの字

interface Words {
  /** 作る・直す */
  verb: string;
  /** 作り・直し（〈n 件作りました〉〈もう一度作りません〉） */
  stem: string;
  /** 作った・直した */
  past: string;
  /** 作れ・直せ（〈作れませんでした〉） */
  can: string;
  sub: string;
  sending: string;
  plan: string;
  pending: string;
}
const WORDS: Readonly<Record<string, Words>> = {
  create_tickets: {
    verb: "作る",
    stem: "作り",
    past: "作った",
    can: "作れ",
    sub: `作ると${ME}の名前で作られ、記録に「${ME}（Claude から）」と残ります`,
    sending: "作っています…",
    plan: "チケットを作れません",
    pending: "チケットはまだできていません",
  },
  update_tickets: {
    verb: "直す",
    stem: "直し",
    past: "直した",
    can: "直せ",
    sub: `直すと記録に「${ME}（Claude から）」と変わった所が残ります`,
    sending: "直しています…",
    plan: "チケットを直せません",
    pending: T_PEND,
  },
};
const wordsOf = (tool: string): Words => WORDS[tool] ?? WORDS["create_tickets"]!;
const failOf = (w: Words): string => `${w.can}ませんでした`;

// ---------------------------------------------------------------- 読む

const itemsOf = (c: KindCtx): Rec[] => arr(c.input["items"]).filter(isRec);
const rowNo = (item: Rec, index: number): number => (typeof item["row"] === "number" ? item["row"] : index + 1);
/** 下書きの行（row → 行） */
const draftRows = (c: KindCtx): ReadonlyMap<number, Rec> =>
  new Map(
    arr(c.draft?.["rows"])
      .filter(isRec)
      .flatMap((r): [number, Rec][] => (typeof r["row"] === "number" ? [[r["row"], r]] : [])),
  );

interface BatchResult {
  updated: Rec[];
  skipped: Rec[];
}
/** 押した答えの data（updated・skipped のどちらも無い答えは null） */
function resultOf(reply: ToolReply | null): BatchResult | null {
  const data = rec(reply?.structuredContent?.["data"]);
  if (data === null || (!Array.isArray(data["updated"]) && !Array.isArray(data["skipped"]))) return null;
  return { updated: arr(data["updated"]).filter(isRec), skipped: arr(data["skipped"]).filter(isRec) };
}
const byRow = (rows: readonly Rec[]): ReadonlyMap<number, Rec> =>
  new Map(rows.flatMap((r): [number, Rec][] => (typeof r["row"] === "number" ? [[r["row"], r]] : [])));

// ---------------------------------------------------------------- 行

const joined = (number: string | null, title: string | null): string =>
  [number, title].filter((x): x is string => x !== null).join(" ");

/** 作る行の欄の誤り（題名が空・期限が過ぎた日）。1 本の作るカードと同じ見方（押す前に出す） */
function createProblem(c: KindCtx, item: Rec): string | null {
  if (c.draft === null) return null;
  if ((str(item["title"]) ?? "").trim() === "") return "題名が空です";
  const due = filled(item["due_on"]);
  const day = due === null ? null : jstDay(due);
  return day !== null && day < c.today ? "期限が過ぎた日です" : null;
}

function createRow(c: KindCtx, item: Rec, row: number, blocked: string | null): ConfirmRow {
  const due = filled(item["due_on"]);
  const dueText = `期限 ${due === null ? "なし" : dayText(due)}`;
  const labels: Readonly<Record<string, string>> = c.labels ?? {};
  const name = (field: string): string => labels[filled(item[field]) ?? ""] ?? "—";
  const metas = c.labels === null ? [dueText] : [name("assignee_member_id"), dueText, name("scope_id")];
  const problem = blocked ?? createProblem(c, item);
  return {
    row,
    title: str(item["title"]) ?? "",
    metas,
    changes: [],
    more: null,
    state: problem === null ? null : { tone: "bad", text: problem },
  };
}

function updateRow(c: KindCtx, item: Rec, row: number, drafted: Rec | undefined, blocked: string | null): ConfirmRow {
  const labels = c.labels ?? {};
  const changes = arr(drafted?.["changes"])
    .filter(isRec)
    .flatMap((ch): RowChange[] => {
      const field = str(ch["field"]);
      if (field === null) return [];
      return [
        {
          label: fieldName(field, labels),
          before: fieldText(field, ch["before"], labels),
          after: fieldText(field, ch["after"], labels),
        },
      ];
    });
  const title = joined(filled(drafted?.["number"]), filled(drafted?.["title"]) ?? filled(item["title"]));
  const rest = changes.length - MAX_ROW_CHANGES;
  return {
    row,
    title: title === "" ? "チケット" : title,
    metas: [],
    changes: changes.slice(0, MAX_ROW_CHANGES),
    more: rest > 0 ? `ほか ${rest} 件` : null,
    state: blocked === null ? null : { tone: "bad", text: blocked },
  };
}

/** 下書きの行（押す前の形）。押せない行（can_apply 偽）は訳を行に出す */
function plainRows(c: KindCtx): ConfirmRow[] {
  const drafted = draftRows(c);
  return itemsOf(c).map((item, i) => {
    const row = rowNo(item, i);
    const d = drafted.get(row);
    const blocked = d !== undefined && d["can_apply"] === false ? (str(d["reason"]) ?? "") : null;
    return c.tool === "update_tickets" ? updateRow(c, item, row, d, blocked) : createRow(c, item, row, blocked);
  });
}

/** 押した後の行：できた行は番号つきの題名・できなかった行は訳。できなかった行が在れば上に並べ、できた行に「作りました」を出す */
function resultRows(c: KindCtx, result: BatchResult): ConfirmRow[] {
  const w = wordsOf(c.tool);
  const done = byRow(result.updated);
  const failed = byRow(result.skipped);
  const partial = result.skipped.length > 0;
  const rows = plainRows(c).map((r): ConfirmRow => {
    const bad = failed.get(r.row);
    if (bad !== undefined) {
      const why = filled(bad["reason"]);
      return { ...r, state: { tone: "bad", text: why === null ? failOf(w) : `${failOf(w)}：${why}` } };
    }
    const ok = done.get(r.row);
    if (ok === undefined) return { ...r, state: null };
    const made = c.tool === "create_tickets" ? joined(filled(ok["number"]), filled(ok["title"]) ?? r.title) : r.title;
    const state: ConfirmRow["state"] = partial ? { tone: "ok", text: `${w.stem}ました` } : null;
    return { ...r, title: made === "" ? r.title : made, state };
  });
  if (!partial) return rows;
  return [...rows.filter((r) => r.state?.tone === "bad"), ...rows.filter((r) => r.state?.tone !== "bad")];
}

/** 行の並びを「初めの 5 行」と「ほか n 件」に分ける（カードが描く・試験が読む） */
export function splitRows(rows: readonly ConfirmRow[]): {
  shown: readonly ConfirmRow[];
  rest: readonly ConfirmRow[];
  more: string | null;
} {
  const shown = rows.slice(0, MAX_ROWS);
  const rest = rows.slice(MAX_ROWS);
  if (rest.length === 0) return { shown, rest, more: null };
  const first = rest[0]?.state ?? null;
  const allDone = first !== null && first.tone === "ok" && rest.every((r) => r.state?.text === first.text);
  return { shown, rest, more: `ほか ${rest.length} 件を見る${allDone ? `（${first?.text ?? ""}）` : ""}` };
}

// ---------------------------------------------------------------- 道具の表

function batchKind(tool: string): Kind {
  const w = wordsOf(tool);
  const count = (c: KindCtx): number => itemsOf(c).length;
  return {
    title: (c) => (count(c) === 0 ? `チケットをまとめて${w.verb}` : `チケットを ${count(c)} 件${w.verb}`),
    sub: w.sub,
    facts: () => [],
    press: (c) => press(`${count(c)} 件を${w.verb}`, w.sending, failOf(w)),
    block: (c) => {
      const own = canApplyBlock(c);
      if (own !== null) return own;
      const wrong = tool === "create_tickets" && itemsOf(c).some((item) => createProblem(c, item) !== null);
      return wrong ? INVALID_WHY : null;
    },
    checksFields: false,
    open: () => ({ path: "/tickets" }),
    done: (_c, data) => {
      const updated = arr(data["updated"]).length;
      const skipped = arr(data["skipped"]).length;
      return {
        badge:
          skipped === 0
            ? { tone: "success", text: `${updated} 件${w.stem}ました` }
            : { tone: "warning", text: `${updated} 件${w.stem}ました・${skipped} 件はまだ` },
        facts: [],
        sent: (t) => `${LOG} ${updated} 件${w.past}・${t}`,
        open: { path: "/tickets" },
      };
    },
    call: (c) => {
      if (c.draft === null) return null;
      const token = str(c.draft["draft_token"]);
      return {
        name: c.tool,
        arguments: { items: itemsOf(c), direct: true, ...(token === null ? {} : { draft_token: token }) },
      };
    },
    plan: w.plan,
    pending: w.pending,
    verb: w.verb,
    request: false,
  };
}

export const BATCH_KINDS: Readonly<Record<string, Kind>> = {
  create_tickets: batchKind("create_tickets"),
  update_tickets: batchKind("update_tickets"),
};

// ---------------------------------------------------------------- 形に行を足す

/** 1 つの知らせだけを出す形（行を足さない） */
const PLAIN_STATES: ReadonlySet<ConfirmView["state"]> = new Set([
  "loading",
  "auth",
  "notfound",
  "read-error",
  "unknown",
  "cancelled",
  "failed",
]);

const openAct = (): ConfirmAct => ({
  key: "open",
  label: "Kaname で開く",
  variant: "outlined",
  off: false,
  path: "/tickets",
});
const retryAct = (skipped: number): ConfirmAct => ({
  key: "retry",
  label: `${skipped} 件をもう一度送る`,
  variant: "primary",
  off: false,
});

/**
 * 1 本の道具と同じ読み方で決めた形（view）に、行の並びと、一部だけできなかった時の操作を足す。
 * result は押した答え（押した後・控え・「そのまま」で直に書いた答え）。下書きのままなら null
 */
export function withBatch(view: ConfirmView, c: KindCtx, result: ToolReply | null): ConfirmView {
  const res = resultOf(result);
  const w = wordsOf(c.tool);
  const kind = BATCH_KINDS[c.tool];
  if (res === null || kind === undefined) return PLAIN_STATES.has(view.state) ? view : { ...view, rows: plainRows(c) };
  if (view.state === "auth" || view.state === "off-plan") return view;
  const rows = resultRows(c, res);
  const open = view.acts.filter((a) => a.key === "open").slice(0, 1);
  const retry = c.draft === null || res.skipped.length === 0 ? [] : [retryAct(res.skipped.length)];
  // 1 本もできなかった：行ごとの訳を出し、同じ行をもう一度送れる
  if (result?.isError === true) {
    return {
      ...view,
      state: "send-error",
      title: kind.title(c),
      sub: kind.sub,
      badge: null,
      facts: [],
      rows,
      acts: [...(open.length > 0 ? open : [openAct()]), ...retry],
      why: null,
      note: null,
      sent: null,
      callout: { title: failOf(w), body: "1 件もできませんでした。行ごとの訳を確かめてください" },
    };
  }
  if (res.skipped.length === 0) return { ...view, rows };
  // 一部だけできた：できなかった行だけを送り直す（できた行はもう一度送らない）
  return {
    ...view,
    rows,
    acts: [...open, ...retry],
    sent: null,
    note: retry.length === 0 ? null : `できた ${res.updated.length} 件はもう一度${w.stem}ません`,
  };
}
// ---------------------------------------------------------------- 送り直しと答えの合わせ

/** 押す呼び（items・direct・合言葉）を、前の答えのできなかった行だけにする。前の答えにできなかった行が無ければそのまま */
export function retryCall(
  call: { name: string; arguments: Record<string, unknown> },
  after: ToolReply | null,
): { name: string; arguments: Record<string, unknown> } {
  const res = resultOf(after);
  if (res === null || res.skipped.length === 0) return call;
  const failed = byRow(res.skipped);
  const items = arr(call.arguments["items"])
    .filter(isRec)
    .filter((item, i) => failed.has(rowNo(item, i)));
  return { name: call.name, arguments: { ...call.arguments, items } };
}

/**
 * 送り直した答え（next）を前の答え（prev）に合わせる：できた行は前と今の両方・できなかった行は今の分だけ。
 * 前にできた行が在れば、今回 1 本もできなくても「一部だけできた」答えにする。行の答えで無い物（ログインが切れた等）は今の答えのまま
 */
export function mergeResult(prev: ToolReply | null, next: ToolReply): ToolReply {
  const before = resultOf(prev);
  const now = resultOf(next);
  if (before === null || now === null || before.updated.length === 0) return next;
  const data = { updated: [...before.updated, ...now.updated], skipped: now.skipped };
  return { ...next, isError: false, structuredContent: { data } };
}
