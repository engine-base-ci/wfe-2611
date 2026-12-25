// 遅れて出てくる部品（遅く読む本文の編集など）へ焦点を移してよいかを決める（K-1615）。
//   「開いたら本文に焦点」は、部品が出てくるまでの間に人が別の欄（題名・説明・コメントの欄など）へ焦点を置いて打ち始めていたら、
//   奪ってはいけない（奪うと、打っている途中の字が本文に入る）。DOM に触らない純粋な関数（単体の試験は node で流す）

/** 見分けに要る物だけ（Element の一部。試験は同じ形の値を渡す） */
export interface FocusHolder {
  tagName: string;
  isContentEditable?: boolean;
  closest?: (selector: string) => unknown;
}

const TYPING_TAGS: readonly string[] = ["INPUT", "TEXTAREA", "SELECT"];

/** 人が字を打つ所に焦点が在るか（input・textarea・select・書ける本文） */
export function isTypingTarget(active: FocusHolder | null | undefined): boolean {
  if (!active) return false;
  return TYPING_TAGS.includes(active.tagName.toUpperCase()) || active.isContentEditable === true;
}

/**
 * 遅れて出てきた部品へ焦点を移してよいか。
 *   焦点がどこにも無い（body）・押したボタンのまま → 移してよい。
 *   人が字を打つ所に焦点が在る → 移さない。
 *   keepInside（その画面の入れ物の選び方）を渡したら、その中に焦点が在るときも移さない（ボタンへ Tab で進んだ人も動かさない）。
 */
export function mayTakeFocus(active: FocusHolder | null | undefined, keepInside?: string): boolean {
  if (!active) return true;
  if (isTypingTarget(active)) return false;
  if (keepInside && active.closest?.(keepInside)) return false;
  return true;
}
