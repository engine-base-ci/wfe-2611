"use client";
// ワークスペースの管理の枠（K-1690）：会社の帯（ロゴの印・会社名・「ワークスペースの管理 ・ あなたは管理者」）・第 2 ナビ・本文。
//   メンバー・メンバーの 1 人・チケットの設定・記録・つないだ AI・設定の全部のタブがこの 1 つを使う。タブごとに帯やナビを組み立てない
//   （組み立てを写すと、チケットの設定だけ「記録・つないだ AI・設定」が準備中のまま残ったように、タブごとにずれる）。
//   known＝false（役がまだ分からない・管理者と決まっていない）：帯の「あなたは管理者」と第 2 ナビを出さない（K-1404・K-1405）
import type { ReactNode } from "react";
import { WsSub, type WsSubItemOverrides, type WsSubKey } from "@/features/F10/invite/views";
import { AdminHead } from "./admin-head";

/** 「メンバー」はどのタブからも一覧の道へ（部品の既定 #members は下絵の中の道） */
const ITEMS: WsSubItemOverrides = { members: { href: "/members" } };

export interface AdminFrameProps {
  /** いま開いているタブ */
  active: WsSubKey;
  known?: boolean;
  /** 会社名の上書き（設定で名前を直した直後の字）。無ければ外枠と同じ「自分の情報」の名前 */
  company?: string;
  /** 「メンバー」の横の数。分からなければ出さない */
  members?: number | undefined;
  children: ReactNode;
}

export function AdminFrame({ active, known = true, company, members, children }: AdminFrameProps) {
  return (
    <>
      <AdminHead known={known} {...(company === undefined ? {} : { company })} />
      <div className="k-me-wrap">
        {known ? <WsSub active={active} items={ITEMS} {...(members === undefined ? {} : { members })} /> : null}
        {children}
      </div>
    </>
  );
}
