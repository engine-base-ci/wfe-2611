// グレー表示の直し（v1.0.7・DEV-13）の下絵の状態の並び。正の欄（11_tickets/K-1960.md・K-1961.md の mock:）が指す状態の id と、作る前に見てもらう案（K-1962・K-1963）。
//   部品先行（design-system.md §8）：本番の部品（features/F3/connect-pc の UsageMeters・features/F7/calendar の CalendarGrid・DayDialog・components/k の Dialog）に
//   見本の値を渡すだけ（口は呼ばない）。描き手は render.tsx。
//   状態の並びは機械が読む（scripts/ci/canvas_field_gate.py）：{ id, screen, label, ticket } の順と引用符を崩さない。

export interface MockEntry {
  id: string;
  screen: "tickets" | "bridge-setup" | "members";
  label: string;
  /** この状態を本物にする葉 */
  ticket: string;
}

// prettier-ignore
export const MOCKS: readonly MockEntry[] = [
  { id: "v107-gray-usage", screen: "bridge-setup", label: "PC と使った量：5 時間の枠に「いま 32% ・ 14:10 にまた満ちる」と長さ 32% の帯（今月は元の値が無いので空のまま）", ticket: "K-1960" },
  { id: "v107-gray-usage-over", screen: "bridge-setup", label: "PC と使った量：枠を超えた 120%（字は 120%・帯は端まで）", ticket: "K-1960" },
  { id: "v107-gray-day-create", screen: "tickets", label: "カレンダーの日の小窓：下の「この日が期限のチケットを作る」が押せる（押すと題名と期限の入った作る面が開く）", ticket: "K-1961" },
  { id: "v107-gray-calendar-week", screen: "tickets", label: "案：カレンダーの「週」。同じ格子の 1 行で、その日の全部を縦に並べる（「ほか N 件」を出さない）。前後は週ごとに移る", ticket: "K-1962" },
  { id: "v107-gray-member-usage", screen: "members", label: "案：メンバーの「詳しく」。その人の使った量を小窓で出す（自分の設定と同じ箱・読むだけ）", ticket: "K-1963" },
];
