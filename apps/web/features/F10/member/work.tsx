"use client";
// メンバーの 1 人の「担当しているチケット」（K-1702・T-67）。件数は、飛んだ先の一覧に出る数と同じ（口が一覧と同じ条件で数える）。
//   見えないグループにある分があるときだけ、下に 1 行で件数だけを言う。渡し中は、その人が渡して返事を待っている数（絞れる一覧が無いので押せない）
import { ArrowRight } from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import type { MemberDetailData } from "./types";

/** その人で絞ったチケットの一覧（件数と同じ条件：担当がその人・完了でない） */
export const ticketsHref = (id: string, overdue = false): string =>
  `/tickets?view=all&assignee_ids=${encodeURIComponent(id)}&done=false${overdue ? "&overdue=true" : ""}`;

function Tile({ label, n, danger = false, href }: { label: string; n: number; danger?: boolean; href?: string }) {
  const tone = danger && n > 0 ? { "data-tone": "danger" } : {};
  const body = (
    <>
      <span>{label}</span>
      <span className="k-f10n-tile-row">
        <span className="k-f10n-num">
          {n}
          <small>件</small>
        </span>
        {href ? <ArrowRight size={14} aria-hidden="true" /> : null}
      </span>
    </>
  );
  return href ? (
    <Link href={href as Route} className="k-f10n-tile" {...tone}>
      {body}
    </Link>
  ) : (
    <div className="k-f10n-tile" {...tone}>
      {body}
    </div>
  );
}

export function WorkCard({ d }: { d: MemberDetailData }) {
  const a = d.assigned;
  return (
    <section className="k-set-card" aria-labelledby="md-own">
      <div className="k-set-card-head">
        <h2 id="md-own">担当しているチケット</h2>
        <Link className="k-btn k-set-btn" data-variant="outlined" data-size="sm" href={ticketsHref(d.id) as Route}>
          {`${d.short}さんのチケット一覧を見る`}
          <ArrowRight size={14} aria-hidden="true" />
        </Link>
      </div>
      <div className="k-f10n-tiles">
        <Tile label="担当" n={a.tickets} />
        <Tile label="期限切れ" n={a.overdue} danger href={ticketsHref(d.id, true)} />
        <Tile label="渡し中" n={a.handing} />
      </div>
      {a.hidden > 0 ? <p className="k-f10n-hidden">{`ほかに、あなたに見えないグループに ${a.hidden} 件`}</p> : null}
    </section>
  );
}
