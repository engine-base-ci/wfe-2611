"use client";
// まだ無い画面 36 個の下絵の外枠（K-2000）：社内の外枠（Shell）・運営の外枠（OpsShell）・外枠なし。
//   見本の値：顧客 ENGINE BASE・人は 高本 聖斗（R2）。葉（K-2001〜K-2012）は書き換えない（足したい物は K-2000 に足す）
//   左のメニュー：本番の並び（lib/nav.ts ← flow.json）には 36 個の入口がまだ無いので、下見の中だけ設計の並び（nav.ts）で出す。
//   Shell に役を渡さず（本番の項目を出さない）、差し込み口 belowGroups に下見の並び（side-nav.tsx）を入れる。本番の部品は直していない。
//   そのため 767 以下の下のタブは「メニュー」だけになる（入口は全部「メニュー」の引き出しの中）
import type { ReactNode } from "react";
import { Shell, Toaster, type Crumb, type Group } from "@/components/k";
import { OpsShell, type OpsScreen } from "@/features/F12/ops/ops-shell";
import type { V2Screen } from "@/features/V2/types";
import type { Theme } from "@/lib/theme";
import { V2OpsNav, V2SideNav } from "./side-nav";

const GROUPS: readonly Group[] = [
  { code: "EG", name: "営業", href: "/tickets?scope=eg", pending: true, tone: "teal" },
  { code: "JD", name: "受託開発", href: "/tickets?scope=jd", pending: true, tone: "plum" },
  { code: "KR", name: "経理", href: "/tickets?scope=kr", pending: true, tone: "amber" },
];
const MEMBER = { name: "高本", initial: "高", id: "taka" };

/** 運営の左のバーの「いまの場所」：配るもの（ops-catalog）は今の「配るもの」の項目。ほかの 5 つは左のバーに項目が無いので前のまま */
const opsScreenOf = (id: string): OpsScreen => (id === "ops-catalog" ? "ops-skills" : "ops-home");

export function Frame({ screen, theme, children }: { screen: V2Screen; theme: Theme; children: ReactNode }) {
  const crumbs: Crumb[] = [...screen.crumbs];
  if (screen.frame === "outside") return <Toaster>{children}</Toaster>;
  if (screen.frame === "ops")
    return (
      <Toaster>
        <OpsShell
          screen={opsScreenOf(screen.id)}
          crumbs={crumbs}
          operator={{ name: "高本 聖斗", initial: "高" }}
          banner={<V2OpsNav screen={screen.id} />}
        >
          {children}
        </OpsShell>
      </Toaster>
    );
  return (
    <Toaster>
      <Shell
        screen={screen.id}
        crumbs={crumbs}
        workspace={{ name: "ENGINE BASE", initial: "E" }}
        member={MEMBER}
        belowGroups={<V2SideNav screen={screen.id} memberName={MEMBER.name} groups={GROUPS} />}
        bridgeConnected
        theme={theme}
      >
        {children}
      </Shell>
    </Toaster>
  );
}
