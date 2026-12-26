"use client";
// 運営の外枠（段 13・領域 ops・枝 c/段13・K-941）。外枠の名前（k-shell・k-nav・k-bar）を使うので components/k に置く（class_gate の shell）。
//   運営だけの見た目は features/F12/ops/ops-shell.css（k-op-）で、入口の features/F12/ops/ops-shell.tsx が読み込む。
//  利用者の Shell は使わない：運営は顧客の画面とは別の場所（キャンバス OpList の左のバー・上の帯）。
//   広い幅：左のバー（Kaname 運営・5 つの入口・下に 運営の人 と「別の場所」の注記）／768〜1023 は 56 のレール／767 以下は左のバーを出さず、
//   帯の左のボタンから引き出しを開く。見た目の寸法は外枠の k-shell・k-nav・k-bar（components/k/shell.css）をそのまま使い、運営だけの所は ops-shell.css（k-op-）
//   動きは持たない：行き先は OPS_NAV（本番では呼ぶ側が hrefs で差し替える・K-946）。
//   探す・鈴・自分のメニューは、呼ぶ側が onSearch・noticesHref・onSignOut を渡したときだけ動く（K-1915）。渡さなければ押せない形（D-145.9）
import {
  Bell,
  Building2,
  Inbox,
  Megaphone,
  Menu as MenuIcon,
  Package,
  ReceiptText,
  Search,
  Users,
  X,
  type LucideIcon,
} from "lucide-react";
import { Menu as M } from "@base-ui/react/menu";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useRef, useState, type FormEvent, type MouseEvent, type ReactNode } from "react";
import type { Theme } from "@/lib/theme";
import { personTone } from "@/components/k/tone";
import "@/features/F7/overview/tones.css";
import { KanameSymbol } from "./brand";
import { useMainScroll } from "./main-scroll";
import { routeOf } from "./route-of";
import { NavSkel } from "./skeleton";
import type { Crumb } from "./shell";
import { ThemeSwitch } from "./theme";

export type OpsScreen =
  "ops-home" | "ops-tenant" | "ops-team" | "ops-support" | "ops-notices" | "ops-billing" | "ops-skills";

export interface OpsNavItem {
  key: "home" | "support" | "notices" | "billing" | "skills" | "team";
  label: string;
  href: string;
  icon: LucideIcon;
  /** この項目が受け持つ screen */
  screens: readonly OpsScreen[];
}

/** 左のバーの入口（上から ワークスペース・問い合わせ・お知らせ・請求・配るもの。運営の人は下） */
export const OPS_NAV: readonly OpsNavItem[] = [
  {
    key: "home",
    label: "ワークスペース",
    href: "/dev/mock/f12-ops/op-list",
    icon: Building2,
    screens: ["ops-home", "ops-tenant"],
  },
  { key: "support", label: "問い合わせ", href: "/dev/mock/f12-ops2/oq-inbox", icon: Inbox, screens: ["ops-support"] },
  {
    key: "notices",
    label: "お知らせ",
    href: "/dev/mock/f12-ops2/oq-notices",
    icon: Megaphone,
    screens: ["ops-notices"],
  },
  { key: "billing", label: "請求", href: "/dev/mock/f12-ops2/oq-bills", icon: ReceiptText, screens: ["ops-billing"] },
  { key: "skills", label: "配るもの", href: "/dev/mock/f12-ops2/oq-plans", icon: Package, screens: ["ops-skills"] },
];
export const OPS_TEAM_NAV: OpsNavItem = {
  key: "team",
  label: "運営の人",
  href: "/dev/mock/f12-ops/op-team",
  icon: Users,
  screens: ["ops-team"],
};
const NOTE = "顧客の画面とは別の場所。操作はすべて運営の記録に残る";

export interface OpsShellProps {
  /** いま見ている画面（左のバーの印がこれで決まる） */
  screen: OpsScreen;
  /** いまの場所（「ワークスペース › 合同会社ミナト企画」）。最後の 1 つは押せない */
  crumbs: Crumb[];
  /** 左のバーの数の印（問い合わせ・請求）。0 や無しなら出さない */
  badges?: { support?: number; billing?: number };
  /** 操作している運営の人（右上の丸に頭の 1 字） */
  /** id は人の id（members.id）。人の色（personTone）を決める。無ければ色を付けない */
  operator: { name: string; initial: string; id?: string };
  /** 鈴の数（無ければ数の印なし） */
  notices?: number;
  /** 探す欄で Enter を押した（K-1915）。無ければ探す欄は押せない形 */
  onSearch?: (q: string) => void;
  /** 鈴の行き先（問い合わせの一覧・K-1915）。無ければ鈴は押せない形。数は担当のいない問い合わせの数 */
  noticesHref?: string;
  /** 自分のメニューの「ログアウト」（K-1915）。無ければ自分のメニューは押せない形 */
  onSignOut?: () => void;
  /** 自分のメニューの「見た目」の最初の値 */
  theme?: Theme;
  /** 帯の上に置く帯（中を見ている間の帯など）。無ければ何も出さない */
  banner?: ReactNode;
  /** 狭い幅の引き出しを最初から開いて描く（見本用） */
  drawerOpen?: boolean;
  /** 左のバーの行き先（本番の入れ物が /ops の道を渡す・K-946）。無い項目は OPS_NAV の下絵の道のまま */
  hrefs?: Partial<Record<OpsNavItem["key"], string>>;
  /** 外枠の答えを一度も持っていない読み中（K-1409）：メニューの項目の所を棒にし、リンク・数の印・下の注記は出さない */
  pending?: boolean;
  /**
   * 出す項目の key（D-192.1・K-1563）。無ければ 6 つ全部（前からの呼び出しのまま）。並びは OPS_NAV の順で、ここは「出すか」だけを決める。
   *   左のバー・引き出し・読み中の棒の全部で同じ物を使う。team が無ければ下の「運営の人」の行（と読み中の下の棒）を出さず、
   *   埋め（k-nav-fill）と注記はそのまま下に残す（注記は運営の場所ぜんたいの話で、運営の人の行の物ではない）。
   *   「できること → 出す key」は呼ぶ側が決める（この部品は持たない）
   */
  show?: readonly OpsNavItem["key"][];
  children: ReactNode;
}

const OFF = "まだ使えません";

/** 上の帯の探す欄。onSearch が無ければ押せない形 */
function BarSearch({ onSearch }: { onSearch?: ((q: string) => void) | undefined }) {
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const q = new FormData(e.currentTarget).get("q");
    onSearch?.(typeof q === "string" ? q.normalize("NFKC").trim() : "");
  };
  return (
    <form role="search" className="k-search" data-disabled={onSearch ? undefined : "true"} onSubmit={submit}>
      <label>
        <Search size={14} aria-hidden="true" />
        <span className="sr-only">ワークスペースを探す</span>
        {onSearch ? (
          <input type="search" name="q" placeholder="ワークスペースを探す" />
        ) : (
          <>
            <input type="search" name="q" placeholder="探す" disabled aria-disabled="true" title={OFF} />
            <span className="k-search-key" aria-hidden="true">
              ⌘K
            </span>
          </>
        )}
      </label>
    </form>
  );
}

/** 上の帯の鈴。href があれば問い合わせの一覧へのリンク、無ければ押せない形 */
function BarBell({ notices, href }: { notices?: number | undefined; href?: string | undefined }) {
  const mark = (
    <>
      <Bell size={18} aria-hidden="true" />
      {notices ? <b aria-hidden="true">{notices}</b> : null}
    </>
  );
  if (href)
    return (
      <Link
        className="k-icon-btn k-bell"
        href={routeOf(href)}
        aria-label={notices ? `担当のいない問い合わせ（${notices} 件）` : "問い合わせ"}
        title="問い合わせ"
      >
        {mark}
      </Link>
    );
  return (
    <button
      type="button"
      className="k-icon-btn k-bell"
      aria-label={notices ? `お知らせ（${notices} 件）` : "お知らせ"}
      aria-disabled="true"
      tabIndex={-1}
      title={OFF}
    >
      {mark}
    </button>
  );
}

/** 上の帯の自分のメニュー。onSignOut があれば 名前・見た目・ログアウト の箱、無ければ押せない形 */
function BarMe({
  operator,
  onSignOut,
  theme,
}: {
  operator: OpsShellProps["operator"];
  onSignOut?: (() => void) | undefined;
  theme?: Theme | undefined;
}) {
  const face = (
    <>
      <span className="k-avatar" aria-hidden="true" data-f7-tone={operator.id ? personTone(operator.id) : undefined}>
        {operator.initial}
      </span>
      ▾
    </>
  );
  const label = `${operator.name}のメニュー`;
  if (!onSignOut)
    return (
      <button type="button" className="k-me" aria-label={label} aria-disabled="true" tabIndex={-1} title={OFF}>
        {face}
      </button>
    );
  return (
    <M.Root>
      <M.Trigger className="k-me" aria-label={label}>
        {face}
      </M.Trigger>
      <M.Portal>
        <M.Positioner className="k-popup-layer" sideOffset={6} align="end">
          <M.Popup className="k-select-popup k-menu">
            <div className="k-menu-head">{operator.name}</div>
            <div className="k-menu-theme">
              <ThemeSwitch initial={theme ?? "light"} />
            </div>
            <M.Item className="k-select-item" onClick={onSignOut}>
              ログアウト
            </M.Item>
          </M.Popup>
        </M.Positioner>
      </M.Portal>
    </M.Root>
  );
}

/** show が無ければ全部出す */
function shows(p: OpsShellProps, k: OpsNavItem["key"]): boolean {
  return p.show === undefined || p.show.includes(k);
}

function NavItem({
  it,
  href,
  current,
  badge,
}: {
  it: OpsNavItem;
  href: string;
  current: boolean;
  badge?: number | undefined;
}) {
  const Icon = it.icon;
  return (
    <Link
      className="k-nav-item k-op-nav-item"
      href={routeOf(href)}
      title={it.label}
      aria-current={current ? "page" : undefined}
    >
      <Icon size={16} aria-hidden="true" />
      <span className="k-nav-label">{it.label}</span>
      {badge ? (
        <b className="k-nav-badge" aria-label={`${badge} 件`}>
          {badge}
        </b>
      ) : null}
    </Link>
  );
}

/** 読み中のメニュー：上の出す項目の数だけ棒（1 つ目は長い）・下の 1 つ（運営の人）を出すならその所に棒 */
function NavPending({ p }: { p: OpsShellProps }) {
  const top = OPS_NAV.filter((it) => shows(p, it.key));
  return (
    <>
      <div className="k-op-gap" />
      {top.map((it, i) => (
        <NavSkel key={it.key} w={i === 0 ? "wide" : "half"} />
      ))}
      <div className="k-nav-fill" />
      {shows(p, "team") ? <NavSkel w="half" /> : null}
    </>
  );
}

function NavList({ p }: { p: OpsShellProps }) {
  if (p.pending) return <NavPending p={p} />;
  const badgeOf = (k: OpsNavItem["key"]) =>
    k === "support" ? p.badges?.support : k === "billing" ? p.badges?.billing : undefined;
  return (
    <>
      <div className="k-op-gap" />
      {OPS_NAV.filter((it) => shows(p, it.key)).map((it) => (
        <NavItem
          key={it.key}
          it={it}
          href={p.hrefs?.[it.key] ?? it.href}
          current={it.screens.includes(p.screen)}
          badge={badgeOf(it.key)}
        />
      ))}
      <div className="k-nav-fill" />
      {shows(p, "team") ? (
        <NavItem
          it={OPS_TEAM_NAV}
          href={p.hrefs?.team ?? OPS_TEAM_NAV.href}
          current={OPS_TEAM_NAV.screens.includes(p.screen)}
        />
      ) : null}
      <p className="k-nav-label k-op-note">{NOTE}</p>
    </>
  );
}

function Brand() {
  return (
    <div className="k-nav-top">
      <KanameSymbol size={24} />
      <b className="k-nav-label k-op-brand">Kaname</b>
      <span className="k-nav-label k-op-tag">運営</span>
    </div>
  );
}

export function OpsShell(p: OpsShellProps) {
  const [drawer, setDrawer] = useState(p.drawerOpen === true);
  // 運営の外枠は layout に在り、移っても描き直されない（K-1340）。道が変わったら引き出しを閉じる（戻る・進むでも）。
  //   前の道を状態で持ち、描く間に比べて閉じる（効果で閉じると一度開いたまま描かれる）
  const path = usePathname();
  const mainRef = useRef<HTMLElement>(null);
  useMainScroll(mainRef, path);
  const [drawerPath, setDrawerPath] = useState(path);
  if (drawerPath !== path) {
    setDrawerPath(path);
    setDrawer(false);
  }
  // 引き出しの中の行き先を押したら閉じる（いまと同じ道を押して道が変わらないときも閉じる）
  const closeOnLink = (e: MouseEvent<HTMLElement>) => {
    if (e.target instanceof Element && e.target.closest("a[href]")) setDrawer(false);
  };
  return (
    <div className="k-root k-shell k-op-shell">
      <a className="k-skip" href="#k-main">
        本文へ
      </a>
      <nav aria-label="運営のメニュー" className="k-nav">
        <Brand />
        <NavList p={p} />
      </nav>
      {drawer ? (
        <>
          <div className="k-op-scrim" aria-hidden="true" onClick={() => setDrawer(false)} />
          <nav id="k-op-drawer" aria-label="運営のメニュー（引き出し）" className="k-op-drawer" onClick={closeOnLink}>
            <div className="k-op-drawer-head">
              <Brand />
              <button
                type="button"
                className="k-icon-btn"
                aria-label="メニューを閉じる"
                onClick={() => setDrawer(false)}
              >
                <X size={18} aria-hidden="true" />
              </button>
            </div>
            <NavList p={p} />
          </nav>
        </>
      ) : null}
      <div className="k-body k-op-shell-body">
        {p.banner ? <div className="k-op-banner">{p.banner}</div> : null}
        <header className="k-bar">
          <button
            type="button"
            className="k-icon-btn k-op-menu-btn"
            aria-label="メニューを開く"
            aria-expanded={drawer}
            aria-controls="k-op-drawer"
            onClick={() => setDrawer(true)}
          >
            <MenuIcon size={18} aria-hidden="true" />
          </button>
          <KanameSymbol size={24} className="k-bar-ws" />
          <span className="k-bar-ws-name">Kaname 運営</span>
          <nav aria-label="いまの場所" className="k-crumbs">
            <ol>
              {p.crumbs.map((c, i) => (
                <li key={`${c.label}-${i}`}>
                  {i > 0 ? (
                    <span className="k-crumb-sep" aria-hidden="true">
                      ›
                    </span>
                  ) : null}
                  {c.href && i < p.crumbs.length - 1 ? (
                    <Link href={routeOf(c.href)}>{c.label}</Link>
                  ) : (
                    <span aria-current={i === p.crumbs.length - 1 ? "page" : undefined}>{c.label}</span>
                  )}
                </li>
              ))}
            </ol>
          </nav>
          <div className="k-bar-tools">
            <BarSearch onSearch={p.onSearch} />
            <BarBell notices={p.notices} href={p.noticesHref} />
            <BarMe operator={p.operator} onSignOut={p.onSignOut} theme={p.theme} />
          </div>
        </header>
        <div className="k-work k-op-shell-work">
          <main ref={mainRef} id="k-main" className="k-main k-op-shell-main" tabIndex={-1}>
            {p.children}
          </main>
        </div>
      </div>
    </div>
  );
}
