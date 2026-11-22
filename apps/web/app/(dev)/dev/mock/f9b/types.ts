// 段 10b（チケットの整理）の下絵のモックの型。1 つの id ＝ 1 つの状態（製品の時点つき）
export type ProductState = "PS0" | "PS2";
export interface MockEntry {
  id: string;
  /** 状態の番号（「1-1」＝会話の 1 つ目） */
  no: string;
  /** 画面（flow の screen id） */
  screen: string;
  /** 製品の時点（PS0＝PC がつながっていない／PS2＝使っている） */
  ps: ProductState;
  label: string;
  /** 段 10b の親の番号 */
  ticket: string;
  /** この状態を本物にする画面の葉 */
  leaf: string;
}
