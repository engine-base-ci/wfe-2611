// 色のタグの下絵（v1.0.6.1・D-192.12）の状態の並び。正の欄（11_tickets/K-1620.md・K-1622.md の mock:）が指す状態の id。
//   決める人が見た下絵は ticket-colors（2026-12-24 本人 OK）。部品先行（design-system.md §8）：本番の部品（components/k の ColorTag・ColorFace）と
//   契約の色の鍵（@kaname/contracts の COLOR_KEYS・COLOR_NAMES）だけを並べる。色の値・名前から色を決める表をここに持たない。描き手は render.tsx。
//   状態の並びは機械が読む（scripts/ci/canvas_field_gate.py）：{ id, screen, label, ticket } の順と引用符を崩さない。

export interface MockEntry {
  id: string;
  screen: "tickets";
  label: string;
  /** この状態を本物にする葉 */
  ticket: string;
}

// prettier-ignore
export const MOCKS: readonly MockEntry[] = [
  { id: "v1061-colors-palette", screen: "tickets", label: "選べる色 16：鍵ごとのタグ（丸＝濃い色・地＝淡い色・字＝濃い字）。明るい見た目と暗い見た目で見る", ticket: "K-1620" },
  { id: "v1061-colors-tag", screen: "tickets", label: "色のタグの形（1 つだけ）：大きさ 2 つ・状態と種別は丸・優先度は向きの矢印・マイルストーンは旗・グループ・追加項目の選択肢・長い名前", ticket: "K-1622" },
];
