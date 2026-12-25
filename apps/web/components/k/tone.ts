// 人の色と役割の色の決め（v1.0.4・K-1434・D-128.189・D-128.190・design-system §10）。
//   状態・種別・優先度の「名前 → 色」の表はここに無い（K-1625 で消した）。会社が選ぶ色は color-of.ts の colorOf が口の color_key から決め、色のタグ（color-tag.tsx）で描く（D-192.13）。
//   ここで決めるのは、会社が選ばない色（人の丸・役割の札）だけ。色の値は正本の色の段（data-f7-tone → トークン --k-f7-tone*）だけを使う。口を呼ばない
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
  // 選べる色 16 で足した 8 つの鍵（K-1620）。口の color_key をそのまま段に使う所（グループの印）のための寄せ。
  //   段の値は正本の tones:。K-1626 がグループの印を色の鍵（colorOf）に替えたら消す
  | "gray"
  | "red"
  | "orange"
  | "green"
  | "blue"
  | "violet"
  | "brown"
  | "pink";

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
