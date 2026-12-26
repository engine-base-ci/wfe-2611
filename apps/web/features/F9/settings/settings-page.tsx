"use client";
// チケットの設定（K-707・画面 masters・道 /workspace/ticket-settings）。外枠（TicketShell）の中に、ワークスペースの管理の頭（WsHead）・
//   第 2 ナビ（「チケットの設定」が今の場所・AdminFrame）・本文（TicketSettings：種別／状態／項目のタブ）。モック /dev/mock/f9/set-* の WsFrame と同じ組み立て。
//   管理者（R1・R2）だけ：役を読み終えるまでは読み込み中、見られない人は「この画面を見る権限がありません」（E-PAGE-002）で、設定の口は呼ばない。
//   タブの中身は tab-panels.tsx の登録（K-708・K-709 が足す）。タブと種別は ?tab=・?id= で持ち、離れる前に保存していない変更を確かめる
import { WS_CRUMB } from "@/components/k/crumb-parents";
import type { Route } from "next";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useState } from "react";
import { NoAccess, PageLoading } from "@/components/k";
import { useMyRoles } from "@/lib/auth/role";
import { ShellFrame } from "@/features/F4/create-ticket/shell-host";
import { useMembers } from "@/features/F10/invite/use-members";
import { AdminFrame } from "@/features/F10/ws/admin-frame";
import { inertTabsOf, tabOf, type SettingsTabKey } from "./settings-tabs";
import { TAB_PANELS } from "./tab-panels";
import { UnsavedProvider, useUnsaved } from "./unsaved-guard";
import { TicketSettings } from "./views";

const PATH = "/workspace/ticket-settings";
const ADMIN_ROLES = ["R1", "R2"];
const CRUMBS = [WS_CRUMB, { label: "チケットの設定" }];

const hrefOf = (tab: SettingsTabKey, id?: string): string =>
  `${PATH}?tab=${tab}${id ? `&id=${encodeURIComponent(id)}` : ""}`;

export function TicketSettingsPage({ tab, id }: { tab: SettingsTabKey; id?: string | undefined }) {
  const { roles } = useMyRoles();
  const admin = roles?.some((r) => ADMIN_ROLES.includes(r)) ?? false;
  const [forbidden, setForbidden] = useState(false);
  const onForbidden = useCallback(() => setForbidden(true), []);
  let body;
  if (roles === undefined)
    // 役が分かるまでも会社の帯は出す（ほかのタブと同じ・K-1690）。「あなたは管理者」と第 2 ナビは役が分かってから
    body = (
      <AdminFrame active="rules" known={false}>
        <PageLoading title="チケットの設定" shape="lines" />
      </AdminFrame>
    );
  else if (!admin || forbidden) body = <NoAccess />;
  else
    body = (
      <UnsavedProvider>
        <AdminBody tab={tab} id={id} onForbidden={onForbidden} />
      </UnsavedProvider>
    );
  return (
    <ShellFrame screen="masters" crumbs={CRUMBS}>
      {body}
    </ShellFrame>
  );
}

function AdminBody({
  tab: tabProp,
  id: idProp,
  onForbidden,
}: {
  tab: SettingsTabKey;
  id: string | undefined;
  onForbidden: () => void;
}) {
  const router = useRouter();
  const sp = useSearchParams();
  const { confirmLeave } = useUnsaved();
  const members = useMembers();

  const asked = tabOf(sp?.get("tab") ?? tabProp);
  const inert = inertTabsOf(TAB_PANELS);
  const tab: SettingsTabKey = inert.includes(asked) ? "kinds" : asked;
  const id = sp?.get("id") ?? idProp;
  const Panel = TAB_PANELS[tab];

  const go = (href: string) => confirmLeave(() => router.push(href as Route, { scroll: false }));
  const onTab = (t: SettingsTabKey) => {
    if (t === tab || inert.includes(t)) return;
    go(hrefOf(t));
  };

  return (
    <AdminFrame active="rules" members={members.data?.count}>
      <TicketSettings tab={tab} onTab={onTab} inertTabs={inert}>
        {Panel ? (
          <Panel
            id={id ?? undefined}
            hrefOf={(to) => hrefOf(tab, to)}
            select={(to) => go(hrefOf(tab, to))}
            onForbidden={onForbidden}
          />
        ) : null}
      </TicketSettings>
    </AdminFrame>
  );
}
