import { PlanHistoryScreen } from "@/features/F12/ops2/plan-history-screen";

// 配るもの › プラン › 記録（K-991・?plan=<key> で絞る・K-1518：?kind=price|mcp で種類を絞る）
export default async function OpsPlanHistoryPage({
  searchParams,
}: {
  searchParams: Promise<{ plan?: string | string[]; kind?: string | string[] }>;
}) {
  const { plan, kind } = await searchParams;
  return (
    <PlanHistoryScreen
      plan={typeof plan === "string" ? plan : null}
      kind={kind === "price" || kind === "mcp" ? kind : null}
    />
  );
}
