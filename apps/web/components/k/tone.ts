// 色の段の決め（v1.0.4・K-1434・D-128.189・D-128.190）。状態・種別・優先度・役割・人の色を 1 か所で決める（design-system §10）。
//   画面ごとの別の決め（F7 overview/head.tsx・F4 ticket-list/list-table.tsx・F4 create-ticket/detail-head.tsx の表・
//   F7 overview-data.ts と F7 notice-text.ts の人の色）は K-1438・K-1439 がここを読む形に替える。
//   色の値は正本の色の段（data-f7-tone → トークン --k-f7-tone*）だけを使い、ここは「何に・どの段」を決めるだけ。口を呼ばない
import { KIND_COLOR_KEY } from "../../lib/api/kind-color";

export type Tone =
  | "neutral"
  | "indigo"
  | "tertiary"
  | "warning"
  | "progress"
  | "amber"
  | "success"
  | "danger"
  | "hold"
  | "teal"
  | "teal-light"
  | "lavender"
  | "plum"
  | "coral"
  | "sage"
  // 選べる色 16 で足した 8 つの鍵（K-1620）。口の color_key をそのまま段に使う所（優先度の印など）のための寄せ。
  //   段の値は正本の tones:（今その物が見えている組）。K-1623〜K-1625 が全部の所をタグ（ColorTag）に替えたら消す
  | "gray"
  | "red"
  | "orange"
  | "green"
  | "blue"
  | "violet"
  | "brown"
  | "pink";

/** 状態（作業の段）の名前 → 色の段（キャンバス Main・Gantt と同じ組） */
export const STAGE_TONE: Readonly<Record<string, Tone>> = {
  未着手: "neutral",
  作業中: "indigo",
  確認中: "tertiary",
  承認待ち: "warning",
  実行中: "progress",
  渡し中: "amber",
  完了: "success",
  保留: "hold",
};
/** 既定の状態の鍵（ticket_stages.key・名前を替えても残る）→ 色の段。鍵の決めが名前の決めより勝つ */
export const STAGE_KEY_TONE: Readonly<Record<string, Tone>> = {
  todo: "neutral",
  doing: "indigo",
  hold: "hold",
  checking: "tertiary",
  awaiting_approval: "warning",
  running: "progress",
  done: "success",
};
/** 状態の段：鍵の決め → 名前の決め → 中立 */
export const stageTone = (name: string, key?: string | null): Tone =>
  (key ? STAGE_KEY_TONE[key] : undefined) ?? STAGE_TONE[name] ?? "neutral";

/** 種別の名前 → 色の段（キャンバス Main・Calendar：タスク teal・QA 赤・課題 橙・会議 紫） */
export const KIND_TONE: Readonly<Record<string, Tone>> = {
  タスク: "teal",
  QA: "danger",
  課題: "warning",
  会議: "tertiary",
};
/** 種別の色の値（口が返す #RRGGBB・マスタで作った種別の色）→ 色の段。既定の 4 つは名前の決めが勝つ（どの画面でも同じ顔）。
 *  鍵の表は口の側 lib/api/kind-color.ts（components/k に生の色を書かない・K-24）。ここは段の型に合わせて書き出すだけ */
export const KIND_COLOR_TONE: Readonly<Record<string, Tone>> = KIND_COLOR_KEY;
/** 種別の段：名前の決め → 色の値の決め → 中立 */
export const kindTone = (name: string, color?: string | null): Tone =>
  KIND_TONE[name] ?? (color ? KIND_COLOR_TONE[color.toUpperCase()] : undefined) ?? "neutral";

/** 優先度（高・中・低）→ 色の段と向き（印は矢印。色だけで伝えない） */
export const PRIORITY_LOOK: Readonly<Record<string, { tone: Tone; dir: "up2" | "up" | "flat" | "down" }>> = {
  high: { tone: "danger", dir: "up" },
  mid: { tone: "amber", dir: "flat" },
  low: { tone: "neutral", dir: "down" },
};

/** 人の色（人の id から決まる・同じ人はどの画面でも同じ色）。6 色はデータの色（面に使わず丸と線だけ） */
const PERSON_TONES: readonly Tone[] = ["teal", "indigo", "lavender", "amber", "coral", "sage"];
export const personTone = (id: string): Tone =>
  PERSON_TONES[Array.from(id).reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 0) % PERSON_TONES.length] ?? "indigo";

/** 頭文字（表示名の最初の 1 字） */
export const initialOf = (name: string): string => Array.from(name.trim())[0] ?? "";

/** 役割（ワークスペースの役）→ 色の段（管理者 紺・マネージャー 青緑・メンバー 薄紫・閲覧のみ 灰） */
export const ROLE_TONE: Readonly<Record<string, Tone>> = {
  管理者: "indigo",
  マネージャー: "teal",
  メンバー: "lavender",
  閲覧のみ: "neutral",
};
export const roleTone = (name: string): Tone => ROLE_TONE[name] ?? "neutral";
