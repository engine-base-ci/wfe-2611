"use client";
// メンバーの画面（段 10 の作り直し・代表の指摘）：部署ごとに分けて見せ、部署を押すと、その部署のメンバーが出る。
//   1 人 1 行は段 9 の招く葉の部品（features/F10/invite/views.tsx の Person）をそのまま使う。
//   見た目だけ（値は props・口は呼ばない）
import { ChevronDown, ChevronRight } from "lucide-react";
import { Button } from "@/components/k";
import { Person, type MemberGroup } from "@/features/F10/invite/views";
import "./members.css";

const inert = { "aria-disabled": true, tabIndex: -1, title: "まだ使えません" } as const;

export interface Dept extends MemberGroup {
  /** その部署のマネージャー */
  manager: string;
}

function DeptCard({ d, open }: { d: Dept; open: boolean }) {
  const invited = d.rows.filter((r) => r.invitedLeft).length;
  const people = d.rows.length - invited;
  return (
    <section className="k-inv-group k-f9m-dept" aria-labelledby={`dept-${d.code}`} data-open={open || undefined}>
      <button type="button" className="k-f9m-head" aria-expanded={open} aria-controls={`dept-rows-${d.code}`}>
        {open ? <ChevronDown size={16} aria-hidden="true" /> : <ChevronRight size={16} aria-hidden="true" />}
        <span className="k-inv-code" data-tone={d.tone} aria-hidden="true">
          {d.code}
        </span>
        <span id={`dept-${d.code}`} className="k-inv-group-name">
          {d.name}
        </span>
        <span className="k-inv-sub">{`${people} 人${invited ? ` ＋ 招待中 ${invited}` : ""}`}</span>
        <span className="k-inv-sub k-f9m-manager">{`マネージャー：${d.manager}`}</span>
      </button>
      {open ? (
        <ul className="k-inv-rows" id={`dept-rows-${d.code}`}>
          {d.rows.map((r) => (
            <Person key={r.id} r={r} />
          ))}
        </ul>
      ) : null}
    </section>
  );
}

/** メンバーの画面の本文（部署の並び。open の部署だけメンバーが出ている） */
export function DeptMembersBody({ depts, open }: { depts: readonly Dept[]; open: readonly string[] }) {
  const total = depts.reduce((n, d) => n + d.rows.filter((r) => !r.invitedLeft).length, 0);
  return (
    <section className="k-root k-page k-me-page k-inv-page" aria-labelledby="members-title">
      <header className="k-page-head">
        <h1 id="members-title">メンバー</h1>
        <p className="k-page-sub">{`${depts.length} つの部署 ・ ${total} 人。部署を押すと、その部署のメンバーが出ます`}</p>
        <div className="k-page-acts">
          <Button variant="outlined" {...inert}>
            ＋ 部署
          </Button>
          <Button>＋ 招く</Button>
        </div>
      </header>
      <div className="k-inv-body">
        {depts.map((d) => (
          <DeptCard key={d.code} d={d} open={open.includes(d.code)} />
        ))}
      </div>
    </section>
  );
}
