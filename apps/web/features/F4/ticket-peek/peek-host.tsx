"use client";
// チケットの 3 段の窓の置き場（K-1411）。URL の ?open=<番号> を窓（K-1410 の TicketPeek）に出す。一覧の画面の外枠の中に 1 つ。
//   番号から id を引く（押して分かっていれば口を呼ばない・直に開いたら一覧の口を q=<番号>・view=all）。
//   中身は詳細の横の形（TicketDetailSide・題名は h2）。一覧に無い番号は「見つかりませんでした」、引く口の失敗は正本のエラーと「もう一度」。
//   「このチケットに移動する」（③）は見つかって id が正しい uuid のときだけ（D-129.42）
import { isUuid } from "@kaname/contracts";
import { ErrorState, Loading } from "@/components/k";
import { PAGE_ERROR } from "@/components/k/error-of";
import { TicketDetailSide } from "../create-ticket/ticket-detail";
import { useOpenLookup, type OpenLookup } from "../ticket-list/use-ticket-list";
import { TicketPeek } from "./ticket-peek";
import type { Peek } from "./use-peek";

function PeekBody({ lookup }: { lookup: OpenLookup }) {
  switch (lookup.state) {
    case "found":
      return <TicketDetailSide key={lookup.id} id={lookup.id} />;
    case "missing":
      return <ErrorState code={PAGE_ERROR.notFound} />;
    case "error":
      return <ErrorState code={lookup.code} acts={[lookup.retry]} />;
    default:
      return <Loading />;
  }
}

export function TicketPeekHost({ peek }: { peek: Peek }) {
  const known = peek.known && peek.known.number === peek.number ? peek.known : null;
  const lookup = useOpenLookup(peek.number, known);
  if (peek.number === null || peek.place === null || lookup === null) return null;
  const label = known?.title ? `${peek.number} ${known.title}` : peek.number;
  const pageHref =
    lookup.state === "found" && isUuid(lookup.id) ? `/tickets/${encodeURIComponent(lookup.id)}` : undefined;
  return (
    <TicketPeek
      place={peek.place}
      open
      onOpenChange={(o) => {
        if (!o) peek.close();
      }}
      label={label}
      onExpand={peek.expand}
      pageHref={pageHref}
    >
      <PeekBody lookup={lookup} />
    </TicketPeek>
  );
}
