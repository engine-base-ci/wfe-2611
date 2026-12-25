// チケットのマスタ（状態・種別・優先度・マイルストーン・追加項目）を読む問い合わせの鍵と、書いた後の読み直し（K-1623）。鍵の字はここ 1 か所。
//   同じマスタを、設定の画面と、一覧の帯・詳細・作る面が別の鍵で覚えている（答えの形と読む時点が違う）。覚えは画面の中の移動では消えない
//   （staleTime: Infinity）ので、書いて通ったら rereadMaster で全部を古い印にする：
//     ・いま出ている読み（設定の一覧）はその場で読み直す（待つ）
//     ・出ていない読みは印だけ（口は呼ばない）。その画面を次に開いたときに 1 回読み直す
//   マスタを読む鍵を足したら、下の READERS にも足す
import type { QueryClient, QueryKey } from "@tanstack/react-query";

// ---- 設定の画面と、同じ答えの形を分け合う読み
export const SETTINGS_STAGES_KEY = ["k708", "stages"] as const;
export const SETTINGS_KINDS_KEY = ["k707", "kinds"] as const;
export const SETTINGS_FIELDS_KEY = ["k709", "fields"] as const;
export const PRIORITIES_KEY = ["priorities"] as const;
export const MILESTONES_KEY = ["milestones"] as const;

// ---- 一覧の帯・詳細の状態の欄・作る面の読み
/** 状態（帯の札・詳細の状態の欄・ガントの凡例・作る面。読むのは use-list-names.ts の readStages だけ） */
export const LIST_STAGES_KEY = ["list-names", "stages"] as const;
/** 種別と、その種別で出す追加項目（帯・列） */
export const LIST_KINDS_KEY = ["list-names", "kinds"] as const;
/** 種別と、その種別で出す追加項目（作る面・詳細の項目の表） */
export const TICKET_KINDS_KEY = ["ticket_kinds"] as const;
/** マイルストーン（作る面） */
export const CREATE_MILESTONES_KEY = ["create", "ticket_milestones"] as const;

// ---- チケットの行を覚えている見え方（行の答えが、状態・種別・優先度・マイルストーンの名前と色を持つ）
export const GANTT_KEY = ["f7-gantt"] as const;
export const CALENDAR_KEY = ["f7-calendar"] as const;
export const SEARCH_KEY = ["f7-search"] as const;
const ROWS: readonly QueryKey[] = [GANTT_KEY, CALENDAR_KEY, SEARCH_KEY];

/** チケットの行を書いた後：行を覚えている見え方に古い印を付ける（口は呼ばない。その見え方を次に開いた時に 1 回読み直す・K-1903）。
 *  いま出ている見え方をその場で読み直すのは、呼ぶ側（窓の PeekActions.reload）が持つ */
export function rowsChanged(qc: QueryClient): Promise<void> {
  return Promise.all(ROWS.map((queryKey) => qc.invalidateQueries({ queryKey, refetchType: "none" }))).then(
    () => undefined,
  );
}

// ---- グループの名前・頭字・色を覚えている読み（K-1626）。鍵の名前は使う所が SHELL_KEY・MEMBERS_KEY・TREE_KEY として出す
/** 外枠（左のメニューの印・一覧の見出し・概要のグループの選び・保存した見方・作る面） */
export const SHELL_ANSWER_KEY = ["k138-shell", "shell"] as const;
/** メンバーの画面のグループの並び */
export const WS_MEMBERS_KEY = ["k420", "members"] as const;
/** ナレッジの木 */
export const KNOWLEDGE_TREE_KEY = ["k682", "knowledge", "tree"] as const;

/** 設定の画面が書くマスタ（設定の読みの鍵で指す） */
export type MasterKey =
  | typeof SETTINGS_STAGES_KEY
  | typeof SETTINGS_KINDS_KEY
  | typeof SETTINGS_FIELDS_KEY
  | typeof PRIORITIES_KEY
  | typeof MILESTONES_KEY
  // グループ（足す・直す・並びを替える小窓はメンバーの画面にある）
  | typeof WS_MEMBERS_KEY;

/** 書いたマスタ → 同じマスタを覚えている、ほかの読み */
const READERS: readonly { own: MasterKey; others: readonly QueryKey[] }[] = [
  { own: SETTINGS_STAGES_KEY, others: [LIST_STAGES_KEY, ...ROWS] },
  { own: SETTINGS_KINDS_KEY, others: [LIST_KINDS_KEY, TICKET_KINDS_KEY, ...ROWS] },
  // 追加項目は種別の口の答え（各種別の fields）で読まれる
  { own: SETTINGS_FIELDS_KEY, others: [LIST_KINDS_KEY, TICKET_KINDS_KEY] },
  { own: PRIORITIES_KEY, others: ROWS },
  { own: MILESTONES_KEY, others: [CREATE_MILESTONES_KEY, ...ROWS] },
  { own: WS_MEMBERS_KEY, others: [SHELL_ANSWER_KEY, KNOWLEDGE_TREE_KEY, ...ROWS] },
];

/** マスタを書いた後（開いている間に替わっていたと分かったときも）：そのマスタを覚えている読みを全部読み直す */
export async function rereadMaster(qc: QueryClient, own: MasterKey): Promise<void> {
  const others = READERS.find((r) => r.own === own)?.others ?? [];
  await Promise.all([own, ...others].map((queryKey) => qc.invalidateQueries({ queryKey })));
}

/** 運営のひな形の更新を受けた後：状態・種別・追加項目がまとめて替わる */
export async function rereadTemplateMasters(qc: QueryClient): Promise<void> {
  await Promise.all([SETTINGS_STAGES_KEY, SETTINGS_KINDS_KEY, SETTINGS_FIELDS_KEY].map((own) => rereadMaster(qc, own)));
}
