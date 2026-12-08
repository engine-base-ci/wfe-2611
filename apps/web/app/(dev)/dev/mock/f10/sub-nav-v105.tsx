"use client";
// v1.0.5 で f10 に足した下絵：第 2 ナビに「つないだ AI」を 1 項目足した形（自分の設定・ワークスペースの管理）。
//   本番は components/k/me-sub.tsx の SECTIONS（アカウントの群のログインと安全の下）と features/F10/invite/views.tsx の WS_ITEMS（記録と設定の間）に
//   1 項目を足すだけ（新しい部品は作らない）。下絵では本番の部品の並びを変えられないので、本番の MeSub・WsSub と同じ形
//   （同じクラス・同じ絵の線・同じ注・同じスマホのボタン・押せる／押せないの決め）を写し、足す 1 項目だけを加えた。足す所は data-v105-added
import { Menu as M } from "@base-ui/react/menu";
import { Bot, ClipboardList, Settings, SlidersHorizontal, Users, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { Fragment, type ReactNode } from "react";
import { Menu, MenuItem, MenuPopup, MenuTrigger } from "@/components/k";
import "@/components/k/me-sub.css";
import { routeOf } from "@/components/k/route-of";
import { isBuilt } from "@/lib/built-routes";

// ---------------------------------------------------------------- 自分の設定（本番 MeSub の写し＋つないだ AI）
/** 本番 me-sub.tsx の ICON と同じ線。bot だけ足す（lucide の Bot と同じ線） */
const ICON: Record<string, ReactNode> = {
  user: (
    <>
      <circle cx="12" cy="8" r="4" />
      <path d="M4 21a8 8 0 0 1 16 0" />
    </>
  ),
  lock: (
    <>
      <rect x="5" y="11" width="14" height="10" rx="2" />
      <path d="M8 11V7a4 4 0 0 1 8 0v4" />
    </>
  ),
  bot: (
    <>
      <path d="M12 8V4H8" />
      <rect x="4" y="8" width="16" height="12" rx="2" />
      <path d="M2 14h2M20 14h2M15 13v2M9 13v2" />
    </>
  ),
  pc: (
    <>
      <rect x="3" y="4" width="18" height="12" rx="2" />
      <path d="M8 20h8M12 16v4" />
    </>
  ),
  key: (
    <>
      <circle cx="8" cy="15" r="4" />
      <path d="M10.8 12.2 20 3M16 7l3 3" />
    </>
  ),
  bell: (
    <>
      <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
      <path d="M10.3 21a1.9 1.9 0 0 0 3.4 0" />
    </>
  ),
};

interface MeItem {
  key: string;
  label: string;
  icon: string;
  href: string;
  added?: boolean;
}
const ME_SECTIONS: { head: string; items: MeItem[] }[] = [
  {
    head: "アカウント",
    items: [
      { key: "profile", label: "プロフィール", icon: "user", href: "/account" },
      { key: "login", label: "ログインと安全", icon: "lock", href: "/mfa-setup" },
      { key: "ai", label: "つないだ AI", icon: "bot", href: "/account/ai", added: true },
    ],
  },
  {
    head: "分身",
    items: [
      { key: "bridge", label: "PC と使った量", icon: "pc", href: "/setup/bridge" },
      { key: "credentials", label: "預けたログイン情報", icon: "key", href: "/settings/credentials" },
    ],
  },
  {
    head: "ワークスペースごと",
    items: [{ key: "notices", label: "お知らせ", icon: "bell", href: "/notifications" }],
  },
];
const ME_CURRENT = "ai";

function MeSubItem({ it }: { it: MeItem }) {
  const current = it.key === ME_CURRENT;
  const body = (
    <>
      <span className="k-me-sub-ic">
        <svg
          width="16"
          height="16"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth={2}
          aria-hidden="true"
        >
          {ICON[it.icon]}
        </svg>
      </span>
      <span className="k-me-sub-t">{it.label}</span>
    </>
  );
  const added = it.added ? "" : undefined;
  if (!current && !isBuilt(it.href))
    return (
      <a
        className="k-me-sub-i"
        role="link"
        aria-disabled="true"
        tabIndex={-1}
        title={`${it.label}（準備中）`}
        data-v105-added={added}
      >
        {body}
      </a>
    );
  return (
    <Link
      className="k-me-sub-i"
      href={routeOf(it.href)}
      title={it.label}
      aria-current={current ? "page" : undefined}
      data-v105-added={added}
    >
      {body}
    </Link>
  );
}

function MeMobileSub() {
  const now = ME_SECTIONS.flatMap((s) => s.items).find((it) => it.key === ME_CURRENT);
  return (
    <div className="k-me-sub-m">
      <M.Root>
        <M.Trigger
          className="k-btn"
          data-variant="outlined"
          data-size="md"
          aria-label={`自分の設定 › ${now?.label ?? ""}（自分の設定の中を選ぶ）`}
        >
          自分の設定 › {now?.label ?? ""} ▾
        </M.Trigger>
        <M.Portal>
          <M.Positioner className="k-popup-layer" sideOffset={6} align="start">
            <M.Popup className="k-select-popup k-menu">
              {ME_SECTIONS.map((s) => (
                <Fragment key={s.head}>
                  <div className="k-menu-head">{s.head}</div>
                  {s.items.map((it) =>
                    it.key !== ME_CURRENT && !isBuilt(it.href) ? (
                      <M.Item key={it.key} className="k-select-item" disabled title={`${it.label}（準備中）`}>
                        {it.label}
                      </M.Item>
                    ) : (
                      <M.Item
                        key={it.key}
                        className="k-select-item"
                        render={
                          <Link href={routeOf(it.href)} aria-current={it.key === ME_CURRENT ? "page" : undefined} />
                        }
                      >
                        {it.label}
                      </M.Item>
                    ),
                  )}
                </Fragment>
              ))}
            </M.Popup>
          </M.Positioner>
        </M.Portal>
      </M.Root>
    </div>
  );
}

/** 自分の設定の第 2 ナビ（本番 MeSub＋つないだ AI・いまの項目はつないだ AI） */
export function MeSubWithAi() {
  return (
    <aside aria-label="自分の設定の中" className="k-me-sub">
      <MeMobileSub />
      {ME_SECTIONS.map((s) => (
        <Fragment key={s.head}>
          <div className="k-me-sub-h">{s.head}</div>
          {s.items.map((it) => (
            <MeSubItem key={it.key} it={it} />
          ))}
        </Fragment>
      ))}
      <div className="k-me-sub-note">アカウントは 1 人 1 つ。預けたログイン情報とお知らせはワークスペースごと</div>
    </aside>
  );
}

// ---------------------------------------------------------------- ワークスペースの管理（本番 WsSub の写し＋つないだ AI）
interface WsItem {
  key: string;
  label: string;
  icon: LucideIcon;
  href: string;
  added?: boolean;
}
const WS_ITEMS: readonly WsItem[] = [
  { key: "members", label: "メンバー", icon: Users, href: "#members" },
  { key: "rules", label: "チケットの設定", icon: SlidersHorizontal, href: "/workspace/ticket-settings" },
  { key: "log", label: "記録", icon: ClipboardList, href: "/audit" },
  { key: "ai", label: "つないだ AI", icon: Bot, href: "/workspace/ai", added: true },
  { key: "settings", label: "設定", icon: Settings, href: "/settings/company" },
];
const WS_CURRENT = "ai";

/** ワークスペースの管理の第 2 ナビ（本番 WsSub に f10 の WsFrame と同じ enabled＝全部押せる・人数の札なし・いまの項目はつないだ AI） */
export function WsSubWithAi() {
  const current = WS_ITEMS.find((it) => it.key === WS_CURRENT);
  return (
    <aside aria-label="ワークスペースの管理の中" className="k-me-sub">
      <div className="k-me-sub-m">
        <Menu>
          <MenuTrigger
            className="k-btn k-inv-sub-trigger"
            label={`ワークスペースの管理 › ${current?.label ?? ""}（管理の中を選ぶ）`}
          >
            ワークスペースの管理 › {current?.label} ▾
          </MenuTrigger>
          <MenuPopup align="start" className="k-inv-sub-menu">
            {WS_ITEMS.map((it) => (
              <MenuItem key={it.key} className="k-select-item">
                {it.label}
              </MenuItem>
            ))}
          </MenuPopup>
        </Menu>
      </div>
      {WS_ITEMS.map((it) => {
        const Icon = it.icon;
        return (
          <Link
            key={it.key}
            className="k-me-sub-i"
            href={routeOf(it.href)}
            aria-current={it.key === WS_CURRENT ? "page" : undefined}
            title={it.label}
            data-v105-added={it.added ? "" : undefined}
          >
            <span className="k-me-sub-ic">
              <Icon size={16} aria-hidden="true" />
            </span>
            <span className="k-me-sub-t">{it.label}</span>
          </Link>
        );
      })}
      <div className="k-me-sub-note">直せるのは管理者と、権限を付けた人</div>
    </aside>
  );
}
