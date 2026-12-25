// 色の鍵を決める、たった 1 つの関数（K-1622・D-192.13）。
//   口の答えの参照（状態・種別・優先度・グループ・マイルストーン・追加項目の選択肢）が持つ color_key を読み、選べる色 16 の鍵にして返す。
//   名前や key から色を決めない（設定で変えた色がどこでも同じに出る）。鍵が無い・16 の外は gray。前の名前（danger・neutral）は 1 版だけ今の鍵に直す。
//   画面はこの関数の答えを ColorTag の color に渡すだけで、色の値・色の表を持たない（止める検査 color-gate.json）
// 色の鍵だけの入口から読む（口の形の表まで Claude のカードと画面の束に入れない）
import { DEFAULT_COLOR_KEY, toColorKey, type ColorKey } from "@kaname/contracts/colors";

export type { ColorKey };

/** 色を持つ参照（口の答えの kind・stage・scope・milestone・選択肢・優先度のマスタの行）。無い物は null・undefined のまま渡せる */
export type ColorRef = { readonly color_key?: string | null } | null | undefined;

/** 参照の色の鍵。無ければ gray */
export function colorOf(ref: ColorRef): ColorKey {
  return toColorKey(ref?.color_key) ?? DEFAULT_COLOR_KEY;
}
