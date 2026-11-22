"use client";
// 取引先の一覧の本文（キャンバス CuList・スマホ MbClients）。値は props で受け取って描くだけ（口は呼ばない）。
//   1024 以上は表、767 以下はスマホの絵の形（取引先ごとの 1 枚）。「＋ 取引先」は書ける人だけ
import { ChevronRight, Plus } from "lucide-react";
import {
  Button,
  Empty,
  ErrorState,
  Loading,
  NoAccess,
  PageBody,
  PageHeader,
  PAGE_ERROR,
  type Column,
} from "@/components/k";
import { Table } from "@/components/k";
import { FILTERS, rowsFor, type ClientRow, type FilterKey } from "./data";
import { Avatar, GroupTag, LockMark } from "./parts";

export type ListView = "list" | "empty" | "filter-empty" | "loading" | "failed" | "noaccess";

const COLUMNS: Column<ClientRow>[] = [
  {
    key: "name",
    header: "取引先",
    cell: (c) => (
      <span className="k-f11c-name">
        <Avatar initial={c.initial} />
        <span>
          <a className="k-f11c-name-link" href={`/clients/${c.id}`}>
            {c.name}
          </a>
          <span className="k-f11c-name-sub">{c.sub}</span>
          {c.locked ? <LockMark /> : null}
        </span>
      </span>
    ),
  },
  {
    key: "groups",
    header: "担当グループ",
    cell: (c) => (
      <span className="k-f11c-groups">
        {c.groups.map((g) => (
          <GroupTag key={g.code} g={g} />
        ))}
      </span>
    ),
  },
  {
    key: "owner",
    header: "担当",
    cell: (c) => (
      <span className="k-f11c-owner">
        <Avatar initial={c.ownerInitial} tone="teal" />
        {c.owner}
      </span>
    ),
  },
  { key: "tickets", header: "動いているチケット", num: true, cell: (c) => c.tickets },
  { key: "requests", header: "届いた依頼", num: true, cell: (c) => c.requests },
  { key: "reviews", header: "検収待ち", num: true, cell: (c) => c.reviews },
  { key: "last", header: "最後のやり取り", cell: (c) => c.last },
];

function Cards({ rows }: { rows: readonly ClientRow[] }) {
  return (
    <ul className="k-f11c-cards" aria-label="取引先">
      {rows.map((c) => (
        <li key={c.id} className="k-f11c-card">
          <Avatar initial={c.initial} />
          <div className="k-f11c-card-main">
            <a className="k-f11c-name-link" href={`/clients/${c.id}`}>
              {c.name}
            </a>
            <span className="k-f11c-name-sub">
              動いている {c.tickets} ・ {c.last}
            </span>
            {/* 札は名前の行の横に置かない（狭い幅で「今日 10:20」が折れる）。名前の下の行に並べる */}
            {c.requests > 0 || c.reviews > 0 ? (
              <span className="k-f11c-card-pills">
                {c.requests > 0 ? (
                  <span className="k-f11c-pill" data-tone="request">
                    依頼 {c.requests}
                  </span>
                ) : null}
                {c.reviews > 0 ? (
                  <span className="k-f11c-pill" data-tone="review">
                    検収待ち {c.reviews}
                  </span>
                ) : null}
              </span>
            ) : null}
          </div>
          <span className="k-f11c-card-tail">
            <ChevronRight size={14} aria-hidden="true" />
          </span>
        </li>
      ))}
    </ul>
  );
}

export interface ClientsListProps {
  view?: ListView;
  filter?: FilterKey;
  /** 重ねて押している札（自分が担当 × 受託開発 など）。無ければ filter の 1 つだけ */
  filters?: readonly FilterKey[];
  /** 「＋ 取引先」を出すか（書けない人は出さない） */
  canAdd?: boolean;
  /** 足せた直後の知らせ */
  notice?: string;
}

export function ClientsList({ view = "list", filter = "all", filters, canAdd = true, notice }: ClientsListProps) {
  const rows = rowsFor(filter);
  const pressed = filters ?? [filter];
  const body = (() => {
    switch (view) {
      case "loading":
        return <Loading label="取引先を読み込んでいます…" delayMs={0} />;
      case "failed":
        return <ErrorState code={PAGE_ERROR.loadFailed} acts={[() => undefined]} />;
      case "noaccess":
        return <NoAccess acts={["/today"]} />;
      case "empty":
        return (
          <Empty
            title="取引先がまだありません"
            action={canAdd ? <Button icon={<Plus size={14} />}>取引先を足す</Button> : undefined}
          >
            取引先を足すと、取引先ごとにチケット・依頼・検収・決まりが集まります。
          </Empty>
        );
      case "filter-empty":
        return (
          <Empty title="この絞り込みに合う取引先はありません">
            <Button variant="outlined">絞り込みを外す</Button>
          </Empty>
        );
      default:
        return (
          <>
            <a className="k-f11c-mobile-req" href="/requests">
              <span>届いた依頼 3 件</span>
              <span>
                さばく <ChevronRight size={14} aria-hidden="true" />
              </span>
            </a>
            <div className="k-f11c-table">
              <Table caption="取引先の一覧" columns={COLUMNS} rows={[...rows]} rowKey={(c) => c.id} />
            </div>
            <Cards rows={rows} />
          </>
        );
    }
  })();
  const showChips = view === "list" || view === "filter-empty";
  return (
    <PageBody labelledBy="f11c-list-title">
      <PageHeader
        id="f11c-list-title"
        title="取引先"
        sub="取引先ごとにチケット・依頼・検収・決まりが集まる"
        actions={
          canAdd && view !== "noaccess" ? (
            <Button icon={<Plus size={14} />} className="k-f11c-add">
              取引先
            </Button>
          ) : undefined
        }
      />
      {notice ? (
        <p className="k-f11c-notice" role="status">
          {notice}
        </p>
      ) : null}
      {showChips ? (
        <div className="k-f11c-chips" role="group" aria-label="絞り込み">
          {FILTERS.map((f) => (
            <button key={f.key} type="button" className="k-f11c-chip" aria-pressed={pressed.includes(f.key)}>
              {f.label}
              <span className="k-f11c-chip-n">{f.count}</span>
            </button>
          ))}
        </div>
      ) : null}
      {body}
      {view === "list" ? (
        <>
          <p className="k-f11c-foot">
            取引先は 1 社に 1
            つ。担当グループをいくつでも付けられ、先方の人と決まりは共通。社内で見える人はワークスペースごとに決める（いまは全員。「担当グループだけ」にした取引先には鍵のしるし）
          </p>
          <p className="k-f11c-foot k-f11c-foot-mobile">
            スマホでは いま・依頼をさばく・検収を頼む まで。取引先を足す・決まりを直すは PC で
          </p>
        </>
      ) : null}
    </PageBody>
  );
}
