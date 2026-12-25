"use client";
// 窓の置き場（K-1411・D-128.185・D-128.186）。URL の ?open=<番号>（&peek=center）を usePeek が読み、番号を一覧の口で引いて id を得て
//   K-1410 の TicketPeek を出す。一覧の画面の外枠の中に 1 つ。
//   番号から id を引く（押して分かっていれば口を呼ばない・直に開いたら一覧の口を q=<番号>・view=all）。
//   中身は詳細の横の形（TicketDetailSide・題名は h2）。一覧に無い番号は「見つかりませんでした」、引く口の失敗は正本のエラーと「もう一度」・読み込み中。
//   「このチケットに移動する」（③）は見つかって id が正しい uuid のときだけ（D-129.42）
//   頭の「…」（K-1415・answer=202d095f085f）：found で uuid の id のときだけ、窓の頭に置き場（.k-peek-more）を渡し、
//   中の詳細がそこへ詳細の頁と同じ「…」（F7.MoreMenuSlot）を差し込む。それ以外の間は部品の押せない「…」。② center は「…」を出さない。
//   窓の動き（閉じる・今の見え方の読み直し）は文脈 PeekActions で中身へ渡す（窓から消した後は窓を閉じて今の見え方を読み直す・D-128.187）
import { useMemo, useState } from "react";
import { isUuid } from "@kaname/contracts";
import { ErrorState, Loading } from "@/components/k";
import { PAGE_ERROR } from "@/components/k/error-of";
import { TicketDetailSide } from "../create-ticket/ticket-detail";
import { useOpenLookup, type OpenLookup } from "../ticket-list/use-ticket-list";
import { PeekActionsContext, type PeekActions, type PeekReload } from "./peek-actions";
import { TicketPeek } from "./ticket-peek";
import type { Peek } from "./use-peek";

function PeekBody({ lookup, moreAt }: { lookup: OpenLookup; moreAt: HTMLElement | null }) {
  switch (lookup.state) {
    case "found":
      return <TicketDetailSide key={lookup.id} id={lookup.id} moreAt={moreAt} />;
    case "missing":
      return <ErrorState code={PAGE_ERROR.notFound} />;
    case "error":
      return <ErrorState code={lookup.code} acts={[lookup.retry]} />;
    default:
      // 窓の中（.k-peek-body）は左右の余白を持たない面。読み終えた詳細の列と同じ左右に置く（K-1630）
      return <Loading place="detail" />;
  }
}

export interface TicketPeekHostProps {
  peek: Peek;
  /** 今の見え方の読み直し（一覧・カレンダー・ガント。窓から消した後・元に戻した後に呼ぶ） */
  reload?: PeekReload;
}

export function TicketPeekHost({ peek, reload }: TicketPeekHostProps) {
  const [moreAt, setMoreAt] = useState<HTMLElement | null>(null);
  const known = peek.known && peek.known.number === peek.number ? peek.known : null;
  const lookup = useOpenLookup(peek.number, known);
  const { close } = peek;
  const actions = useMemo<PeekActions>(() => ({ close, ...(reload ? { reload } : {}) }), [close, reload]);
  if (peek.number === null || peek.place === null || lookup === null) return null;
  const id = lookup.state === "found" ? lookup.id : null;
  const liveId = id !== null && isUuid(id) ? id : null;
  const live = liveId !== null;
  const label = known?.title ? `${peek.number} ${known.title}` : peek.number;
  return (
    <PeekActionsContext.Provider value={actions}>
      <TicketPeek
        place={peek.place}
        open
        onOpenChange={(o) => {
          if (!o) peek.close();
        }}
        label={label}
        onExpand={peek.expand}
        {...(liveId !== null
          ? { pageHref: `/tickets/${encodeURIComponent(liveId)}`, more: <span ref={setMoreAt} /> }
          : {})}
      >
        <PeekBody lookup={lookup} moreAt={live ? moreAt : null} />
      </TicketPeek>
    </PeekActionsContext.Provider>
  );
}
