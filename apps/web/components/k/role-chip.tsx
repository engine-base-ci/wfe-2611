// 役割の色の札（v1.0.4・K-1434・D-128.190）。淡い面＋濃い字・左に濃い色の小さな丸。
//   役割（管理者・マネージャー・メンバー・閲覧のみ）は会社が色を選ばない決まった 4 つなので、色のタグ（ColorTag・color_key）ではなく、
//   役割の色の決め（tone.ts の roleTone）と正本の色の段（data-f7-tone）で描く（K-1625 の決め）。段を外から渡す口は持たない
import "@/features/F7/overview/tones.css";
import "./chip.css";
import { roleTone } from "./tone";

export function RoleChip({ name }: { name: string }) {
  return (
    <span className="k-chip" data-f7-tone={roleTone(name)}>
      <span className="k-chip-dot" aria-hidden="true" />
      <span className="k-chip-text">{name}</span>
    </span>
  );
}
