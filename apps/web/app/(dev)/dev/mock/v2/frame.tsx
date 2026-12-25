"use client";
// まだ無い画面 36 個の下絵の外枠（K-2000）：社内の外枠（Shell）・運営の外枠（OpsShell）・外枠なし。
//   見本の値：顧客 ENGINE BASE・人は 高本 聖斗（R2）。葉（K-2001〜K-2012）は書き換えない（足したい物は K-2000 に足す）
import type { ReactNode } from "react";
import { Shell, Toaster, type Crumb, type Group } from "@/components/k";
import { OpsShell } from "@/features/F12/ops/ops-shell";
import type { V2Screen } from "@/features/V2/types";
import { BUILT_ROUTES } from "@/lib/built-routes";
import type { Theme } from "@/lib/theme";
import { MOCKS } from "./mocks";

const GROUPS: Group[] = [
  { code: "EG", name: "営業", href: "/tickets?scope=eg", pending: true, tone: "teal" },
  { code: "JD", name: "受託開発", href: "/tickets?scope=jd", pending: true, tone: "plum" },
  { code: "KR", name: "経理", href: "/tickets?scope=kr", pending: true, tone: "amber" },
];
// 下絵の中では、36 個の画面を左のメニューで押せる形に出す（本番は作った画面の一覧から出る）
const BUILT: readonly string[] = [...BUILT_ROUTES, ...MOCKS.map((m) => m.route)];

export function Frame({ screen, theme, children }: { screen: V2Screen; theme: Theme; children: ReactNode }) {
  const crumbs: Crumb[] = [...screen.crumbs];
  if (screen.frame === "outside") return <Toaster>{children}</Toaster>;
  if (screen.frame === "ops")
    return (
      <Toaster>
        <OpsShell screen="ops-home" crumbs={crumbs} operator={{ name: "高本 聖斗", initial: "高" }}>
          {children}
        </OpsShell>
      </Toaster>
    );
  return (
    <Toaster>
      <Shell
        role="R2"
        screen={screen.id}
        crumbs={crumbs}
        workspace={{ name: "ENGINE BASE", initial: "E" }}
        member={{ name: "高本", initial: "高", id: "taka" }}
        groups={GROUPS}
        bridgeConnected
        theme={theme}
        built={BUILT}
      >
        {children}
      </Shell>
    </Toaster>
  );
}
