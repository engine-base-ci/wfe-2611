"use client";
// v1.0.5 の下絵：第 2 ナビに「つないだ AI」を足した形（自分の設定・ワークスペースの管理）。
//   【共通の部品の候補】本番は components/k/me-sub.tsx の SECTIONS と features/F10/invite/views.tsx の WS_ITEMS に 1 項目を足す（新しい部品は作らない）。
//   下絵では本番の部品の並びを変えられないので、同じクラス（k-me-sub・k-me-sub-i・k-me-sub-m）で並べた見本を置く。押しても移らない
import { Bell, Bot, ClipboardList, KeyRound, Lock, Monitor, Settings, SlidersHorizontal, User, Users } from "lucide-react";
import { Fragment, type ReactNode } from "react";

interface Item {
  key: string;
  label: string;
  icon: ReactNode;
  /** 見本で足す項目（つないだ AI） */
  added?: boolean;
}
interface Section {
  head?: string;
  items: Item[];
}

const ME_SECTIONS: Section[] = [
  {
    head: "アカウント",
    items: [
      { key: "profile", label: "プロフィール", icon: <User size={16} /> },
      { key: "login", label: "ログインと安全", icon: <Lock size={16} /> },
      { key: "ai", label: "つないだ AI", icon: <Bot size={16} />, added: true },
    ],
  },
  {
    head: "分身",
    items: [
      { key: "bridge", label: "PC と使った量", icon: <Monitor size={16} /> },
      { key: "credentials", label: "預けたログイン情報", icon: <KeyRound size={16} /> },
    ],
  },
  { head: "ワークスペースごと", items: [{ key: "notices", label: "お知らせ", icon: <Bell size={16} /> }] },
];

const WS_SECTIONS: Section[] = [
  {
    items: [
      { key: "members", label: "メンバー", icon: <Users size={16} /> },
      { key: "rules", label: "チケットの設定", icon: <SlidersHorizontal size={16} /> },
      { key: "log", label: "記録", icon: <ClipboardList size={16} /> },
      { key: "ai", label: "つないだ AI", icon: <Bot size={16} />, added: true },
      { key: "settings", label: "設定", icon: <Settings size={16} /> },
    ],
  },
];

function Sub({ label, sections, prefix, note }: { label: string; sections: Section[]; prefix: string; note?: string }) {
  return (
    <aside aria-label={label} className="k-me-sub" data-v105-sub="">
      <div className="k-me-sub-m">
        <button type="button" className="k-btn" data-variant="outlined" data-size="md">
          {prefix} › つないだ AI ▾
        </button>
      </div>
      {sections.map((s, i) => (
        <Fragment key={s.head ?? i}>
          {s.head ? <div className="k-me-sub-h">{s.head}</div> : null}
          {s.items.map((it) => (
            <a
              key={it.key}
              className="k-me-sub-i"
              href={`#${it.key}`}
              title={it.label}
              aria-current={it.key === "ai" ? "page" : undefined}
              data-added={it.added ? "" : undefined}
            >
              <span className="k-me-sub-ic" aria-hidden="true">
                {it.icon}
              </span>
              <span className="k-me-sub-t">{it.label}</span>
            </a>
          ))}
        </Fragment>
      ))}
      {note ? <div className="k-me-sub-note">{note}</div> : null}
    </aside>
  );
}

export function MeSubWithAi() {
  return (
    <Sub
      label="自分の設定の中"
      prefix="自分の設定"
      sections={ME_SECTIONS}
      note="アカウントは 1 人 1 つ。預けたログイン情報とお知らせはワークスペースごと"
    />
  );
}

export function WsSubWithAi() {
  return <Sub label="ワークスペースの管理の中" prefix="ワークスペースの管理" sections={WS_SECTIONS} />;
}
