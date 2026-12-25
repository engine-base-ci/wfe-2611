// つないだ AI（K-1524）：口の答え → 行の字・名前で探す字のそろえ・取り消しの確かめの字。純粋な関数だけ（@/ を読まない）。
//   日付と「何時間前」の日の境は日本時間で数える（UTC の日付で数えない）

/** 口の 1 つのつなぎ（listMyAiConnections）。管理者の一覧（listAiConnections）は member を足す */
export interface AiConnAnswer {
  id: string;
  client: { name: string; host: string; kind: string };
  workspace: { id: string; name: string };
  created_at: string;
  last_used_at: string | null;
  working: boolean;
  /** つなぎの確かめのしかた（K-1601）：all＝全部許可。無い・ask は毎回確かめる */
  confirm_mode?: string;
  member?: { id: string; name: string; mine: boolean };
}

/** 画面の 1 行 */
export interface AiRow {
  id: string;
  /** 「Claude（claude.ai）」・管理者の行は「佐藤 花子 ・ Claude（claude.ai）」 */
  name: string;
  /** 「ENGINE BASE ・ 12/06 につないだ ・ 最後に使った 2 時間前」 */
  detail: string;
  working: boolean;
  /** 全部許可のつなぎ（K-1601）だけ真（札「全部許可」を出す）。毎回確かめるのつなぎには欄が無い */
  allowAll?: true;
  member?: { id: string; name: string; mine: boolean };
}

export interface RevokeTexts {
  title: string;
  description: string;
  caution: string[] | undefined;
  done: string;
}

const JST_OFFSET_MS = 9 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const NEVER = "まだ使っていない";
const SEP = " ・ ";
const WORKING_CAUTION = "この AI が今している仕事は、途中で止まります";

const pad = (n: number): string => String(n).padStart(2, "0");
const msOf = (iso: string | null | undefined): number | null => {
  if (!iso) return null;
  const ms = new Date(iso).getTime();
  return Number.isNaN(ms) ? null : ms;
};
/** 日本時間の日の番号（1970-01-01 からの日数） */
const jstDay = (ms: number): number => Math.floor((ms + JST_OFFSET_MS) / DAY_MS);
/** 日本時間の MM/DD */
function mmdd(ms: number): string {
  const t = new Date(ms + JST_OFFSET_MS);
  return `${pad(t.getUTCMonth() + 1)}/${pad(t.getUTCDate())}`;
}

/** 最後に使った時刻の字：無い・読めない「まだ使っていない」・1 分の内「今」・60 分の内「N 分前」・同じ日「N 時間前」・前の日「昨日」・それより前「MM/DD」 */
export function lastUsedText(iso: string | null, now: Date): string {
  const ms = msOf(iso);
  if (ms === null) return NEVER;
  const diff = now.getTime() - ms;
  if (diff < 60_000) return "今";
  if (diff < 60 * 60_000) return `${Math.floor(diff / 60_000)} 分前`;
  const days = jstDay(now.getTime()) - jstDay(ms);
  if (days <= 0) return `${Math.floor(diff / (60 * 60_000))} 時間前`;
  if (days === 1) return "昨日";
  return mmdd(ms);
}

/** 「Claude（claude.ai）」 */
const clientLabel = (c: AiConnAnswer["client"]): string => `${c.name}（${c.host}）`;

/** 口の答え → 画面の 1 行 */
export function rowOf(c: AiConnAnswer, now: Date): AiRow {
  const client = clientLabel(c.client);
  const made = msOf(c.created_at);
  const detail = [
    c.workspace.name,
    `${made === null ? "" : mmdd(made)} につないだ`,
    `最後に使った ${lastUsedText(c.last_used_at, now)}`,
  ].join(SEP);
  return {
    id: c.id,
    name: c.member ? `${c.member.name}${SEP}${client}` : client,
    detail,
    working: c.working,
    ...(c.confirm_mode === "all" ? { allowAll: true as const } : {}),
    ...(c.member ? { member: c.member } : {}),
  };
}

/** 名前で探す字のそろえ：NFKC → 空白（全角も）を全部除く → 小文字 */
export const normName = (s: string): string => s.normalize("NFKC").replace(/\s+/gu, "").toLowerCase();

/** 名前で絞る（空なら全部） */
export function filterByName(rows: readonly AiRow[], q: string): AiRow[] {
  const key = normName(q);
  if (key === "") return [...rows];
  return rows.filter((r) => normName(r.member?.name ?? "").includes(key));
}

/** 行の名前から AI の名前（「Claude（claude.ai）」）だけを取り出す */
const clientOfRow = (row: AiRow): string =>
  row.member && row.name.startsWith(`${row.member.name}${SEP}`)
    ? row.name.slice(row.member.name.length + SEP.length)
    : row.name;

/** 取り消しの確かめの字。self か row.member.mine なら本人の字 */
export function revokeTexts(row: AiRow, self: boolean): RevokeTexts {
  const client = clientOfRow(row);
  const caution = row.working ? [WORKING_CAUTION] : undefined;
  if (self || row.member?.mine === true || !row.member)
    return {
      title: `${client}のつなぎを取り消します`,
      description:
        "取り消すと、この AI は Kaname を見る・書くことができなくなります。また使うときは、Claude からつなぎ直します。これまでの記録は残ります",
      caution,
      done: `${client}のつなぎを取り消しました`,
    };
  const who = row.member.name;
  return {
    title: `${who} さんの ${client}のつなぎを取り消します`,
    description: `取り消すと、${who} さんのこの AI は Kaname を使えなくなります。${who} さんにお知らせで伝えます。これまでの記録は残ります`,
    caution,
    done: `${who} さんの ${client}のつなぎを取り消しました`,
  };
}
