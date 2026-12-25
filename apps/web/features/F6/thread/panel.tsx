"use client";
// 右のパネルのタブと題名の下の差し込み口の先（K-392）・窓のやり取りの区画（K-1454）。
//   口を呼ぶのは use-timeline.ts（器）だけ。ここは器の値を部品 views.tsx に渡して描く入れ物。
//   頁（layout が page）はパネルのタブ「やり取り」（開いたときの今いるタブ）「〈名〉のAI」。窓（layout が side）はパネルが無く、
//   本文の下の区画 TalkSection にやり取りを出す（先読みは詳細と同時・F6.usePrefetchTalk）。
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Loading } from "@/components/k";
import type { SlotTicket } from "@/features/F4/create-ticket/detail-slots";
import { makeChangeCtx } from "@/features/F4/thread-lines/change-ctx";
import { RunLogDialog } from "@/features/F5/delegate/run-log";
import { TicketAiTabSlot } from "@/features/F5/more/slots";
import { GuestThreadMarks } from "@/features/F11/share/thread-marks";
import { usePanelTab } from "../scope";
import { TalkComposer } from "./composer";
import { FromMessageAction } from "./from-message";
import { MessageMenu } from "./message-menu";
import { readOrder, writeOrder } from "./order";
import { quoteOf, toItems, type QuoteRef } from "./to-items";
import { useMeId } from "./use-post";
import { useRunList, useTimeline } from "./use-timeline";
import { Post, TalkJump, TalkTabs, ThreadEmpty, ThreadFailed, ThreadFilters, ThreadList, type Order } from "./views";

/** 右のパネルのタブと中身（やり取り・AI の 2 つ。属性は題名の下へ移した・K-1454。children＝頁でない形の中身） */
export function PanelTabsSlot({ ticket, children }: { ticket: SlotTicket; children: ReactNode }): ReactNode {
  if (ticket.layout !== "page") return <>{children}</>;
  return <PagePanel ticket={ticket} />;
}

function PagePanel({ ticket }: { ticket: SlotTicket }): ReactNode {
  const scope = usePanelTab();
  const tab = scope?.tab ?? "talk";
  const tl = useTimeline(ticket.id, true);
  const count = tl.meta?.new_count;
  // 引用はタブの外に持つ（「〈名〉のAI」へ替えて戻っても付けた引用が残る・前と同じ）
  const [quote, setQuote] = useState<QuoteRef | null>(null);
  return (
    <>
      <TalkTabs
        active={tab}
        me={ticket.me}
        withAttr={false}
        {...(count ? { count } : {})}
        onTab={(t) => scope?.setTab(t)}
      />
      {tab === "ai" ? (
        <TicketAiTabSlot ticketId={ticket.id} me={ticket.me} />
      ) : (
        <TalkThread ticket={ticket} tl={tl} quote={quote} onQuote={setQuote} active />
      )}
    </>
  );
}

/** 窓（右・中央・layout="side"）の本文の下のやり取りの区画（K-1454）。中身は頁のパネルのやり取りと同じ部品（TalkThread）。
 *  口は詳細と同時に先読みした答え（usePrefetchTalk）を同じ鍵で使う（二重に読まない） */
export function TalkSection({ ticket }: { ticket: SlotTicket }): ReactNode {
  const tl = useTimeline(ticket.id, true);
  const [quote, setQuote] = useState<QuoteRef | null>(null);
  return (
    <section className="k-nactivity" aria-label="やり取り">
      <h2 className="k-nactivity-title">やり取り・更新の記録</h2>
      <TalkThread ticket={ticket} tl={tl} quote={quote} onQuote={setQuote} active />
    </section>
  );
}

/** やり取りの中身（絞り込み・並び・一覧・書く欄・実行の記録の小窓）。頁のパネルと窓の区画の両方から呼ぶ。
 *  active の間に読めたら最後に開いた時刻を書く（1 回開いた画面で 1 回）。引用（quote）は呼ぶ側が持つ（タブを替えても残す） */
function TalkThread({
  ticket,
  tl,
  quote,
  onQuote: setQuote,
  active,
}: {
  ticket: SlotTicket;
  tl: ReturnType<typeof useTimeline>;
  quote: QuoteRef | null;
  onQuote: (q: QuoteRef | null) => void;
  active: boolean;
}): ReactNode {
  const runs = useRunList(ticket.id);
  const meId = useMeId();
  const [order, setOrder] = useState<Order>(readOrder);
  const [runLogOpen, setRunLogOpen] = useState(false);
  const openRun = useCallback(() => setRunLogOpen(true), []);
  // 追加項目の名前は詳細の答え（K-560）の fields から引く（文のために口を足さない・K-574）
  const fields = ticket.detail["fields"];
  const changeCtx = useMemo(() => makeChangeCtx(fields), [fields]);
  const items = useMemo(() => toItems(tl.items ?? [], openRun, changeCtx, meId), [tl.items, openRun, changeCtx, meId]);
  const rowById = useMemo(() => new Map((tl.items ?? []).map((r) => [r.id, r])), [tl.items]);
  const ready = tl.items !== null;
  const seen = tl.seen;
  useEffect(() => {
    if (active && ready) seen();
  }, [active, ready, seen]);
  // 窓は時系列の箱に高さの上限がある（K-1720）。古い順では最初の 1 回だけ、いちばん下（新しい書き込み）を見せて開く
  const boxRef = useRef<HTMLDivElement>(null);
  const opened = useRef(false);
  const windowed = ticket.layout !== "page";
  useLayoutEffect(() => {
    if (!windowed || !ready || opened.current) return;
    opened.current = true;
    const flow = boxRef.current?.querySelector(".k-talk-thread");
    if (flow && order === "asc") flow.scrollTop = flow.scrollHeight;
  }, [windowed, ready, order]);
  const pickOrder = (o: Order) => {
    setOrder(o);
    writeOrder(o);
  };
  return (
    <div className="k-talk" id="ticket-talk" ref={boxRef}>
      <ThreadFilters
        active={tl.filter}
        {...(tl.meta?.mine_count ? { mineCount: tl.meta.mine_count } : {})}
        onFilter={tl.setFilter}
        order={order}
        onOrder={pickOrder}
      />
      {tl.failed ? (
        <ThreadFailed onRetry={tl.retry} />
      ) : tl.items === null ? (
        // 絞る帯のすぐ下（K-1630）。流れの箱（.k-talk-thread）の中に置き、読む間も書く欄を下に留める
        // （空・失敗のときと同じ箱。箱が無いと書く欄が棒のすぐ下へ上がる）。流れの箱は左右の余白を自分で持つので
        // 置く所は flow（左右の余白を重ねない。棒の箱の左右の端＝読み終えたやり取りの左右の端）
        <div className="k-talk-thread">
          <Loading place="flow" />
        </div>
      ) : tl.items.length === 0 ? (
        <ThreadEmpty />
      ) : (
        <ThreadList
          items={items}
          order={order}
          {...(tl.meta?.older_count ? { olderCount: tl.meta.older_count } : {})}
          onOlder={tl.older}
          olderBusy={tl.olderBusy}
          {...(tl.olderError ? { olderError: tl.olderError } : {})}
          renderPost={(post) => {
            const row = rowById.get(post.id);
            // ゲストに見えるやり取り・依頼のやり取りの頭の印（F11・K-905）。印の無いチケットでは中身をそのまま返す
            return (
              <GuestThreadMarks ticket={ticket} rows={tl.items ?? []} postId={post.id} order={order}>
                {row ? (
                  <MessageMenu
                    ticket={ticket}
                    item={row}
                    post={post}
                    people={tl.people}
                    onQuote={() => setQuote(quoteOf(row))}
                    decideSlot={<FromMessageAction ticket={ticket} item={row} post={post} />}
                  />
                ) : (
                  <Post post={post} />
                )}
              </GuestThreadMarks>
            );
          }}
        />
      )}
      <TalkComposer
        ticket={ticket}
        people={tl.people}
        quote={quote}
        onClearQuote={() => setQuote(null)}
        onPosted={tl.append}
      />
      <RunLogDialog runs={runs} open={runLogOpen} onOpenChange={setRunLogOpen} />
    </div>
  );
}

/** 題名の行のすぐ下（スマホの「やり取り N ↓」の飛び先） */
export function TitleSlot({ ticket }: { ticket: SlotTicket }): ReactNode {
  const scope = usePanelTab();
  const page = ticket.layout === "page";
  const tl = useTimeline(ticket.id, page);
  const posts = tl.meta?.post_count ?? 0;
  if (!page || posts < 1) return null;
  return (
    <TalkJump
      count={posts}
      onJump={() => {
        scope?.setTab("talk");
        // タブが替わって一覧が描かれてから、パネルのやり取りまで動く
        requestAnimationFrame(() => document.getElementById("ticket-talk")?.scrollIntoView({ block: "start" }));
      }}
    />
  );
}
