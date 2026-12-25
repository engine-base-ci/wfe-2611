// 中を見ている間に開く、見るだけの一覧と 1 件の形（K-1934・D-192.17）。口の答え（listOpsPeekItems・getOpsPeekItem）を画面の字にするだけ（描かない・口を呼ばない）。
//   種類は チケット・承認待ち・分身の実行の記録 の 3 つ。状態の字はここで決める（チケットは会社が付けた状態の名前のまま）
export const PEEK_KINDS = ["tickets", "approvals", "runs"] as const;
export type PeekKind = (typeof PEEK_KINDS)[number];

export const isPeekKind = (v: unknown): v is PeekKind =>
  typeof v === "string" && (PEEK_KINDS as readonly string[]).includes(v);

/** 小窓の頭と、中を見ている間の箱の行の字 */
export const PEEK_KIND_LABEL: Record<PeekKind, string> = {
  tickets: "チケット",
  approvals: "承認待ち",
  runs: "分身の実行の記録",
};
export const PEEK_KIND_SUB: Record<PeekKind, string> = {
  tickets: "この会社のチケット（新しい順に 50 件まで）",
  approvals: "決める人を待っている承認",
  runs: "分身が動いた記録と、止まった訳",
};
export const PEEK_KIND_EMPTY: Record<PeekKind, string> = {
  tickets: "チケットはありません",
  approvals: "承認待ちはありません",
  runs: "分身の実行の記録はありません",
};

/** 口の 1 行（7 欄） */
export interface PeekItemRow {
  id: string;
  kind: string;
  ref: string | null;
  title: string | null;
  state: string | null;
  person: string | null;
  at: string;
}
/** 口の 1 件（7 欄 ＋ workspace_id・sections・note） */
export interface PeekItem extends PeekItemRow {
  workspace_id: string;
  sections: readonly { key: string; body: unknown }[];
  note: string | null;
}

/** 実行の状態の鍵 → 字。知らない鍵はそのまま出す（隠さない） */
const RUN_STATE: Record<string, string> = {
  queued: "待っている",
  running: "動いている",
  asking: "聞いている",
  done: "終わった",
  stopped: "止まった",
  cancelled: "やめた",
  applied: "反映した",
};

export function peekStateLabel(row: Pick<PeekItemRow, "kind" | "state">): string | null {
  if (row.kind === "approvals") return "承認待ち";
  if (row.state === null || row.state === "") return null;
  if (row.kind === "runs") return RUN_STATE[row.state] ?? row.state;
  return row.state;
}

/** 月/日（日本時間）。読めない時刻は空 */
export function peekDay(at: string): string {
  const t = new Date(at);
  if (Number.isNaN(t.getTime())) return "";
  const jst = new Date(t.getTime() + 9 * 3_600_000);
  return `${String(jst.getUTCMonth() + 1).padStart(2, "0")}/${String(jst.getUTCDate()).padStart(2, "0")}`;
}

/** 題：番号と題名。チケットに付かない承認・実行は種類の字 */
export function peekTitle(row: PeekItemRow): string {
  const t = [row.ref, row.title].filter((v): v is string => typeof v === "string" && v !== "").join(" ");
  if (t !== "") return t;
  return row.kind === "runs"
    ? "チケットに付かない実行"
    : row.kind === "approvals"
      ? "チケットに付かない承認"
      : "（題なし）";
}

export interface PeekRowView {
  id: string;
  title: string;
  sub: string;
}
/** 一覧の 1 行（題と、状態 ・ 人 ・ 日） */
export function peekRowView(row: PeekItemRow): PeekRowView {
  const sub = [peekStateLabel(row), row.person, peekDay(row.at)].filter((v) => v !== null && v !== "").join(" ・ ");
  return { id: row.id, title: peekTitle(row), sub };
}

const isObj = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === "object" && !Array.isArray(v);

/** 本文の木（doc）から字だけを取り出す。段・見出し・項目ごとに行を分ける。木でなければ空 */
export function docText(doc: unknown): string {
  const lines: string[] = [];
  const walk = (n: unknown, into: string[]): void => {
    if (!isObj(n)) return;
    if (typeof n["text"] === "string") into.push(n["text"]);
    const kids = Array.isArray(n["content"]) ? n["content"] : [];
    const type = typeof n["type"] === "string" ? n["type"] : "";
    if (type === "paragraph" || type === "heading" || type === "codeBlock") {
      const own: string[] = [];
      for (const k of kids) walk(k, own);
      lines.push(own.join(""));
      return;
    }
    if (type === "hardBreak") into.push("\n");
    for (const k of kids) walk(k, into);
  };
  const loose: string[] = [];
  walk(doc, loose);
  if (loose.join("").trim() !== "") lines.push(loose.join(""));
  return lines
    .map((l) => l.trimEnd())
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export interface PeekItemView {
  title: string;
  sub: string;
  /** 本文（チケットの区画をつないだ字・承認のひとこと・実行の止まった訳）。無ければ null */
  body: string | null;
}
export function peekItemView(item: PeekItem): PeekItemView {
  const row = peekRowView(item);
  const parts = (Array.isArray(item.sections) ? item.sections : [])
    .map((s) => docText(isObj(s) ? s["body"] : null))
    .filter((t) => t !== "");
  if (typeof item.note === "string" && item.note.trim() !== "") parts.push(item.note.trim());
  return { title: row.title, sub: row.sub, body: parts.length ? parts.join("\n\n") : null };
}
