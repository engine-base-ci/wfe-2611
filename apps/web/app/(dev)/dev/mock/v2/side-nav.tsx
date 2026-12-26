"use client";
// 下見（/dev/mock/v2）の左のメニューの中身（K-2000）。外枠 Shell の差し込み口 belowGroups に入れる（本番の部品は直さない）。
//   並びは nav.ts。最初はいまいるまとまりだけ中を開き、いまの画面の入口に aria-current="page" を付ける。
//   中を持つまとまりは、行の右端の山形の印のボタンで開く・閉じる（どのまとまりも同じ動き）。行の字を押すと前と同じくまとまりの頭の画面へ行く。
//   開閉の覚えは保存しない（画面が替わると「いまいるまとまりだけ開く」に戻る）
//   行の見た目は外枠の項目と同じ値を自前の名前（k-v2nav-）で写した（外枠の名前は components/k の外で使えない・nav.css）
import {
  BookOpen,
  Bot,
  Building2,
  ChevronDown,
  ChevronRight,
  ClipboardList,
  LayoutList,
  ListChecks,
  Settings,
  Target,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { GroupMark, type Group } from "@/components/k";
import { routeOf } from "@/components/k/route-of";
import {
  V2_INDEX,
  V2_NAV_BOTTOM,
  V2_NAV_MAIN,
  V2_NAV_OPS,
  type V2NavGroup,
  type V2NavIcon,
  type V2NavLeaf,
} from "./nav";
import "./nav.css";

const ICONS: Record<V2NavIcon, LucideIcon> = {
  tasks: ListChecks,
  work: ClipboardList,
  ai: Bot,
  goal: Target,
  knowledge: BookOpen,
  model: Building2,
  admin: Settings,
};

function Leaf({ it, current }: { it: V2NavLeaf; current: boolean }) {
  if (it.pending)
    return (
      <span className="k-v2nav-item" role="link" aria-disabled="true" tabIndex={0} title={`${it.label}（準備中）`}>
        <span className="k-v2nav-label">{it.label}</span>
      </span>
    );
  return (
    <Link className="k-v2nav-item" href={routeOf(it.href)} title={it.label} aria-current={current ? "page" : undefined}>
      <span className="k-v2nav-label">{it.label}</span>
    </Link>
  );
}

/** 開閉の覚え：どの画面で押したか＋まとまりごとの開閉（押していないまとまりは「いまいるまとまりだけ開く」のまま） */
interface OpenMemo {
  screen: string;
  byKey: Readonly<Record<string, boolean>>;
}

interface GroupRowsProps {
  g: V2NavGroup;
  screen: string;
  memberName: string;
  /** 押して決めた開閉（押していなければ undefined） */
  chosen: boolean | undefined;
  onToggle: (key: string, next: boolean) => void;
}

function GroupRows({ g, screen, memberName, chosen, onToggle }: GroupRowsProps) {
  const Icon = ICONS[g.icon];
  const label = g.label.replace("（名前）", memberName);
  // まとまりの行き先：下見の中に留まれるよう、下絵の入口が在ればその先頭。無ければ押せる先頭
  const head = g.items.find((it) => it.mock) ?? g.items.find((it) => !it.pending) ?? g.items[0];
  if (!head) return null;
  const single = g.items.length === 1;
  const here = g.items.some((it) => it.screen === screen);
  const open = !single && (chosen ?? here);
  const subId = `k-v2nav-sub-${g.key}`;
  const link = (
    <Link
      className="k-v2nav-item"
      href={routeOf(head.href)}
      title={label}
      data-nav={g.key}
      data-open={open || undefined}
      aria-current={single && here ? "page" : undefined}
    >
      <Icon size={16} aria-hidden="true" />
      <span className="k-v2nav-label">{label}</span>
    </Link>
  );
  if (single) return link;
  const Mark = open ? ChevronDown : ChevronRight;
  return (
    <>
      <div className="k-v2nav-group">
        {link}
        <button
          type="button"
          className="k-v2nav-toggle"
          aria-expanded={open}
          aria-controls={open ? subId : undefined}
          aria-label={open ? `${label}の中を閉じる` : `${label}の中を開く`}
          title={open ? "閉じる" : "開く"}
          data-nav-toggle={g.key}
          onClick={() => onToggle(g.key, !open)}
        >
          <Mark size={16} aria-hidden="true" />
        </button>
      </div>
      {open ? (
        <ul id={subId} className="k-v2nav-sub" aria-label={`${label}の中`}>
          {g.items.map((it) => (
            <li key={it.screen}>
              <Leaf it={it} current={it.screen === screen} />
            </li>
          ))}
        </ul>
      ) : null}
    </>
  );
}

export interface V2SideNavProps {
  /** いま見ている画面（flow の screen id） */
  screen: string;
  /** 自分の名前（「（名前）のAI」の名前） */
  memberName: string;
  /** グループの行（今の本番と同じ並びで、主ナビの下に出す） */
  groups: readonly Group[];
}

/** 社内の外枠の左のメニュー：主ナビ 6 本 → グループ → ワークスペースの管理 → 下絵の索引 */
export function V2SideNav({ screen, memberName, groups }: V2SideNavProps) {
  const [memo, setMemo] = useState<OpenMemo>({ screen, byKey: {} });
  // 画面が替わったら前の画面で押した開閉は使わない（いまいるまとまりだけ開く、に戻る）
  const byKey = memo.screen === screen ? memo.byKey : {};
  const onToggle = (key: string, next: boolean): void => setMemo({ screen, byKey: { ...byKey, [key]: next } });
  return (
    <div className="k-v2nav" data-v2nav="work">
      {V2_NAV_MAIN.map((g) => (
        <GroupRows
          key={g.key}
          g={g}
          screen={screen}
          memberName={memberName}
          chosen={byKey[g.key]}
          onToggle={onToggle}
        />
      ))}
      {groups.length ? <div className="k-v2nav-sec">グループ</div> : null}
      {groups.map((g) => (
        <span
          key={g.href}
          className="k-v2nav-item"
          role="link"
          aria-disabled="true"
          tabIndex={0}
          title={`${g.name}（準備中）`}
        >
          <GroupMark color={g.tone} className="k-v2nav-mark">
            {g.code}
          </GroupMark>
          <span className="k-v2nav-label">{g.name}</span>
        </span>
      ))}
      <div className="k-v2nav-sec">管理</div>
      <GroupRows
        g={V2_NAV_BOTTOM}
        screen={screen}
        memberName={memberName}
        chosen={byKey[V2_NAV_BOTTOM.key]}
        onToggle={onToggle}
      />
      <Link className="k-v2nav-item" href={routeOf(V2_INDEX)} title="下絵の一覧" data-nav="index">
        <LayoutList size={16} aria-hidden="true" />
        <span className="k-v2nav-label">下絵の一覧</span>
      </Link>
    </div>
  );
}

/** 運営の外枠の帯の上の段：運営のまだ無い画面 6 個の入口（運営の外枠の左のバーには入口を増やす口が無い） */
export function V2OpsNav({ screen }: { screen: string }) {
  return (
    <nav className="k-v2nav-strip" aria-label="運営のまだ無い画面" data-v2nav="ops">
      {V2_NAV_OPS.map((it) => (
        <Leaf key={it.screen} it={it} current={it.screen === screen} />
      ))}
      <Link className="k-v2nav-item" href={routeOf(V2_INDEX)} title="下絵の一覧" data-nav="index">
        <span className="k-v2nav-label">下絵の一覧</span>
      </Link>
    </nav>
  );
}
