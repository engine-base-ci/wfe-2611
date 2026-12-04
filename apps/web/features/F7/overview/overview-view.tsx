"use client";
// 概要の画面（K-480・行為 A58・D-128.10）：グループの状態の内訳・最近の更新・節目の進み（K-1497）・空の枠（残りの量・分類ごと）。
//   口は getScopeOverview を 1 回だけ（一覧の口は呼ばない）。更新の種類の札は手元で絞る（口を呼び直さない）。書かない
//   グループを選んでいないとき（K-1414・R7）：外枠の問い合わせ（SHELL_KEY・口を足さない）のグループを札で並べる。
//     作れる役（外枠の答えの役が owner・admin）にだけ「グループを作る」（/members?add=group）。役が分からない・ops には出さない
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { ErrorState, Loading } from "@/components/k";
import { PAGE_ERROR, errorCodeOf } from "@/components/k/error-of";
import { ONCE, SHELL_KEY, readShell, scopeTone } from "@/features/F4/create-ticket/ticket-shell";
import { getToken } from "@/lib/api/client";
import { feedDaysOf, filtersOf, milestoneRowsOf, statusOf, type FeedFilter } from "./overview-data";
import { OverviewPanels } from "./panels";
import { OverviewPickGroup } from "./pick-group";
import { useScopeOverview } from "./use-scope-overview";

/** グループを作れる役（メンバーの頁が見られる役と同じ R1・R2） */
const CAN_CREATE: readonly string[] = ["owner", "admin"];
const CREATE_HREF = "/members?add=group";
const overviewHref = (id: string): string => `/tickets?view=overview&scope=${id}`;

/** グループを選んでいない形：外枠の答えのグループを札に・読めなければ失敗の箱・読んでいる間は読み込み中 */
function PickGroup() {
  const signedIn = typeof window !== "undefined" && Boolean(getToken());
  const { data, isPending, isError, error, refetch } = useQuery({
    queryKey: SHELL_KEY,
    queryFn: () => readShell("tickets"),
    enabled: signedIn,
    ...ONCE,
  });
  if (isError) {
    const r = (error as { result?: Parameters<typeof errorCodeOf>[0] }).result;
    const code = r ? errorCodeOf(r) : PAGE_ERROR.loadFailed;
    return (
      <div className="k-list-body">
        <ErrorState code={code} acts={[() => void refetch()]} />
      </div>
    );
  }
  if (isPending)
    return (
      <div className="k-list-body">
        <Loading shape="list" />
      </div>
    );
  const groups = data.groups.map((g) => ({
    id: g.id,
    code: g.ticket_prefix || g.name.slice(0, 1),
    name: g.name,
    count: g.open_count,
    tone: scopeTone(data.rows, g.id),
  }));
  const role = data.member.role_id;
  const canCreate = role !== null && CAN_CREATE.includes(role);
  return (
    <OverviewPickGroup groups={groups} hrefOf={overviewHref} {...(canCreate ? { createHref: CREATE_HREF } : {})} />
  );
}

export function OverviewView({ scopeId }: { scopeId: string | null }) {
  const { read, retry } = useScopeOverview(scopeId);
  const [filter, setFilter] = useState<FeedFilter>("all");

  if (read.state === "idle") return <PickGroup />;
  if (read.state === "loading")
    return (
      <div className="k-list-body">
        <Loading shape="list" />
      </div>
    );
  if (read.state === "error")
    return (
      <div className="k-list-body">
        <ErrorState code={read.code} acts={read.code === PAGE_ERROR.notFound ? ["/tickets"] : [retry]} />
      </div>
    );
  const now = Date.now();
  return (
    <OverviewPanels
      feed={{ filters: filtersOf(filter, setFilter), days: feedDaysOf(read.data.recent, now, filter) }}
      status={statusOf(read.data.stages, read.data.total)}
      milestones={milestoneRowsOf(read.data.milestones, scopeId ?? "")}
    />
  );
}
