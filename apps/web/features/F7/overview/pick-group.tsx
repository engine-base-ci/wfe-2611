"use client";
// 概要でグループを選んでいないとき（v1.0.4 の下絵・R7）。空の状態の部品（Empty）に、選べるグループを札の並びで出す。
//   札を押すとそのグループの概要（/tickets?view=overview&scope=<id>）へ。
//   作れる役（呼び手が createHref を渡す）には、札の下に「＋ グループを作る」（answer=c7917e261133）。グループが 0 のときは札の並びを出さず、
//   見出しを「グループがまだありません」に替える（作れない役には作る入口を出さず、作れる人に頼む文だけ）
import Link from "next/link";
import type { Route } from "next";
import { LayoutGrid, Plus } from "lucide-react";
import { Empty } from "@/components/k";
import type { ColorKey } from "@/components/k/color-of";
import { GroupMark } from "@/components/k/color-tag";
import "./pick-group.css";

export interface PickGroupItem {
  id: string;
  code: string;
  name: string;
  count?: number;
  /** グループの色の鍵（colorOf の答え） */
  tone: ColorKey;
}

export interface OverviewPickGroupProps {
  groups: readonly PickGroupItem[];
  hrefOf: (id: string) => string;
  /** グループを作る入口（作れる役だけ渡す）。無ければ出さない */
  createHref?: string;
}

function CreateLink({ href }: { href: string }) {
  return (
    <Link className="k-btn k-pick-group-create" data-variant="outlined" data-size="md" href={href as Route}>
      <Plus size={14} aria-hidden="true" />
      グループを作る
    </Link>
  );
}

export function OverviewPickGroup({ groups, hrefOf, createHref }: OverviewPickGroupProps) {
  if (groups.length === 0)
    return (
      <div className="k-list-body k-fixed-scroll k-pick-group-body">
        <Empty
          title="グループがまだありません"
          icon={<LayoutGrid size={24} />}
          {...(createHref ? { action: <CreateLink href={createHref} /> } : {})}
        >
          {createHref
            ? "概要はグループごとに見ます。まずグループを作ってください。"
            : "概要はグループごとに見ます。グループは管理者が作ります。"}
        </Empty>
      </div>
    );
  return (
    <div className="k-list-body k-fixed-scroll k-pick-group-body">
      <Empty
        title="グループを選んでください"
        icon={<LayoutGrid size={24} />}
        action={
          <div className="k-pick-group-acts">
            <ul className="k-pick-group" aria-label="グループ">
              {groups.map((g) => (
                <li key={g.id}>
                  <Link className="k-pick-group-item" href={hrefOf(g.id) as never}>
                    <GroupMark color={g.tone} className="k-list-scope-mark">
                      {g.code}
                    </GroupMark>
                    <span className="k-pick-group-name">{g.name}</span>
                    {g.count !== undefined ? <span className="k-pick-group-count">{g.count} 件</span> : null}
                  </Link>
                </li>
              ))}
            </ul>
            {createHref ? <CreateLink href={createHref} /> : null}
          </div>
        }
      >
        概要はグループごとに、状態の内訳・最近の更新・マイルストーンをまとめて見ます。
      </Empty>
    </div>
  );
}
