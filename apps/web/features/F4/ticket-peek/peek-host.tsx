"use client";
// 窓の置き場（K-1411・D-128.185・D-128.186）。URL の ?open=<番号>（&peek=center）を usePeek が読み、番号を一覧の口で引いて id を得て
//   K-1410 の TicketPeek を出す。中身は詳細の横の形（TicketDetailSide）・見つからない・番号を引く口の失敗・読み込み中。
//   頭の「…」（K-1415・answer=202d095f085f）：found で uuid の id のときだけ、窓の頭に置き場（.k-peek-more）を渡し、
//   中の詳細がそこへ詳細の頁と同じ「…」（F7.MoreMenuSlot）を差し込む。それ以外の間は部品の押せない「…」。② center は「…」を出さない。
//   窓の動き（閉じる・今の見え方の読み直し）は文脈 PeekActions で中身へ渡す（窓から消した後は窓を閉じて今の見え方を読み直す・D-128.187）
import { useMemo, useState } from "react";
import { isUuid } from "@kaname/contracts";
import { ErrorState, Loading } from "@/components/k";
import { PAGE_ERROR } from "@/components/k/error-of";
import { TicketDetailSide } from "../create-ticket/ticket-detail";
import { useOpenLookup } from "../ticket-list/use-ticket-list";
import { PeekActionsContext, type PeekActions } from "./peek-actions";
import { TicketPeek } from "./ticket-peek";
import type { usePeek } from "./use-peek";

type Peek = ReturnType<typeof usePeek>;

export interface TicketPeekHostProps {
  peek: Peek;
  /** 今の見え方の読み直し（一覧・カレンダー・ガント。窓から消した後・元に戻した後に呼ぶ） */
  reload?: () => void;
}

export function TicketPeekHost({ peek, reload }: TicketPeekHostProps) {
  const [moreAt, setMoreAt] = useState<HTMLElement | null>(null);
  const lookup = useOpenLookup(peek.number, peek.known);
  const { close } = peek;
  const actions = useMemo<PeekActions>(() => ({ close, ...(reload ? { reload } : {}) }), [close, reload]);
  if (peek.number === null || peek.place === null || lookup === null) return null;
  const id = lookup.state === "found" ? lookup.id : null;
  const live = id !== null && isUuid(id);
  const title = peek.known?.number === peek.number ? peek.known.title : undefined;
  return (
    <PeekActionsContext.Provider value={actions}>
      <TicketPeek
        place={peek.place}
        open
        onOpenChange={(o) => {
          if (!o) peek.close();
        }}
        label={title ? `${peek.number} ${title}` : peek.number}
        onExpand={peek.expand}
        {...(live ? { pageHref: `/tickets/${id}`, more: <span className="k-peek-more" ref={setMoreAt} /> } : {})}
      >
        {lookup.state === "found" ? (
          <TicketDetailSide key={lookup.id} id={lookup.id} moreAt={live ? moreAt : null} />
        ) : lookup.state === "missing" ? (
          <ErrorState code={PAGE_ERROR.notFound} />
        ) : lookup.state === "error" ? (
          <ErrorState code={lookup.code} acts={[lookup.retry]} />
        ) : (
          <Loading />
        )}
      </TicketPeek>
    </PeekActionsContext.Provider>
  );
}
