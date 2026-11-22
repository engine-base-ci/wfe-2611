"use client";
// 取引先の小さな部品（顔の丸・担当グループの札・鍵・第 2 ナビ）。値を受け取って描くだけ
import { Lock } from "lucide-react";
import type { ReactNode } from "react";
import type { GroupChip } from "./data";
import "./clients.css";

/** 取引先の頭文字の丸 */
export function Avatar({ initial, tone = "indigo" }: { initial: string; tone?: "indigo" | "teal" | "amber" | "plum" }) {
  return (
    <span className="k-f11c-av" data-tone={tone} aria-hidden="true">
      {initial}
    </span>
  );
}

/** 担当グループの札（EG 営業 など） */
export function GroupTag({ g }: { g: GroupChip }) {
  return (
    <span className="k-f11c-group">
      <span className="k-f11c-swatch" data-tone={g.tone} aria-hidden="true" />
      {g.code}
      <span className="k-f11c-group-name">{g.name}</span>
    </span>
  );
}

/** 「担当グループだけ」の鍵のしるし */
export function LockMark() {
  return (
    <span className="k-f11c-lock" title="担当グループだけに見える">
      <Lock size={12} aria-hidden="true" />
      <span>担当グループだけ</span>
    </span>
  );
}

export type SubKey = "all" | "requests" | "reviews";

/** 取引先の第 2 ナビ（左）：すべて・届いた依頼・検収待ち、と担当している取引先 */
/** empty：取引先がまだ 1 社も無い時点（数は 0・担当している取引先の一覧を出さない） */
export function ClientsSub({ active, extra, empty = false }: { active: SubKey; extra?: ReactNode; empty?: boolean }) {
  const item = (key: SubKey, mark: string, label: string, n: number) => (
    <li key={key}>
      <a
        className="k-f11c-sub-item"
        href={key === "requests" ? "/requests" : "/clients"}
        aria-current={active === key ? "page" : undefined}
      >
        <span className="k-f11c-sub-mark" aria-hidden="true">
          {mark}
        </span>
        <span className="k-f11c-sub-label">{label}</span>
        <span className="k-f11c-sub-n">{n}</span>
      </a>
    </li>
  );
  return (
    <aside className="k-f11c-sub" aria-label="取引先のメニュー">
      <ul>
        {item("all", "全", "すべての取引先", empty ? 0 : 6)}
        {item("requests", "依", "届いた依頼", empty ? 0 : 3)}
        {item("reviews", "検", "検収待ち", empty ? 0 : 2)}
      </ul>
      {empty ? null : <MineList />}
      {extra}
    </aside>
  );
}

/** 第 2 ナビの「担当している取引先」 */
function MineList() {
  return (
    <>
      <h2 className="k-f11c-sub-head">担当している取引先</h2>
      <ul>
        {(
          [
            ["セ", "セイコー株式会社"],
            ["京", "京蟻システム"],
            ["ミ", "合同会社ミナト"],
          ] as const
        ).map(([m, n]) => (
          <li key={n}>
            <a className="k-f11c-sub-item" href="/clients">
              <span className="k-f11c-sub-mark" aria-hidden="true">
                {m}
              </span>
              <span className="k-f11c-sub-label">{n}</span>
            </a>
          </li>
        ))}
      </ul>
    </>
  );
}
