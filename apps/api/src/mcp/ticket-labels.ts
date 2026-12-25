// MCP の確かめのカードが読む名前の表（K-1608）。下書きの draft.labels（id や key → 名前）をここの 1 つの関数で作る。
//   カード（apps/mcp-ui/cards/confirm）は id の欄を labels[値] で名前にし、無ければ「—」を出す（K-1521）。前は labels を入れる所が無く、担当者・グループが「—」だった。
//   名前は今ある読む口（一覧）から取る。新しい口は作らない。読むのは、その下書きに出てくる欄の口だけ（期限だけを直す下書きは 1 つも読まない）。
//   名前は見た目の補い：一覧が読めなかった時（権限・混み合い・口がまだ無い）は、その欄の名前を入れずに返す（カードは「—」を出す・下書きは止めない）。
//   書けるか・変わる所の判定には使わない。どの関数も新しい物を返し、渡した物を変えない。
import type { ApiReply, CallApi } from "./types.js";

type Obj = Record<string, unknown>;
export type Labels = Record<string, string>;
/** 欄の名前と値の組（値が字でない・空の組は読まない） */
export type Wanted = readonly (readonly [field: string, value: unknown])[];

const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);

interface Source {
  /** 名前を読む口（一覧） */
  readonly op: string;
  /** この口で名前にする欄 */
  readonly fields: readonly string[];
  /** 行のうち、欄の値と比べる列 */
  readonly keys: readonly string[];
  /** 行のうち、名前の列 */
  readonly label: string;
  /** 口に渡す問い合わせ（素の一覧は既定が 50 件なので上限まで読む） */
  readonly query?: Record<string, string>;
}
const SOURCES: readonly Source[] = [
  { op: "listMembers", fields: ["assignee_member_id"], keys: ["id"], label: "display_name", query: { limit: "200" } },
  { op: "listScopes", fields: ["scope_id"], keys: ["id"], label: "name" },
  { op: "listTicketKinds", fields: ["kind_id"], keys: ["id"], label: "name" },
  { op: "listTicketStages", fields: ["stage_id", "stage_key"], keys: ["id", "key"], label: "name" },
  { op: "listTicketPriorities", fields: ["priority"], keys: ["key"], label: "name" },
  { op: "listTicketMilestones", fields: ["milestone_id"], keys: ["id"], label: "name" },
];

/** 作るカードが名前で出す欄（担当者・グループ） */
export const CREATE_LABEL_FIELDS: readonly string[] = ["assignee_member_id", "scope_id"];
/** 直すカードが名前で出す欄（前 → 後の両方） */
export const UPDATE_LABEL_FIELDS: readonly string[] = [
  "scope_id",
  "kind_id",
  "stage_id",
  "stage_key",
  "priority",
  "milestone_id",
];

/** その欄の名前を読むのに要る口（道具の operationIds に載せる物・試験が照らす） */
export const labelOps = (fields: readonly string[]): string[] =>
  SOURCES.filter((s) => s.fields.some((f) => fields.includes(f))).map((s) => s.op);

/** 入力から、名前にする欄の組を取り出す */
export const wantedOf = (input: Obj, fields: readonly string[]): Wanted =>
  fields.filter((f) => f in input).map((f) => [f, input[f]] as const);

function rowsOf(r: ApiReply): Obj[] {
  if (r.status < 200 || r.status >= 300 || !isObj(r.body)) return [];
  const data = r.body["data"];
  return Array.isArray(data) ? data.filter(isObj) : [];
}

function valuesFor(s: Source, wanted: Wanted): ReadonlySet<string> {
  return new Set(
    wanted.flatMap(([field, value]) =>
      s.fields.includes(field) && typeof value === "string" && value !== "" ? [value] : [],
    ),
  );
}

function entriesOf(s: Source, rows: readonly Obj[], values: ReadonlySet<string>): [string, string][] {
  return rows.flatMap((row) => {
    const name = row[s.label];
    if (typeof name !== "string" || name === "") return [];
    return s.keys.flatMap((k): [string, string][] => {
      const key = row[k];
      return typeof key === "string" && values.has(key) ? [[key, name]] : [];
    });
  });
}

/**
 * もう読んだ行（{ <key>: id, name }）から、ids の名前だけを取り出す（口を呼ばない）。
 * ゲストに見せる相手の下書き（今の相手 shared と選べる相手 choices）が使う。行・id が字でない物は読まない
 */
export function labelsOfRows(rows: unknown, key: string, ids: readonly unknown[]): Labels {
  const wanted = new Set(ids.filter((v): v is string => typeof v === "string" && v !== ""));
  const list = Array.isArray(rows) ? rows.filter(isObj) : [];
  return Object.fromEntries(
    list.flatMap((row): [string, string][] => {
      const id = row[key];
      const name = row["name"];
      return typeof id === "string" && wanted.has(id) && typeof name === "string" && name !== "" ? [[id, name]] : [];
    }),
  );
}

/**
 * 名前の表を作る。wanted に出てくる欄の口だけを 1 回ずつ読む（known に答えが在る口は読み直さない）。
 * 返すのは wanted の値の名前だけ（一覧の全部は入れない）
 */
export async function labelsFor(
  api: CallApi,
  wanted: Wanted,
  known: Readonly<Record<string, ApiReply>> = {},
): Promise<Labels> {
  const parts = await Promise.all(
    SOURCES.map(async (s) => {
      const values = valuesFor(s, wanted);
      if (values.size === 0) return [];
      const reply = known[s.op] ?? (await api(s.op, s.query ? { query: s.query } : {}));
      return entriesOf(s, rowsOf(reply), values);
    }),
  );
  return Object.fromEntries(parts.flat());
}
