// AI まわりの 8 画面（AI社員・やりとり・担当業務・業務の型・ルール・覚え直させる）が表の中で使う小さい物（K-2000 のそろえ）。
//   表そのものは共通の表（features/V2/company-model/list-table.tsx の ListTable）。ここは行の中の題名と、札の選択肢の作り方だけ。
//   三画面の左の一覧に列の多い表を入れる時は、一覧の箱に k-v2air-wide を付ける（左を広めに取る・rows.css）
import type { ReactNode } from "react";
import "./rows.css";

/** 表の中の題名（行き先が在れば押して開く・無ければ字だけ）。チケットの一覧の題名と同じクラス */
export function RowTitle({ href, children }: { href?: string; children: ReactNode }) {
  return href ? (
    <a className="k-list-link" href={href}>
      {children}
    </a>
  ) : (
    <span className="k-list-link">{children}</span>
  );
}

/** 行の中の印と字（AI社員の顔と名前 など） */
export function RowLead({ icon, children }: { icon: ReactNode; children: ReactNode }) {
  return (
    <span className="k-v2air-lead">
      {icon}
      {children}
    </span>
  );
}

/** 絞り込みの札の選択肢（名前がそのまま値） */
export const optionsOf = (names: readonly string[]): { value: string; label: string }[] =>
  names.map((n) => ({ value: n, label: n }));
