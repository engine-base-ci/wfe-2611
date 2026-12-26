"use client";
// 記録（K-825・画面 audit・道 /audit）。外枠（TicketShell）の中に、口の答えの scope で 2 つの形：
//   all（管理者）＝ワークスペースの管理の頭（WsHead）・第 2 ナビ（WsSub「記録」）・本文（LogPage・札 6 つ）
//   groups（マネージャー）＝本文だけ（札なし・頭と第 2 ナビなし・パンくずは「記録」だけ）。
//   self（ほかの人・閲覧のみも・K-1524・D-191.12）＝groups と同じ本文だけの形で、字は「自分の操作と、見られるチケットの記録」。
//   読み込み中も同じ組み立てで、並びの所だけ棒（K-1405）：役が分からない間は見出しだけ（会社の帯・第 2 ナビ・道具なし）、
//   最初の答えの前は役から形を決める（R1 があれば管理者の形）。答えの scope が違えば答えの形に替える
//   どの役も口を 1 回呼び、403 なら「この画面を見る権限がありません」（閲覧のみも self を読める・K-1524）。続きの 403 も同じ画面に替える
//   絞りは URL が状態（?kind・q・member・ticket）。札は push（戻るで 1 つ前の絞り）・1 人の絞りを外すのは replace。
//   ことばは打ちながら絞り（K-1399）、URL は history.replaceState で置き換える（頁を読み直さない）。新しい答えを待つ間は前の答えを薄く出す
//   書き出し・消す・直すは作らない（D-154.4・D-154.25）。消した行の「戻す」は、消したチケットを口 restoreTicket で戻す（K-1943）
import { WS_CRUMB } from "@/components/k/crumb-parents";
import type { Route } from "next";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useRef, useState, type ReactNode } from "react";
import { LoadingBody, NoAccess, type Crumb } from "@/components/k";
import { useMyRoles } from "@/lib/auth/role";
import { ShellFrame } from "@/features/F4/create-ticket/shell-host";
import { AdminFrame } from "./admin-frame";
import {
  cleanQ,
  countText,
  filtersFromUrl,
  isFiltered,
  searchOf,
  toLogEntry,
  type AuditFilters,
  type AuditScope,
} from "./audit-shape";
import { LogPage, type LogTab } from "./log";
import { SCREEN, isForbidden, useAudit } from "./use-audit";
import { useRestore } from "./use-restore";

/** 管理者の役（ワークスペース全体の記録を読む）。最初の答えの前の形を決める */
const ADMIN_ROLE = "R1";
const SECTION_LABEL = "記録";
const SCAN_CAPPED = "ここまでしか探していません。ことばか札を変えてみてください";
const MEMBER_NOTE = "1 人に絞っています";
const MEMBER_CLEAR = "1 人に絞っているのを外す";
const TICKET_NOTE = "1 つのチケットに絞っています";
const TICKET_CLEAR = "1 つのチケットに絞っているのを外す";
const CRUMBS_ALL: Crumb[] = [WS_CRUMB, { label: "記録" }];
const CRUMBS_ONE: Crumb[] = [{ label: "記録" }];

function Frame({ crumbs, children }: { crumbs: Crumb[]; children: ReactNode }) {
  return (
    <ShellFrame screen={SCREEN} crumbs={crumbs}>
      {children}
    </ShellFrame>
  );
}

function Denied() {
  return (
    <Frame crumbs={CRUMBS_ONE}>
      <section className="k-root k-page k-me-page k-inv-page" aria-label={SECTION_LABEL}>
        <NoAccess />
      </section>
    </Frame>
  );
}

/** 絞りを変えて URL に書く（push は戻るで 1 つ前の絞りに戻れる・swap は頁を読み直さずに置き換える＝Next の useSearchParams も替わる） */
function useNavigate(): (next: AuditFilters, how: "push" | "replace" | "swap") => void {
  const router = useRouter();
  const path = usePathname();
  return (next, how) => {
    const to = `${path}${searchOf(next)}`;
    if (how === "swap") window.history.replaceState(null, "", to);
    else router[how](to as Route, { scroll: false });
  };
}

const sameFilters = (a: AuditFilters, b: AuditFilters): boolean => searchOf(a) === searchOf(b);

export function AuditScreen() {
  const params = useSearchParams();
  const f = filtersFromUrl((k) => params.get(k));
  const { roles } = useMyRoles();
  const q = useAudit(f, roles !== undefined);
  const navigate = useNavigate();
  const fetchingMore = useRef(false);
  const restore = useRestore(() => void q.refetch());
  // 最後に placeholder でない答えを読んだときの絞り（待つ間の件数の字は、出している前の答えの絞りで決める）
  const [shownF, setShownF] = useState(f);
  if (q.data && !q.isPlaceholderData && !sameFilters(shownF, f)) setShownF(f);

  const loading = <LoadingBody shape="table" />;
  if (roles === undefined)
    return (
      <Frame crumbs={CRUMBS_ONE}>
        <LogPage entries={[]} manager={null} content={loading} />
      </Frame>
    );
  if (isForbidden(q.error)) return <Denied />;
  const pages = q.data?.pages ?? [];
  const first = pages[0];
  if (!first && !q.isError) {
    const byRole = !roles.includes(ADMIN_ROLE); // 答えの前は役から形を決める（答えの scope が違えば下で替わる）
    return <Assembled manager={byRole} page={<LogPage entries={[]} manager={byRole} content={loading} />} />;
  }

  const scope: AuditScope = first?.scope ?? "all";
  const self = scope === "self";
  const manager = scope === "groups";
  const narrow = manager || self;
  const entries = pages.flatMap((p) => p.entries).map(toLogEntry);
  const hasMore = q.hasNextPage === true;
  const failed = !first && q.isError;

  const loadMore = () => {
    if (fetchingMore.current) return; // 二度押しで 1 回
    fetchingMore.current = true;
    void q.fetchNextPage({ cancelRefetch: false }).finally(() => {
      fetchingMore.current = false;
    });
  };
  const pickTab = (t: LogTab | null) => navigate({ ...f, kind: t }, "push");
  const search = (text: string) => navigate({ ...f, q: cleanQ(text) }, "swap");
  const stale = q.isPlaceholderData && q.isFetching;
  const labelF = stale ? shownF : f;
  const note =
    f.member !== null || f.ticket !== null
      ? {
          text: f.member !== null ? MEMBER_NOTE : TICKET_NOTE,
          clearLabel: f.member !== null ? MEMBER_CLEAR : TICKET_CLEAR,
          onClear: () => navigate({ ...f, member: null, ticket: null }, "replace"),
        }
      : undefined;

  const page = (
    <LogPage
      entries={entries}
      query={f.q ?? ""}
      tab={f.kind}
      status={failed ? "failed" : entries.length === 0 ? "empty" : "ok"}
      manager={manager}
      self={self}
      onSearch={search}
      onRetry={() => void q.refetch()}
      onRestore={restore.onRestore}
      restoring={restore.restoring}
      restoreNote={restore.note}
      {...(narrow ? {} : { onTab: pickTab })}
      stale={stale}
      {...(isFiltered(labelF) ? { searchLabel: countText(entries.length, hasMore) } : {})}
      {...(note ? { filterNote: note } : {})}
      {...(first?.scan_capped ? { emptyHint: SCAN_CAPPED } : {})}
      {...(hasMore || q.isFetchNextPageError
        ? { more: { onClick: loadMore, busy: q.isFetchingNextPage, failed: q.isFetchNextPageError } }
        : {})}
    />
  );
  return <Assembled manager={narrow} page={page} />;
}

/** 頁の組み立て（読み込み中も読み終わった後も同じ）：マネージャーとほかの人（self）＝本文だけ／管理者＝会社の帯・第 2 ナビ「記録」・本文 */
function Assembled({ manager, page }: { manager: boolean; page: ReactNode }) {
  if (manager) return <Frame crumbs={CRUMBS_ONE}>{page}</Frame>;
  return (
    <Frame crumbs={CRUMBS_ALL}>
      <AdminFrame active="log">{page}</AdminFrame>
    </Frame>
  );
}
