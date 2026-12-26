"use client";
// 配るもの › プラン › 記録（/ops/skills/plans/history・K-991・K-1518）。listPlanHistory と getOpsMcpPlanCaps（可否の記録）を同時に 1 回ずつ読み →
//   planLogItems で 1 つの並び（時刻の新しい順）にして部品 PlanLogPage に渡す。
//   プランの札で ?plan=<key>、種類の札で ?kind=price|mcp を道に載せ（戻るで戻れる）、値段の口には plan_key で絞って聞く。消せない・直せない（読むだけ）
import type { Route } from "next";
import { useRouter } from "next/navigation";
import { ErrorState, PageLoading } from "@/components/k";
import { PAGE_ERROR } from "@/components/k/error-of";
import { planLogItems } from "@/features/F12/ops-plan-mcp/plan-mcp-shape";
import { useMcpCaps } from "@/features/F12/ops-plan-mcp/use-plan-mcp";
import { PLANS_PATH, PlansFallback, openProposals, plansHrefs, useRelogin } from "./plans-screen";
import { useOpsPlans, usePlanHistory } from "./use-ops-plans";
import { PlanLogPage, type PlanLogKind } from "./views-plans";

const HISTORY_PATH = `${PLANS_PATH}/history`;
/** プランの鍵の形（契約の QUERY_RANGES と同じ字）。在るプランかは一覧の答えで見る（運営がプランを足せる・K-1935） */
const PLAN_KEY = /^[a-z][a-z0-9_]{0,39}$/;

/** 記録の頁の道（?plan=<key>&kind=<k> の順・無い物は書かない） */
function historyHref(plan: string | null, kind: PlanLogKind | null): Route {
  const q = new URLSearchParams();
  if (plan) q.set("plan", plan);
  if (kind) q.set("kind", kind);
  const s = q.toString();
  return (s ? `${HISTORY_PATH}?${s}` : HISTORY_PATH) as Route;
}

export function PlanHistoryScreen({ plan, kind = null }: { plan: string | null; kind?: PlanLogKind | null }) {
  const router = useRouter();
  const key = plan && PLAN_KEY.test(plan) ? plan : null;
  const log = usePlanHistory(key);
  const caps = useMcpCaps(); // 可否の記録（記録と同時に読む）
  const plans = useOpsPlans(); // 変える案の札の数と行き先だけ（記録と同時に読む）
  const needPrice = kind !== "mcp";
  const needMcp = kind !== "price";
  useRelogin((needPrice && log.data?.kind === "login") || (needMcp && caps.data?.kind === "login"));

  if ((needPrice && log.data?.kind === "login") || (needMcp && caps.data?.kind === "login")) return null;
  // 答えを待つ間：まっさらにせず、どの頁とも同じ読み込み中の形（K-1576）
  if ((needPrice && log.isPending) || (needMcp && caps.isPending)) return <PageLoading title="プランの記録" />;
  if (needPrice && log.data?.kind === "forbidden") return <PlansFallback title="プランの記録" kind="forbidden" />;
  const priceOk = log.data?.kind === "ok" ? log.data.data : null;
  const mcpOk = caps.data?.kind === "ok" ? caps.data.data : null;
  const ok = (!needPrice || priceOk !== null) && (!needMcp || mcpOk !== null);
  const open = plans.data?.kind === "ok" ? openProposals(plans.data.data) : { count: 0, first: null };
  const retry = () => {
    void log.refetch();
    void caps.refetch();
  };
  return (
    <PlanLogPage
      items={
        ok
          ? planLogItems({
              plan: priceOk ?? [],
              mcp: mcpOk?.history ?? [],
              groups: mcpOk?.groups ?? [],
              kind,
              planKey: key,
            })
          : []
      }
      plan={key}
      onPlan={(k) => router.push(historyHref(k, kind))}
      kind={kind}
      onKind={(k) => router.push(historyHref(key, k))}
      hrefs={plansHrefs(open.first)}
      proposals={open.count}
      {...(plans.data?.kind === "ok" ? { plans: plans.data.data.map((p) => [p.plan_key, p.name] as const) } : {})}
      {...(ok ? {} : { fallback: <ErrorState code={PAGE_ERROR.loadFailed} acts={[retry]} /> })}
    />
  );
}
