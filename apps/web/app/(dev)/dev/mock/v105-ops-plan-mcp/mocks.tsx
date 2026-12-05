// v1.0.5 T9 の下絵の状態の並び（運営：配るもの › プラン › Claude から使う）。1 つの id ＝ 1 つの状態。幅 1440 と 375 で見る
export interface MockEntry {
  id: string;
  no: string;
  label: string;
  ticket: string;
}

export const MOCKS: readonly MockEntry[] = [
  { id: "pm-now", no: "T9-1", label: "普通：既定（全プランで全部できる・トグルは全部入り）・保存は押せない（変えたところがありません）", ticket: "T9" },
  { id: "pm-loading", no: "T9-2", label: "読み込み中", ticket: "T9" },
  { id: "pm-empty", no: "T9-3", label: "空：まだどの会社も Claude につないでいない", ticket: "T9" },
  { id: "pm-toggled", no: "T9-4a", label: "変えた直後（トグルを 1 つ押した・その場で「できない」に替わり帯が出る）", ticket: "T9" },
  { id: "pm-dirty", no: "T9-4", label: "変えている途中（3 つを切った・下に保存していない帯）", ticket: "T9" },
  { id: "pm-confirm", no: "T9-5", label: "保存の確かめ（変わること・使っている会社への影響・起きること・知らせ・理由・本人確認）", ticket: "T9" },
  { id: "pm-confirm-noreason", no: "T9-6", label: "保存の確かめ：理由が空（保存を押せない）", ticket: "T9" },
  { id: "pm-saving", no: "T9-6a", label: "保存中（本人確認の後・答えを待つ間は閉じず、トグルも押せない）", ticket: "T9" },
  { id: "pm-saved", no: "T9-7", label: "保存した後（いまから効く・知らせた・記録した）", ticket: "T9" },
  { id: "pm-conflict", no: "T9-8", label: "エラー：ほかの人が先に変えた（保存できない）", ticket: "T9" },
  { id: "pm-error", no: "T9-9", label: "エラー：読み込めない", ticket: "T9" },
  { id: "pm-readonly", no: "T9-10", label: "押せない理由つき：「配るもの」ができない運営の人は見るだけ", ticket: "T9" },
  { id: "pm-log", no: "T9-11", label: "プランの記録（Claude から使える物の変えも並ぶ）", ticket: "T9" },
];
