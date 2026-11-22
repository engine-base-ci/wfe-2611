"use client";
// 先方の人を招く下絵の描き手（2026-11-23 代表の言葉：先方の人は新しい流れとして作らず、今あるメンバーの招待と同じ流れで招き、
//   権限（役割）を 1 つ足すだけ。役割は既にある「依頼する側」（tenant_memberships.role の requester・D-128.46））。
//   招く・メンバーの画面は段 9 の部品の写し（./stage9/・選び肢を 1 つ足しただけ）、参加の画面は段 3 の本物（features/F2/invite）をそのまま使う
import type { ReactNode } from "react";
import { InviteAccept, type InvitePreview } from "@/features/F2/invite/views";
import type { Theme } from "@/lib/theme";
import { CuFrame } from "./render-cu-frame";
import { InviteDialog, MembersBody, WsHead, WsSub, type MemberGroup } from "./stage9/invite-views";
import "@/components/k/me-sub.css";

const GROUPS: MemberGroup[] = [
  {
    code: "EG",
    name: "営業",
    tone: "teal",
    rows: [
      {
        id: "m1",
        name: "高本 聖斗",
        email: "takamoto@engine-base.example",
        role: "管理者",
        state: "分身 動いている",
        stateTone: "ok",
        note: "自分",
      },
      { id: "m2", name: "山田 花子", email: "yamada@seiko.example", role: "依頼する側", state: "", stateTone: "none" },
      { id: "m3", name: "鈴木 健太", email: "suzuki@seiko.example", role: "依頼する側", state: "", stateTone: "none" },
    ],
  },
  {
    code: "JD",
    name: "受託開発",
    tone: "plum",
    rows: [
      {
        id: "m4",
        name: "佐藤 花子",
        email: "sato@engine-base.example",
        role: "マネージャー",
        state: "分身 動いている",
        stateTone: "ok",
      },
      { id: "m5", name: "大橋 誠", email: "ohashi@kyogi.example", role: "依頼する側", state: "", stateTone: "none" },
    ],
  },
];

const VALUES = {
  typing: "",
  emails: ["sano@seiko.example"],
  group: "営業",
  role: "依頼する側",
  message: "請求書のご確認と、ご依頼の受け付けをこちらでお願いします",
};

const PREVIEW: InvitePreview = {
  workspaceName: "株式会社ENGINE BASE",
  inviterName: "高本 聖斗",
  groupName: "営業",
  role: "requester",
  message: "請求書のご確認と、ご依頼の受け付けをこちらでお願いします",
  email: "sano@seiko.example",
  expiresOn: "11/30",
};

function Members({ theme, dialog }: { theme: Theme; dialog?: ReactNode }) {
  return (
    <CuFrame
      theme={theme}
      ps="PS2"
      screen="members"
      crumbs={[{ label: "ワークスペースの管理", disabled: true }, { label: "メンバー" }]}
      {...(dialog ? { dialog } : {})}
    >
      <WsHead name="株式会社ENGINE BASE" initial="E" />
      <div className="k-me-wrap">
        <WsSub members={GROUPS.reduce((n, g) => n + g.rows.length, 0)} />
        <MembersBody groups={GROUPS} />
      </div>
    </CuFrame>
  );
}

export function renderMb(id: string, theme: Theme): ReactNode | null {
  switch (id) {
    case "mb-list":
      return <Members theme={theme} />;
    case "mb-add":
      return <Members theme={theme} dialog={<InviteDialog open values={VALUES} />} />;
    case "mb-join":
      return <InviteAccept state="new" preview={PREVIEW} loginHref="/login?next=/invite/x" />;
    default:
      return null;
  }
}
