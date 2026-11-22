"use client";
// 段 11 の下絵：メンバーの 1 人（md-*）。部品は features/F10/member（値を受け取って描くだけ）。
//   キャンバス WsMember・EdMemberRemove・EdMemberMenu。キャンバスに無い状態の画面の字は「仮」
import type { ReactNode } from "react";
import { Callout, ErrorState } from "@/components/k";
import { AlsoDialog, MoveDialog, PermDialog } from "@/features/F10/member/dialogs-group";
import { ResetTwoFaConfirm, ResumeConfirm, SuspendConfirm } from "@/features/F10/member/dialogs-confirm";
import { RemoveDialog, type RemoveMode } from "@/features/F10/member/dialog-remove";
import type { MemberDetailData, TicketHand } from "@/features/F10/member/types";
import { MemberPage } from "@/features/F10/member/views";
import type { Theme } from "@/lib/theme";
import { WsFrame } from "./frame";

const BASE: MemberDetailData = {
  name: "鈴木 一郎",
  email: "suzuki@engine-base.example",
  since: "2026-04-10",
  group: "営業",
  role: "メンバー",
  roleNote: "11/02 にマネージャーから（高本）",
  also: [],
  bundle: "メンバー（チケットを作る・自分の担当を進める・承認待ちに答える）",
  added: [{ label: "見積を承認（100 万円まで）", note: "高本が 10/12 に足した" }],
  removed: [],
  ticketLine: "担当 6 件 ・ 承認する人 2 件 ・ 期限切れ 0",
  clientLine: "株式会社ソラ （取引先の担当）",
  pcLine: "PC つながっている（MacBook Air）",
  pcTone: "ok",
  runsLine: "今月の実行 212 回 ・ 人ごとの枠の 41%",
  stuckLine: "止まった（7 日） 0",
  loginHow: "パスキー 2 つ",
  twofa: "付けていない（パスキーで入るので要らない）",
  twofaApp: false,
  lastLogin: "11/02 09:12 ・ iPhone",
  records: [
    { when: "11/02 09:58", text: "役割が マネージャー → メンバー（高本）" },
    { when: "10/12 14:20", text: "見積の承認を足した（高本）" },
  ],
};
const SELF: MemberDetailData = {
  ...BASE,
  name: "高本 聖斗",
  email: "takamoto@engine-base.example",
  role: "管理者",
  roleNote: "ワークスペースを作った人",
  bundle: "管理者（ワークスペースの管理・すべてのチケット）",
  added: [],
  records: [{ when: "11/02 09:12", text: "入った（iPhone）" }],
};
const SUSPENDED: MemberDetailData = {
  ...BASE,
  name: "山口 健",
  email: "yamaguchi@engine-base.example",
  group: "受託開発",
  role: "閲覧のみ",
  roleNote: "10/01 に足した（佐藤）",
  bundle: "閲覧のみ（見るだけ）",
  added: [],
  ticketLine: "担当 0 件 ・ 承認する人 0 件 ・ 期限切れ 0",
  clientLine: "なし",
  pcLine: "分身なし（見るだけ）",
  pcTone: "none",
  runsLine: "今月の実行 0 回 ・ 人ごとの枠の 0%",
  suspended: true,
  records: [{ when: "11/01 17:40", text: "一時的に止めた（高本）" }],
};
const APP_USER: MemberDetailData = {
  ...BASE,
  name: "田中 美咲",
  email: "tanaka@engine-base.example",
  also: ["経理"],
  pcLine: "PC 3 日つながっていない",
  pcTone: "warn",
  loginHow: "パスワード",
  twofa: "付けている（認証アプリ）",
  twofaApp: true,
};
const LAST_ADMIN: MemberDetailData = {
  ...BASE,
  name: "佐藤 花子",
  email: "sato@engine-base.example",
  role: "管理者",
  roleNote: "いまの管理者は 1 人だけ",
  bundle: "管理者（ワークスペースの管理・すべてのチケット）",
  added: [],
};

const TICKETS: readonly TicketHand[] = [
  { code: "EG-126", title: "セイコー様 更新の見積", status: "確認中" },
  { code: "EG-129", title: "契約書の更新版を送る", status: "未着手" },
  { code: "EG-131", title: "セイコー様 来期の提案", status: "作業中" },
  { code: "EG-119", title: "問い合わせ（山田様）に一次返信", status: "渡し中", handing: true },
];

function Page({
  theme,
  d = BASE,
  dialog,
  notice,
}: {
  theme: Theme;
  d?: MemberDetailData;
  dialog?: ReactNode;
  notice?: ReactNode;
}) {
  return (
    <WsFrame theme={theme} active="members" tail={d.name} dialog={dialog}>
      <MemberPage d={d} notice={notice} />
    </WsFrame>
  );
}

function remove(theme: Theme, mode: RemoveMode): ReactNode {
  const rows = mode === "none" ? [] : TICKETS;
  return <Page theme={theme} dialog={<RemoveDialog name="鈴木 一郎" mode={mode} tickets={rows} />} />;
}

export function renderMember(id: string, theme: Theme): ReactNode | null {
  switch (id) {
    case "md-view":
      return <Page theme={theme} />;
    case "md-self":
      return <Page theme={theme} d={SELF} />;
    case "md-suspended":
      return <Page theme={theme} d={SUSPENDED} />;
    case "md-failed":
      return (
        <WsFrame theme={theme} active="members">
          <section className="k-root k-page k-me-page k-inv-page" aria-label="メンバーの 1 人">
            <ErrorState code="E-PAGE-001" acts={["/members"]} />
          </section>
        </WsFrame>
      );
    case "md-move":
      return <Page theme={theme} dialog={<MoveDialog open name="鈴木 一郎" from="営業" to="受託開発" />} />;
    case "md-also":
      return (
        <Page
          theme={theme}
          d={{ ...BASE, also: ["受託開発"] }}
          dialog={<AlsoDialog open name="鈴木 一郎" also={["受託開発"]} add="経理" />}
        />
      );
    case "md-perm":
      return (
        <Page theme={theme} dialog={<PermDialog open name="鈴木 一郎" bundle={BASE.bundle} added={BASE.added} />} />
      );
    case "md-suspend":
      return <Page theme={theme} dialog={<SuspendConfirm name="鈴木 一郎" />} />;
    case "md-resume":
      return <Page theme={theme} d={SUSPENDED} dialog={<ResumeConfirm name="山口 健" />} />;
    case "md-remove":
      return remove(theme, "all");
    case "md-remove-each":
      return remove(theme, "each");
    case "md-remove-none":
      return remove(theme, "none");
    case "md-remove-last-admin":
      return (
        <Page
          theme={theme}
          d={LAST_ADMIN}
          notice={
            <Callout tone="danger" title="外せません">
              佐藤 花子は、いまの管理者の最後の 1 人です。先にほかの人を管理者にしてから、外してください
            </Callout>
          }
        />
      );
    case "md-2fa-reset":
      return <Page theme={theme} d={APP_USER} dialog={<ResetTwoFaConfirm name="田中 美咲" />} />;
    default:
      return null;
  }
}
