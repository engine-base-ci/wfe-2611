// 生成物（DESIGN-kaname.md の palette: から 04_design/gen_tokens.py --web が作る・K-1620）。手で直さない。
//   色の鍵の一覧はこの 1 つだけ。口・MCP・DB の鍵の表（app.color_keys）・画面の色の選びは、ここと同じ一覧かを単体の試験が見る。

/** 選べる色の鍵 16（並びは色相の順＝設定の色の選びの並び） */
export const COLOR_KEYS = ["gray", "brown", "red", "coral", "orange", "amber", "sage", "green", "teal", "teal-light", "blue", "indigo", "violet", "lavender", "plum", "pink"] as const;
export type ColorKey = (typeof COLOR_KEYS)[number];

/** 鍵 → 日本語の名前 */
export const COLOR_NAMES: Readonly<Record<ColorKey, string>> = {
  gray: "灰",
  brown: "茶",
  red: "赤",
  coral: "珊瑚",
  orange: "橙",
  amber: "黄土",
  sage: "若草",
  green: "緑",
  teal: "青緑",
  "teal-light": "浅葱",
  blue: "青",
  indigo: "藍",
  violet: "紫",
  lavender: "藤",
  plum: "葡萄",
  pink: "桃",
};

/** 前の鍵 → 今の鍵（1 版だけ受ける。次の版で外す・D-192.12） */
export const LEGACY_COLOR_KEYS: Readonly<Record<string, ColorKey>> = {
  danger: "red",
  neutral: "gray",
};

/** 色が無い・知らない鍵のときの色（灰） */
export const DEFAULT_COLOR_KEY: ColorKey = "gray";

export const isColorKey = (v: unknown): v is ColorKey =>
  typeof v === "string" && (COLOR_KEYS as readonly string[]).includes(v);

/** 受けた字 → 色の鍵（前の鍵は今の鍵に読み替える）。16 の鍵でも前の鍵でもなければ undefined */
export function toColorKey(v: unknown): ColorKey | undefined {
  if (isColorKey(v)) return v;
  if (typeof v === "string" && Object.hasOwn(LEGACY_COLOR_KEYS, v)) return LEGACY_COLOR_KEYS[v];
  return undefined;
}
