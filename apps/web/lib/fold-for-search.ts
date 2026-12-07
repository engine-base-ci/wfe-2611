// 探す字のそろえ（v1.0.4・K-1407・要望 R1）。画面の中で名前・メール・グループ名を絞る所は全部これを使う（使う所の置き換えは K-1408）。
//   foldForSearch はサーバーの app.search_norm（packages/db/migrations/0062_search_norm_dash.sql）と同じ手順・同じ順。
//   サーバーの探す口（/ops・/audit・チケット）はこの部品を使わない（口の側で app.search_norm が比べる）

/** ハイフンの種類 7 字（U+2010〜U+2015・U+2212）。サーバーの translate の並びと同じ */
const DASH_KINDS = /[‐-―−]/g;
/** 英数字にはさまれた長音（英数字の判定は小文字にする前） */
const LONG_MARK_BETWEEN_ALNUM = /([0-9A-Za-z])ー(?=[0-9A-Za-z])/g;
/** 空白の続き（全角の空白・タブ・改行も） */
const SPACE_RUN = /\s+/g;

/** そろえの手順（サーバーの app.search_norm の入れ子と同じ順・components/ai/list.tsx の searchNorm と同じ形に写さない） */
const FOLD_STEPS: readonly ((s: string) => string)[] = [
  (s) => s.normalize("NFKC"),
  (s) => s.replace(DASH_KINDS, "-"),
  (s) => s.replace(LONG_MARK_BETWEEN_ALNUM, "$1-"),
  (s) => s.replace(SPACE_RUN, " "),
  (s) => s.toLowerCase(),
];

/**
 * 探す字をそろえる。サーバーの app.search_norm（0062）と同じ：
 * ① NFKC ② ハイフンの種類を「-」 ③ 英数字にはさまれた長音を「-」 ④ 空白の続きを半角の空白 1 つ ⑤ 小文字。前後の空白は落とさない
 */
export const foldForSearch = (s: string): string => FOLD_STEPS.reduce((acc, step) => step(acc), s);

/** そろえた後に空白を全部除く（画面の中で絞るときだけ・「鈴木一郎」でも「鈴木 一郎」に当たる） */
const squeezed = (s: string): string => foldForSearch(s).replace(SPACE_RUN, "");

/**
 * 画面の中で絞る当たり：探す字が空（空白だけを含む）なら全部に当たる。そうでなければ texts のどれかが探す字を含めば当たる。
 * 画面の中で絞るときは空白を除いて比べる。字は正規表現にしない
 */
export function matchesSearch(texts: readonly string[], query: string): boolean {
  const q = squeezed(query);
  if (q === "") return true;
  return texts.some((t) => squeezed(t).includes(q));
}
