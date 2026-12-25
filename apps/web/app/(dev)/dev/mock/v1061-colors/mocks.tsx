// 色のタグの下絵（v1.0.6.1・D-192.13）の状態の並び。正の欄（11_tickets/K-1620.md・K-1622.md の mock:）が指す状態の id。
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
  { id: "v1061-colors-list", screen: "tickets", label: "一覧のセル：種別・状態・優先度のタグ（会社が足した状態も同じ形）", ticket: "K-1623" },
  { id: "v1061-colors-detail", screen: "tickets", label: "詳細の頭のタグと、項目の欄の状態・種別・優先度・マイルストーン", ticket: "K-1623" },
  { id: "v1061-colors-select", screen: "tickets", label: "選ぶ欄：選んだ値と行が同じ色・同じ形", ticket: "K-1623" },
  { id: "v1061-colors-band", screen: "tickets", label: "探す帯の状態の札：状態のマスタの並びと色・押した札 1 つ", ticket: "K-1623" },
  { id: "v1061-colors-links", screen: "tickets", label: "つながり・子チケットの行の状態", ticket: "K-1623" },
  { id: "v1061-colors-claude", screen: "tickets", label: "Claude のカード：一覧のカードと 1 枚のカードの状態も同じタグ", ticket: "K-1623" },
  { id: "v1061-colors-gantt", screen: "tickets", label: "ガントの棒と凡例：棒＝状態の濃い色＋暗い字・完了＝淡い地＋線＋チェック・期限切れ＝外側の赤い輪＋炎・親の帯＝親の状態の色・左の表の状態は小さいタグ", ticket: "K-1624" },
  { id: "v1061-colors-calendar", screen: "tickets", label: "カレンダー：予定は種別の色の小さいタグ・期限切れは炎・日の小窓は種別と状態のタグ", ticket: "K-1624" },
  { id: "v1061-colors-overview", screen: "tickets", label: "概要：状態ごとの数は状態のタグと数・内訳の棒は状態の濃い色・マイルストーンは旗のタグと選んだ色の進み", ticket: "K-1624" },
  { id: "v1061-colors-pick", screen: "tickets", label: "設定の色の選び 16：色相の順の 2 段（狭い幅は折り返す）・今の色に輪とチェック・下に見え方のタグと色の名前（状態・種別・優先度）", ticket: "K-1625" },
  { id: "v1061-colors-settings", screen: "tickets", label: "設定の一覧のタグ：状態・種別は丸・優先度は向きの矢印。直す行の色の選びも同じ部品", ticket: "K-1625" },
  { id: "v1061-colors-pick-more", screen: "tickets", label: "設定の色の選び 16：マイルストーン（既定は藍・旗）・追加項目の選択肢（既定は灰・丸）・グループ", ticket: "K-1626" },
  { id: "v1061-colors-more", screen: "tickets", label: "出す所：マイルストーンの旗のタグと期日・追加項目の値の選択肢のタグ（1 つ選ぶ・複数選ぶ）・グループの印（形は今の四角のまま・色を選んでいないグループは灰）", ticket: "K-1626" },
];
