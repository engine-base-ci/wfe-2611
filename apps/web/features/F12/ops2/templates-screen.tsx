"use client";
// 配るもの › ひな形（/ops/skills/templates・K-994）。listOpsTemplates を 1 回読み → 部品 TemplatesPage に行の値と中の行き先を渡す。
//   ［ひな形を足す］は出さない（D-192.19・K-1933）。［新しい版］は直す頁（K-1111）へのリンク。新しい版を出して戻ったら「v<N> を出しました」を 1 回出す（role=status）。
//   403 は「この権限では見えない」・読めないは「もう一度」・401 は運営のログインへ
import { useEffect, useState } from "react";
import { PlansFallback, plansHrefs, useRelogin } from "./plans-screen";
import { templateRow } from "./templates-shape";
import { useOpsTemplates } from "./use-ops-templates";
import { clearTemplateFlash, peekTemplateFlash, templateNewPath } from "./use-template-edit";
import { TemplatesPage } from "./views-skills";
import { PageLoading } from "@/components/k";

export const TEMPLATES_PATH = "/ops/skills/templates";
const TITLE = "ひな形";

export function TemplatesScreen() {
  const list = useOpsTemplates();
  const [status] = useState(() => peekTemplateFlash());
  useEffect(() => clearTemplateFlash(), []);
  useRelogin(list.data?.kind === "login");

  if (list.data?.kind === "login") return null;
  // 答えを待つ間：まっさらにせず、どの頁とも同じ読み込み中の形（K-1576）
  if (list.isPending) return <PageLoading />;
  const res = list.data;
  if (res?.kind === "forbidden") return <PlansFallback title={TITLE} kind="forbidden" />;
  if (res?.kind !== "ok") return <PlansFallback title={TITLE} kind="failed" retry={() => void list.refetch()} />;

  const { nav } = plansHrefs(null);
  // 部品の行の id は key（K-994）。直す頁と 1 つの口は答えの id で引く（K-1111）ので、key から答えの id に戻す
  const idOf = (key: string): string => res.data.find((t) => t.key === key)?.id ?? key;
  return (
    <TemplatesPage
      rows={res.data.map(templateRow)}
      newHref={(r) => templateNewPath(idOf(r.id))}
      status={status}
      {...(nav ? { nav } : {})}
    />
  );
}
