"use client";
// 配るもの › 操作（/ops/skills/operations・K-994）。listOperations を 1 回読み → 部品 OperationsPage に 1 枚ずつの値と中の行き先を渡す。
//   読むだけ：［操作を上げる］は出さない（D-192.20・K-1933）。［版を見る］はその 1 枚の版の小窓を開く（版は 1 つだけ・K-1931）。403 は「この権限では見えない」・読めないは「もう一度」・401 は運営のログインへ
import { useState } from "react";
import { PlansFallback, plansHrefs, useRelogin } from "./plans-screen";
import { operationCard, type OpsOperation } from "./templates-shape";
import { useOpsOperations } from "./use-ops-templates";
import { OperationVersionDialog, OperationsPage, type OperationView } from "./views-skills";
import { PageLoading } from "@/components/k";

export const OPERATIONS_PATH = "/ops/skills/operations";
const TITLE = "操作";

const viewOf = (o: OpsOperation): OperationView => ({
  ...operationCard(o),
  key: o.id,
  tone: o.check_state === "failed" ? "danger" : "success",
});

export function OperationsScreen() {
  const list = useOpsOperations();
  // ［版を見る］で開いた 1 枚（K-1931）。値は一覧の答えのまま（口は呼ばない）
  const [seen, setSeen] = useState<OperationView | null>(null);
  useRelogin(list.data?.kind === "login");

  if (list.data?.kind === "login") return null;
  // 答えを待つ間：まっさらにせず、どの頁とも同じ読み込み中の形（K-1576）
  if (list.isPending) return <PageLoading />;
  const res = list.data;
  if (res?.kind === "forbidden") return <PlansFallback title={TITLE} kind="forbidden" />;
  if (res?.kind !== "ok") return <PlansFallback title={TITLE} kind="failed" retry={() => void list.refetch()} />;

  const { nav } = plansHrefs(null);
  return (
    <>
      <OperationsPage operations={res.data.map(viewOf)} onVersion={setSeen} {...(nav ? { nav } : {})} />
      {seen ? <OperationVersionDialog operation={seen} onClose={() => setSeen(null)} /> : null}
    </>
  );
}
