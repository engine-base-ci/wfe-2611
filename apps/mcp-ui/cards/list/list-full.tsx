// K-1519 カード「一覧」の全画面の形（web・デスクトップ・正の絵 list-full）：頭・見える絞り 3 つ・表（返った行を全部）・下の「Kaname で開く」と注。
//   題名を押すと会話へ送る（送る間は 7 つとも押せない・送れた後も送れなかった後も押せる形に戻る・決め P44）。
//   Claude が inline に戻したら会話の中の形に戻る（list-card.tsx が mode で選ぶ）
import type { ReactElement } from "react";
import { Button } from "@/components/k/button";
import { ColorTag } from "@/components/k/color-tag";
import { Table } from "@/components/k/table";
import type { CardState as Conn } from "../../lib/host";
import type { Outcome } from "../../lib/outcome";
import { Acts, Card, CardHead } from "../../lib/parts";
import { EmptyState, ErrorState, LIST_TOOL, NO_WEB, openAct, type Sender } from "./list-card";
import { captionOf, filterArgs, fullHeadOf, type ListFilter, type ListShape, type RowView } from "./model";

const FULL_NOTE = "題名を押すと、そのチケットを会話で確かめます。並べ替えや細かい絞りは Kaname で。";
const MORE_NOTE = "ほかにもあります。全部は Kaname で。";

export interface ListFullProps {
  card: Conn;
  input: Record<string, unknown>;
  outcome: Outcome;
  shape: ListShape;
  web: string | null;
  sender: Sender;
  /** 絞りの答えを待っている */
  busy: boolean;
}

export function ListFull({ card, input, outcome, shape, web, sender, busy }: ListFullProps): ReactElement {
  const rows = shape.kind === "rows" ? shape.all : [];
  const head = fullHeadOf(input, rows.length);
  const view = input["view"] === "all" ? "all" : "mine";
  const late = input["overdue"] === "true" || input["overdue"] === true;
  const lateCount = shape.kind === "rows" && shape.overdue > 0 ? ` ${shape.overdue}` : "";
  const filter = (f: ListFilter) => void card.refetch(LIST_TOOL, filterArgs(input, f));
  const retry = () => void card.refetch(LIST_TOOL, input);
  const state = busy
    ? "loading"
    : outcome === "ok"
      ? shape.kind === "broken"
        ? "broken"
        : shape.kind === "rows"
          ? "ready"
          : shape.kind
      : outcome === "notfound"
        ? "error"
        : outcome;
  const note = `${shape.kind === "rows" && shape.moreThanReturned ? MORE_NOTE : ""}${FULL_NOTE}`;

  return (
    <Card state={state} mode="fullscreen" busy={busy}>
      <CardHead title={head.title} sub={head.sub} />
      <div className="ccc-filters" role="group" aria-label="絞り">
        <Button variant="outlined" aria-pressed={view === "mine"} disabled={busy} onClick={() => filter("mine")}>
          自分が担当
        </Button>
        <Button variant="outlined" aria-pressed={view === "all"} disabled={busy} onClick={() => filter("all")}>
          グループ全部
        </Button>
        <Button variant="outlined" aria-pressed={late} disabled={busy} onClick={() => filter("overdue")}>
          {`期限切れ${lateCount}`}
        </Button>
      </div>
      <div className="ccc-full-body" aria-busy={busy ? "true" : undefined}>
        {outcome !== "ok" || shape.kind === "broken" ? (
          <>
            <ErrorState />
            <Button variant="outlined" disabled={busy} onClick={retry}>
              もう一度読む
            </Button>
          </>
        ) : shape.kind === "empty" || shape.kind === "nohit" ? (
          <EmptyState kind={shape.kind} />
        ) : (
          <Table
            caption={captionOf(input)}
            rowKey={(r: RowView) => r.id}
            rows={rows}
            columns={[
              { key: "no", header: "番号", cell: (r) => r.number },
              {
                key: "title",
                header: "題名",
                cell: (r) => (
                  <button
                    type="button"
                    className="ccc-link-btn"
                    aria-label={`${r.number} ${r.title} を会話で確かめる`}
                    disabled={sender.sending}
                    onClick={() => sender.send(r.number)}
                  >
                    {r.title}
                  </button>
                ),
              },
              { key: "stage", header: "状態", cell: (r) => <ColorTag color={r.color}>{r.stage}</ColorTag> },
              { key: "who", header: "担当", cell: (r) => r.who },
              {
                key: "due",
                header: "期限",
                cell: (r) => (
                  <span className="ccc-row-due" data-late={r.late ? "" : undefined}>
                    {r.dueFull}
                  </span>
                ),
              },
            ]}
          />
        )}
      </div>
      <Acts
        acts={[openAct(card.host, web, input)]}
        note={note}
        why={web === null ? NO_WEB : undefined}
        sent={sender.sent ?? undefined}
        error={sender.error ?? undefined}
      />
    </Card>
  );
}
