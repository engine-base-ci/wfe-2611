"use client";
// 段 11 の下絵：メンバーの 1 人（md-*）。部品は features/F10/member（値を受け取って描くだけ）。
//   キャンバス WsMember・EdMemberRemove・EdMemberMenu。「できること」の欄と小窓は作らない（D-154.10）。キャンバスに無い状態の画面の字は「仮」
import type { ReactNode } from "react";
import { Callout, ErrorState } from "@/components/k";
import { EditForm, type BelongActs } from "@/features/F10/member/belong";
import { RemoveGroupConfirm, RemoveMainDialog } from "@/features/F10/member/dialogs-belong";
import { AlsoDialog } from "@/features/F10/member/dialogs-group";
import { ResumeConfirm, SuspendConfirm } from "@/features/F10/member/dialogs-confirm";
import { RemoveDialog, type RemoveMode } from "@/features/F10/member/dialog-remove";
import type { BelongGroup, MemberDetailData, TicketHand } from "@/features/F10/member/types";
import { colorOf } from "@/components/k/color-of";
import { MemberPage } from "@/features/F10/member/views";
import type { Theme } from "@/lib/theme";
import { WsFrame } from "./frame";

const COMPANY = { name: "株式会社ENGINE BASE", initial: "株" };
/** 設定で選んだグループの色（左のメニュー frame.tsx の GROUPS と同じ） */
const SCOPES = [
  { id: "eg", color_key: "teal" },
  { id: "jd", color_key: "plum" },
  { id: "kr", color_key: "amber" },
];
const EG: BelongGroup = { id: "eg", name: "営業", code: "EG", role: "メンバー", primary: true };
const JD: BelongGroup = { id: "jd", name: "受託開発", code: "JD", role: "メンバー", primary: false };
const KR: BelongGroup = { id: "kr", name: "経理", code: "KR", role: "メンバー", primary: false };

const BASE: MemberDetailData = {
  id: "suzuki",
  name: "鈴木 一郎",
  short: "鈴木",
  email: "suzuki@engine-base.example",
  since: "2026年4月10日",
  admin: false,
  owner: false,
  self: false,
  suspended: false,
  company: null,
  companyId: "top",
  groups: [EG],
  assigned: { tickets: 6, overdue: 0, handing: 0, hidden: 0 },
  pcLine: "PC つながっている（MacBook Air）",
  pcTone: "ok",
  runsLine: "今月の実行 — ・ 人ごとの枠 —",
  stuckLine: "止まった（7 日） 0",
  loginHow: "パスキー 2 つ",
  twofa: "付けていない（パスキーで入るので要らない）",
  twofaApp: false,
  lastLogin: "11/02 09:12",
  records: [
    // 記録のことばは action ごとの決まった字（役割が変わった・K-819 の最近の記録）。前と後の役割は記録の画面（K-825）で見る
    { when: "11/02 09:58", text: "役割が変わった（高本）" },
    { when: "10/12 14:20", text: "グループが変わった（高本）" },
  ],
};
/** 2 つのグループを兼ねる人（編集・外すの下絵） */
const DUAL: MemberDetailData = { ...BASE, groups: [EG, JD] };
const SELF: MemberDetailData = {
  ...BASE,
  id: "taka",
  name: "高本 聖斗",
  short: "高本",
  email: "takamoto@engine-base.example",
  admin: true,
  owner: true,
  self: true,
  records: [{ when: "11/02 09:12", text: "入った" }],
};
const SUSPENDED: MemberDetailData = {
  ...BASE,
  id: "yamaguchi",
  name: "山口 健",
  short: "山口",
  email: "yamaguchi@engine-base.example",
  groups: [{ ...JD, role: "閲覧のみ", primary: true }],
  assigned: { tickets: 0, overdue: 0, handing: 0, hidden: 0 },
  pcLine: "分身なし（見るだけ）",
  pcTone: "none",
  suspended: true,
  records: [{ when: "11/01 17:40", text: "一時的に止めた（高本）" }],
};
const APP_USER: MemberDetailData = {
  ...BASE,
  id: "tanaka",
  name: "田中 美咲",
  short: "田中",
  email: "tanaka@engine-base.example",
  groups: [EG, KR],
  pcLine: "PC 3 日つながっていない",
  pcTone: "warn",
  loginHow: "パスワード",
  twofa: "付けている（認証アプリ）",
  twofaApp: true,
};
const LAST_ADMIN: MemberDetailData = {
  ...BASE,
  id: "sato",
  name: "佐藤 花子",
  short: "佐藤",
  // 下絵と突き合わせる試験（K822-UI-001）の答えは、名前と役割だけを替えた鈴木の答え
  admin: true,
};
/** 会社そのものだけに所属する人（件数は、見えないグループの分もある形） */
const COMPANY_ONLY: MemberDetailData = {
  ...BASE,
  company: { id: "top", name: "会社", code: "会", role: "閲覧のみ", primary: true },
  groups: [],
  assigned: { tickets: 3, overdue: 1, handing: 1, hidden: 2 },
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
  belong,
}: {
  theme: Theme;
  d?: MemberDetailData;
  belong?: BelongActs;
  dialog?: ReactNode;
  notice?: ReactNode;
}) {
  return (
    <WsFrame theme={theme} active="members" tail={d.name} dialog={dialog}>
      <MemberPage
        d={d}
        company={COMPANY}
        toneOf={(id) => colorOf(SCOPES.find((s) => s.id === id))}
        notice={notice}
        {...(belong ? { belong } : {})}
      />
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
    case "md-edit":
      return (
        <Page
          theme={theme}
          d={DUAL}
          belong={{
            editing: "jd",
            form: (
              <EditForm
                name="受託開発"
                value="jd"
                options={[
                  { value: "jd", label: "受託開発" },
                  { value: "kr", label: "経理" },
                ]}
                mainName="営業"
                main={false}
                unchanged
              />
            ),
          }}
        />
      );
    case "md-out":
      return (
        <Page
          theme={theme}
          d={DUAL}
          dialog={
            <RemoveGroupConfirm open name="鈴木 一郎" group="受託開発" effect="受託開発のチケットが見えなくなります" />
          }
        />
      );
    case "md-out-main":
      return (
        <Page
          theme={theme}
          d={DUAL}
          dialog={
            <RemoveMainDialog
              open
              name="鈴木 一郎"
              group="営業"
              effect="営業のチケットが見えなくなります"
              next="jd"
              options={[{ value: "jd", label: "受託開発" }]}
            />
          }
        />
      );
    case "md-company":
      return <Page theme={theme} d={COMPANY_ONLY} />;
    case "md-also":
      return (
        <Page theme={theme} d={DUAL} dialog={<AlsoDialog open name="鈴木 一郎" also={["受託開発"]} add="経理" />} />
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
      return <Page theme={theme} d={APP_USER} />;
    default:
      return null;
  }
}
