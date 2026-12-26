"use client";
// 外枠（K-25・キャンバスの左のバー・上の帯・右のパネル・スマホの下のタブ）。新しい画面は全部この中に置く
//   中身（どのまとまりを出すか・行き先）は nav-model.ts（flow.json の生成物）。数・名前・グループは呼ぶ側が API から渡す
//   幅：1024 以上は左のバー 216（畳むと 56）／768〜1023 は 56 のレール／767 以下は左のバーを出さず下のタブ（D-072）
//   右のパネル（自分の AI）は 1180 以上で既定で開く（本文 720 を保てるときだけ・D-070）。開閉は自分で替えられ、次も同じ
//   キャンバスに在る物は機能がまだでも出す（D-145.9）：作っていない項目・探す欄・知らせの鈴は、正本の「使えない状態」の薄さで押せない形にする。
//   目に見える「準備中」の字は出さない（指を置くと title で読める・D-144.1）。帯の題は見出しにしない（1 画面の h1 は本文の 1 つ・K-138）
//   使えない項目は role と aria-disabled と tabIndex で読み上げとキーボードに伝える（Enter でも動かない）
//   767 以下にも上の帯を出す（高さ 48・D-147）：左に会社の印と名前、右に 探す（虫眼鏡を押すと帯の幅いっぱいに開く）・知らせの鈴・自分のメニュー。
//   いまの場所と帯の題は出さない（題は本文の h1）。鈴は帯の 1 つだけで、本文の見出しの右には置かない。下のタブの「メニュー」の引き出しに自分のメニューは無い
import { NavSkel, SkelBar } from "./skeleton";
import { Menu as M } from "@base-ui/react/menu";
import Link from "next/link";
import {
  Bell,
  CircleUser,
  Inbox,
  LifeBuoy,
  PanelLeft,
  PanelRight,
  Search,
  Star,
  X,
  type LucideIcon,
} from "lucide-react";
import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactElement,
  type ReactNode,
} from "react";
import { usePathname } from "next/navigation";
import { BUILT_ROUTES } from "@/lib/built-routes";
import type { RoleId } from "@/lib/nav";
import type { Theme } from "@/lib/theme";
import { KanameLogo } from "./brand";
import type { ColorKey } from "./color-of";
import { GroupMark } from "./color-tag";
import { useMainScroll } from "./main-scroll";
import { GroupMenu } from "./group-menu";
import { EMPTY_NAV, navFor, type NavItem } from "./nav-model";
import { routeOf } from "./route-of";
import { ThemeSwitch } from "./theme";
import { CompanyMark } from "./company-mark";
import { personTone } from "./tone";
import "@/features/F7/overview/tones.css";

/** キャンバス（Main・MobileList）の絵の線をそのまま描く（flow の icon の名前と同じ鍵・K-138） */
const CANVAS_ICON: Record<string, ReactNode> = {
  list: <path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01" />,
  check: <path d="M20 6 9 17l-5-5" />,
  bot: (
    <>
      <path d="M12 8V4H8" />
      <rect width="16" height="12" x="4" y="8" rx="2" />
      <path d="M2 14h2M20 14h2M15 13v2M9 13v2" />
    </>
  ),
  book: <path d="M4 19.5V5a2 2 0 0 1 2-2h14v16H6.5a2.5 2.5 0 0 0 0 5H20" />,
  briefcase: (
    <>
      <rect x="3" y="7" width="18" height="13" rx="2" />
      <path d="M9 7V5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2" />
    </>
  ),
  building: <path d="M3 21h18M5 21V7l7-4 7 4v14M9 21v-6h6v6" />,
  menu: <path d="M4 6h16M4 12h16M4 18h16" />,
};
/** キャンバスに絵が無い項目（運営・クライアントの場所・自分のメニュー）は部品の絵 */
const OTHER_ICON: Record<string, LucideIcon> = { "circle-user": CircleUser, inbox: Inbox, "life-buoy": LifeBuoy };
const Icon = ({ name, size = 16 }: { name: string; size?: number }) => {
  const lines = CANVAS_ICON[name];
  if (lines)
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={2}
        aria-hidden="true"
      >
        {lines}
      </svg>
    );
  const C = OTHER_ICON[name] ?? CircleUser;
  return <C size={size} aria-hidden="true" strokeWidth={2} />;
};

/** 幅が問い合わせに合うか */
function useMedia(query: string): boolean {
  const [hit, setHit] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia(query);
    const on = () => setHit(mq.matches);
    on();
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, [query]);
  return hit;
}
/** 767 以下か（スマホの帯の形にする幅：探すは虫眼鏡のボタンから開く） */
const useNarrow = (): boolean => useMedia("(max-width: 767px)");
/** 1023 以下か（左のバーがレールになる幅） */
const useRail = (): boolean => useMedia("(max-width: 1023px)");

interface BellProps {
  notices?: number | undefined;
  onNotices?: (() => void) | undefined;
  /** 知らせの箱が開いているか（あれば aria-expanded と aria-haspopup を付ける・K-599） */
  expanded?: boolean | undefined;
}

/** ベルの数の上限：これを超えたら「99+」（読み上げは「99 件以上」・K-466） */
const BELL_MAX = 99;

function BellButton({ notices, onNotices, expanded }: BellProps) {
  const over = (notices ?? 0) > BELL_MAX;
  const shown = notices ? (over ? "99+" : String(notices)) : null;
  const label = notices ? (over ? "お知らせ（99 件以上）" : `お知らせ（${notices} 件）`) : "お知らせ";
  return (
    <button
      type="button"
      className="k-icon-btn k-bell"
      aria-label={label}
      {...(expanded !== undefined ? { "aria-expanded": expanded, "aria-haspopup": "dialog" as const } : {})}
      aria-disabled={onNotices ? undefined : true}
      title={onNotices ? undefined : "お知らせ（準備中）"}
      onClick={onNotices}
    >
      <Bell size={18} aria-hidden="true" />
      {shown ? <b aria-hidden="true">{shown}</b> : null}
    </button>
  );
}

export interface Crumb {
  label: string;
  /** 親の行き先。押せない形の親は作らない（K-1910：設定の親は crumb-parents.ts の 2 つ） */
  href?: string;
}
export interface Group {
  code: string;
  name: string;
  count?: number;
  href: string;
  /** 押しても行き先がまだ効かない（絞り込みができるまでグレーで押せない・D-145.18） */
  pending?: boolean;
  /** 行の「…」を出す（K-1914）。渡さない外枠には出さない */
  menu?: boolean;
  /** このグループにチケットを作る道（書けるグループだけ・K-1914） */
  createHref?: string;
  /** 自分のお気に入りに入っているか（K-1918）。渡した外枠だけ「…」にお気に入りを出し、入っている行に印を付ける */
  favorite?: boolean;
  /** お気に入りに入れる・外すを押した時（K-1918） */
  onFavorite?: (next: boolean) => void;
  /** グループの色の鍵（colorOf(グループの参照) の答え・K-1626） */
  tone: ColorKey;
}
export interface ShellProps {
  /** 外枠の答えをまだ持っていない読み込み中（R13・K-1402）。会社名が無ければ会社名の所に、役が無ければ項目の所に棒を出す（まっさらにしない）。
   *  PC の印の所は役の有無によらず棒（この PC に残した値で描く間も PC の状態は答えまで分からない） */
  pending?: boolean;
  /** 役。分からないあいだ（読み中・ログインが切れた）は渡さない：役の項目を 1 つも出さない */
  role?: RoleId;
  /** いま見ている画面（flow の screen id） */
  screen: string;
  crumbs: Crumb[];
  /** logoUrl：会社のロゴの画像（あれば印は字でなく画像・K-1690） */
  workspace: { name: string; initial: string; logoUrl?: string };
  member: { name: string; initial: string; id?: string };
  groups?: Group[];
  badges?: Partial<Record<string, number>>;
  notices?: number;
  bridgeConnected: boolean;
  theme: Theme;
  /** 右のパネル（自分の AI）の中身。無ければパネルを出さない（会話の画面そのものなど） */
  panel?: ReactNode;
  /** 作るボタン（左のメニューと下のタブの＋）。無ければ作るボタンを出さない（書けるグループが無い人） */
  onCreate?: () => void;
  /** 探す。無ければ探す欄を使えない形（グレー・打てない）で出す */
  onSearch?: (q: string) => void;
  /** 知らせを開く。無ければ鈴を使えない形（グレー・押しても何も開かない）で出す */
  onNotices?: () => void;
  /** 知らせの箱が開いているか（渡せば鈴に aria-expanded・aria-haspopup="dialog"・K-599） */
  bellExpanded?: boolean;
  /** 左のメニューと引き出しの、グループの行の全部の下に置く物（保存した条件・K-599）。無ければ何も置かない */
  belowGroups?: ReactNode;
  /** 探す欄に入ったとき（広い幅は焦点・⌘K、スマホは虫眼鏡で欄が開いたとき・K-599） */
  onSearchOpen?: () => void;
  /** 探す欄に打つたび（K-599） */
  onSearchInput?: (q: string) => void;
  /** スマホの探す欄を閉じたとき（× と Esc・K-599） */
  onSearchClose?: () => void;
  /** 探す欄のキー（変換中でないときだけ。↑↓・Enter・Esc を箱が受ける・K-599） */
  onSearchKeyDown?: (e: ReactKeyboardEvent<HTMLInputElement>) => void;
  /** スマホで最初から探す欄を開いた形にする（下絵用・K-599） */
  defaultSearching?: boolean;
  onSignOut?: () => void;
  /** 自分のメニューの箱の中身（K-844）。渡されたら今の「名前・項目・見た目・ログアウト」の代わりにこれを出す（引き金・開き方・閉じ方・置き場は今のまま） */
  meMenu?: ReactNode;
  /** ワークスペースの切り替えの箱の中身（K-844）。渡されたら会社の ▾ を押せる引き金「ワークスペースを切り替える」にし、開いた箱にこれを出す。
   *  左のバーが畳まれた幅（1023 以下・畳んだとき）は会社の印が、767 以下は上の帯の会社の印が引き金になる（▾ が見えない幅でも切り替えられる） */
  orgMenu?: ReactNode;
  /** 試験・見本で「作った画面」の一覧を替える */
  built?: readonly string[];
  /** 画面が左のバーを 56 に畳ませる（チケットの一覧で横に詳細を開いた 1024〜1279・D-128.14）。本人の好み（k-shell-nav）は書き換えない */
  railed?: boolean;
  children: ReactNode;
}

const PANEL_KEY = "k-shell-panel";
const NAV_KEY = "k-shell-nav";
const readPref = (k: string): boolean | null => {
  try {
    const v = window.localStorage.getItem(k);
    return v === null ? null : v === "1";
  } catch {
    return null;
  }
};
const writePref = (k: string, v: boolean) => {
  try {
    window.localStorage.setItem(k, v ? "1" : "0");
  } catch {
    /* 残せない環境（非公開の窓など）でも動く */
  }
};

function NavLink({ it, compact }: { it: NavItem; compact?: boolean }) {
  const body = (
    <>
      <Icon name={it.icon} size={compact ? 20 : 16} />
      <span className="k-nav-label">{compact ? (it.tab ?? it.label) : it.label}</span>
      {it.badge ? (
        <b className="k-nav-badge" aria-label={`${it.badge} 件`}>
          {it.badge}
        </b>
      ) : null}
    </>
  );
  if (it.pending)
    return (
      <span
        className="k-nav-item"
        data-compact={compact || undefined}
        role="link"
        aria-disabled="true"
        tabIndex={0}
        title={`${it.label}（準備中）`}
      >
        {body}
      </span>
    );
  return (
    <Link
      className="k-nav-item"
      data-compact={compact || undefined}
      href={routeOf(it.href)}
      title={it.label}
      aria-current={it.current ? "page" : undefined}
    >
      {body}
    </Link>
  );
}

/** 差し込まれた箱の中身を出す入れ物（K-844）。menu の役は中身の箱が 1 つだけ持つので、外枠の箱は役を持たない。
 *  押せる項目（role="menuitem" で aria-disabled でない物）を押したら閉じる（closeOnItem） */
function SlotMenu({
  trigger,
  face,
  label,
  closeOnItem,
  children,
}: {
  /** 引き金の要素（button か、印のままの span） */
  trigger: ReactElement;
  /** 引き金の中に描く物 */
  face: ReactNode;
  label: string;
  closeOnItem?: boolean;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  // 外枠は道が替わっても残る（K-1341）。押す・戻る・進むのどれで移っても箱を閉じる（描きの中で合わせる）
  const path = usePathname();
  const [openedAt, setOpenedAt] = useState(path);
  if (openedAt !== path) {
    setOpenedAt(path);
    setOpen(false);
  }
  return (
    <M.Root open={open} onOpenChange={setOpen}>
      <M.Trigger render={trigger} nativeButton={trigger.type === "button"} aria-label={label}>
        {face}
      </M.Trigger>
      <M.Portal>
        {/* 中身（自分のメニュー・会社の切り替え）は字の幅で広がる。端で揃え直すと画面を越えることがあるので、揃えはそのままずらして収める（K844-UI-016） */}
        <M.Positioner
          className="k-popup-layer"
          sideOffset={6}
          align="start"
          collisionAvoidance={{ side: "flip", align: "shift", fallbackAxisSide: "none" }}
        >
          <M.Popup
            role="presentation"
            aria-labelledby={undefined}
            onClick={(e) => {
              if (!closeOnItem) return;
              const hit = (e.target as Element).closest('[role="menuitem"]');
              if (hit && hit.getAttribute("aria-disabled") !== "true") setOpen(false);
            }}
          >
            {children}
          </M.Popup>
        </M.Positioner>
      </M.Portal>
    </M.Root>
  );
}

function MeMenu({
  me,
  member,
  theme,
  onSignOut,
  slot,
}: {
  me: NavItem[];
  member: { name: string; initial: string; id?: string };
  theme: Theme;
  onSignOut?: (() => void) | undefined;
  slot?: ReactNode;
}) {
  const path = usePathname();
  const face = (
    <>
      <span className="k-avatar" aria-hidden="true" data-f7-tone={member.id ? personTone(member.id) : undefined}>
        {member.initial}
      </span>
      ▾
    </>
  );
  if (slot !== undefined)
    return (
      <SlotMenu trigger={<button type="button" className="k-me" />} face={face} label="自分のメニュー" closeOnItem>
        {slot}
      </SlotMenu>
    );
  return (
    // 開き閉じを持たない既定の箱：道が替わったら作り直して閉じる（K-1341）
    <M.Root key={path}>
      <M.Trigger className="k-me" aria-label="自分のメニュー">
        {face}
      </M.Trigger>
      <M.Portal>
        <M.Positioner className="k-popup-layer" sideOffset={6} align="end">
          <M.Popup className="k-select-popup k-menu">
            <div className="k-menu-head">{member.name}</div>
            {me.map((it) =>
              it.pending ? (
                <M.Item key={it.key} className="k-select-item" disabled title={`${it.label}（準備中）`}>
                  {it.label}
                </M.Item>
              ) : (
                <M.Item key={it.key} className="k-select-item" render={<Link href={routeOf(it.href)} />}>
                  {it.label}
                </M.Item>
              ),
            )}
            <div className="k-menu-theme">
              <ThemeSwitch initial={theme} />
            </div>
            {onSignOut ? (
              <M.Item className="k-select-item" onClick={onSignOut}>
                ログアウト
              </M.Item>
            ) : null}
          </M.Popup>
        </M.Positioner>
      </M.Portal>
    </M.Root>
  );
}

const ORG_LABEL = "ワークスペースを切り替える";

/** 押せない小さな印（★・会社の切り替え ▾）。読み上げは「使えないボタン」・Tab で止まる・押しても何もしない */
const Inert = ({ className, label, children }: { className: string; label: string; children: ReactNode }) => (
  <span className={className} role="button" aria-disabled="true" tabIndex={0} aria-label={label} title={label}>
    {children}
  </span>
);

export function Shell(p: ShellProps) {
  const narrow = useNarrow();
  const rail = useRail();
  const nav = p.role
    ? navFor(p.role, {
        screen: p.screen,
        memberName: p.member.name,
        ...(p.badges ? { badges: p.badges } : {}),
        built: p.built ?? BUILT_ROUTES,
      })
    : EMPTY_NAV;
  const searchBox = useRef<HTMLInputElement>(null);
  const searchOpen = useRef<HTMLButtonElement>(null);
  const [railed, setRailed] = useState(false);
  const [panelOpen, setPanelOpen] = useState(true);
  const [sheet, setSheet] = useState(false);
  // スマホの帯：探すの虫眼鏡を押すと、帯の幅いっぱいに探す欄が開く
  const [searching, setSearching] = useState(p.defaultSearching === true);
  // 外枠は道が替わっても残る（根の ShellHost・K-1341）。開いて移る物（狭い幅の引き出し・帯の探す欄）は、項目ごとでなく
  //   ここ 1 か所で、どの移り方でも道が替わったら閉じる（描きの中で合わせる）。左のバーの畳み・右のパネルは残すのが狙いなので触らない
  const path = usePathname();
  const mainRef = useRef<HTMLElement>(null);
  useMainScroll(mainRef, path);
  const [openedAt, setOpenedAt] = useState(path);
  if (openedAt !== path) {
    setOpenedAt(path);
    setSheet(false);
    setSearching(false);
  }
  // 探す箱（F7）は呼ぶ側の状態なので、替わった後の効果で閉じる（描く中で親の状態を変えない）。最初の描きでは呼ばない
  const closeSearchSlot = useRef(p.onSearchClose);
  closeSearchSlot.current = p.onSearchClose;
  const firstPath = useRef(path);
  useEffect(() => {
    if (firstPath.current === path) return;
    firstPath.current = path;
    closeSearchSlot.current?.();
  }, [path]);
  useEffect(() => {
    setRailed(readPref(NAV_KEY) ?? false);
    setPanelOpen(readPref(PANEL_KEY) ?? window.matchMedia("(min-width: 1180px)").matches);
  }, []);
  const canSearch = Boolean(p.onSearch);
  // スマホの帯の探す欄を開く：欄は開くまで描かれないので、開いた後の描き直しを待って焦点を入れる
  const openSearch = () => {
    setSearching(true);
    p.onSearchOpen?.();
    requestAnimationFrame(() => searchBox.current?.focus());
  };
  // 閉じる（× と Esc）：欄も × も消えるので、焦点を虫眼鏡のボタンへ戻す（焦点を見失わせない）
  const closeSearch = () => {
    setSearching(false);
    p.onSearchClose?.();
    requestAnimationFrame(() => searchOpen.current?.focus());
  };
  // ⌘K（Ctrl+K）で探す欄へ。スマホの帯では欄を開いてから焦点を入れる。探すが使えないあいだは何もしない
  useEffect(() => {
    if (!canSearch) return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        if (narrow) openSearch();
        else searchBox.current?.focus(); // 広い幅は欄の焦点（onFocus）で onSearchOpen を呼ぶ
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [canSearch, narrow]);
  const toggleNav = () => {
    setRailed((v) => (writePref(NAV_KEY, !v), !v));
  };
  // 画面が畳ませている間は、本人の好みに関わらず畳む（好みはそのまま残し、外れたら戻る）
  const isRailed = railed || p.railed === true;
  const togglePanel = () => {
    setPanelOpen((v) => (writePref(PANEL_KEY, !v), !v));
  };
  const search = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const q = String(new FormData(e.currentTarget).get("q") ?? "").trim();
    if (q) p.onSearch?.(q);
  };
  const title = p.crumbs.at(-1)?.label ?? "";
  // 会社の ▾ が見えない幅（左のバーが畳まれている）では、左のバーの会社の印を切り替えの引き金にする
  const markSwitches = isRailed || (rail && !narrow);

  const mark = <CompanyMark initial={p.workspace.initial} logoUrl={p.workspace.logoUrl} />;
  const sidebar = (inSheet: boolean) => (
    <>
      <div className="k-nav-top">
        {p.orgMenu !== undefined && !inSheet && markSwitches ? (
          <SlotMenu trigger={<span className="k-ws-mark" />} face={mark} label={ORG_LABEL}>
            {p.orgMenu}
          </SlotMenu>
        ) : (
          <span className="k-ws-mark" aria-hidden="true">
            {mark}
          </span>
        )}
        <b className="k-nav-label k-ws-name">
          {/* 名前だけを … で切る（▾ は切らない。長い会社名で ▾ が隠れ、押せなくなっていた・K844-UI-012） */}
          <span className="k-ws-name-t">
            {p.pending && !p.workspace.name ? <SkelBar w="short" /> : p.workspace.name}
          </span>
          {p.workspace.name ? " " : ""}
          {p.orgMenu !== undefined && (inSheet || !markSwitches) ? (
            <SlotMenu trigger={<button type="button" className="k-ws-switch" />} face="▾" label={ORG_LABEL}>
              {p.orgMenu}
            </SlotMenu>
          ) : (
            <Inert className="k-ws-switch" label="会社を切り替える（準備中）">
              ▾
            </Inert>
          )}
        </b>
        {inSheet ? null : (
          <button
            type="button"
            className="k-icon-btn k-nav-toggle"
            aria-label={isRailed ? "メニューを開く" : "メニューを畳む"}
            aria-expanded={!isRailed}
            disabled={p.railed === true}
            onClick={toggleNav}
          >
            <PanelLeft size={16} aria-hidden="true" />
          </button>
        )}
      </div>
      {p.onCreate ? (
        <button type="button" className="k-nav-create" onClick={p.onCreate} title="チケットを作る">
          <span aria-hidden="true">＋</span>
          <span className="k-nav-label">チケットを作る</span>
        </button>
      ) : null}
      {nav.main.map((it) => (
        <NavLink key={it.key} it={it} />
      ))}
      {p.pending && !p.role ? (
        <>
          {(["half", "wide", "half", "half", "wide"] as const).map((w, i) => (
            <NavSkel key={i} w={w} />
          ))}
          <div className="k-nav-label k-nav-sec">
            <SkelBar w="chip" />
          </div>
          {(["half", "wide", "half"] as const).map((w, i) => (
            <NavSkel key={`g${i}`} w={w} />
          ))}
        </>
      ) : null}
      {p.groups?.length ? (
        <>
          <div className="k-nav-label k-nav-sec">グループ</div>
          {p.groups.map((g) => {
            const body = (
              <>
                <GroupMark color={g.tone} className="k-group-mark">
                  {g.code}
                </GroupMark>
                <span className="k-nav-label">{g.name}</span>
                {g.favorite ? (
                  <Star className="k-nav-fav" size={12} fill="currentColor" role="img" aria-label="お気に入り" />
                ) : null}
                {g.count !== undefined ? <span className="k-nav-label k-nav-count">{g.count}</span> : null}
              </>
            );
            const line = g.pending ? (
              <span
                key={g.href}
                className="k-nav-item"
                data-group={g.name}
                role="link"
                aria-disabled="true"
                tabIndex={0}
                title={`${g.name}（準備中）`}
              >
                {body}
              </span>
            ) : (
              <Link key={g.href} className="k-nav-item" data-group={g.name} href={routeOf(g.href)} title={g.name}>
                {body}
              </Link>
            );
            return g.menu ? (
              <div key={g.href} className="k-nav-grow">
                {line}
                <GroupMenu
                  name={g.name}
                  group={{
                    href: g.href,
                    pending: g.pending,
                    createHref: g.createHref,
                    favorite: g.onFavorite ? g.favorite === true : undefined,
                  }}
                  onFavorite={g.onFavorite}
                />
              </div>
            ) : (
              line
            );
          })}
        </>
      ) : null}
      {p.belowGroups ?? null}
      <div className="k-nav-fill" />
      {nav.bottom.map((it) => (
        <NavLink key={it.key} it={it} />
      ))}
      {p.pending ? (
        <NavSkel w="wide" />
      ) : (
        <div
          className="k-pc"
          data-on={p.bridgeConnected || undefined}
          title={p.bridgeConnected ? "PC つながっている" : "PC をつないでいない"}
        >
          <span className="k-pc-dot" aria-hidden="true" />
          <span className="k-nav-label">{p.bridgeConnected ? "PC つながっている" : "PC をつないでいない"}</span>
        </div>
      )}
      <span className="k-nav-brand" aria-hidden="true">
        <KanameLogo />
      </span>
    </>
  );

  return (
    <div
      className="k-root k-shell"
      data-railed={isRailed || undefined}
      data-self-railed={(railed && p.railed !== true) || undefined}
      data-panel={(p.panel && panelOpen) || undefined}
    >
      <a className="k-skip" href="#k-main">
        本文へ
      </a>
      <nav aria-label="メニュー" className="k-nav">
        {sidebar(false)}
      </nav>
      <div className="k-body">
        <header className="k-bar" data-searching={searching || undefined}>
          {p.orgMenu !== undefined && narrow ? (
            <SlotMenu trigger={<span className="k-ws-mark k-bar-ws" />} face={mark} label={ORG_LABEL}>
              {p.orgMenu}
            </SlotMenu>
          ) : (
            <span className="k-ws-mark k-bar-ws" aria-hidden="true">
              {mark}
            </span>
          )}
          {/* スマホの帯の左：会社の名前（画面の名前は本文の見出しにあるので重ねない） */}
          <span className="k-bar-ws-name">{p.workspace.name}</span>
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
          <b className="k-bar-title">{title}</b>
          <div className="k-bar-tools">
            {narrow ? (
              <button
                ref={searchOpen}
                type="button"
                className="k-icon-btn k-bar-search-open"
                aria-label={canSearch ? "探す" : "探す（準備中）"}
                aria-disabled={canSearch ? undefined : true}
                title={canSearch ? undefined : "探す（準備中）"}
                onClick={() => {
                  if (canSearch) openSearch();
                }}
              >
                <Search size={18} aria-hidden="true" />
              </button>
            ) : null}
            <form role="search" className="k-search" data-disabled={canSearch ? undefined : true} onSubmit={search}>
              <label>
                <Search size={14} aria-hidden="true" />
                <span className="sr-only">探す</span>
                <input
                  ref={searchBox}
                  type="search"
                  name="q"
                  placeholder="チケット・ナレッジ・決定を探す"
                  disabled={!canSearch}
                  aria-disabled={canSearch ? undefined : true}
                  onChange={p.onSearchInput ? (e) => p.onSearchInput?.(e.currentTarget.value) : undefined}
                  onFocus={p.onSearchOpen && !narrow ? () => p.onSearchOpen?.() : undefined}
                  onKeyDown={(e) => {
                    // スマホの帯で開いた欄は Esc でも閉じる（広い幅の欄は開け閉めが無いので何もしない）。
                    //   変換中（日本語を打っている途中）の Esc は変換をやめるためのキーなので閉じない（Safari は keyCode 229 で届く）
                    if (e.nativeEvent.isComposing || e.keyCode === 229) return;
                    p.onSearchKeyDown?.(e);
                    if (e.defaultPrevented) return;
                    if (e.key === "Escape" && searching) {
                      e.preventDefault();
                      closeSearch();
                    }
                  }}
                />
                <span className="k-search-key" aria-hidden="true">
                  ⌘K
                </span>
              </label>
              {narrow ? (
                <button type="button" className="k-icon-btn" aria-label="探すを閉じる" onClick={closeSearch}>
                  <X size={18} aria-hidden="true" />
                </button>
              ) : null}
            </form>
            <BellButton notices={p.notices} onNotices={p.onNotices} expanded={p.bellExpanded} />
            <MeMenu me={nav.me} member={p.member} theme={p.theme} onSignOut={p.onSignOut} slot={p.meMenu} />
            {p.panel ? (
              <button
                type="button"
                className="k-icon-btn k-panel-toggle"
                aria-label={panelOpen ? "自分の AI のパネルを閉じる" : "自分の AI のパネルを開く"}
                aria-expanded={panelOpen}
                aria-controls="k-panel"
                onClick={togglePanel}
              >
                <PanelRight size={16} aria-hidden="true" />
              </button>
            ) : null}
          </div>
        </header>
        <div className="k-work">
          <main ref={mainRef} id="k-main" className="k-main" tabIndex={-1}>
            {p.children}
          </main>
          {p.panel ? (
            <aside id="k-panel" aria-label="自分の AI" className="k-panel" hidden={!panelOpen}>
              {p.panel}
            </aside>
          ) : null}
        </div>
      </div>
      <nav aria-label="下のタブ" className="k-tabs">
        {nav.tabs.slice(0, 2).map((it) => (
          <NavLink key={it.key} it={it} compact />
        ))}
        {p.onCreate ? (
          <button type="button" className="k-tab-create" aria-label="チケットを作る" onClick={p.onCreate}>
            <span className="k-tab-plus">＋</span>
          </button>
        ) : null}
        {nav.tabs.slice(2).map((it) => (
          <NavLink key={it.key} it={it} compact />
        ))}
        <button
          type="button"
          className="k-nav-item"
          data-compact
          aria-expanded={sheet}
          aria-controls="k-sheet"
          onClick={() => setSheet((v) => !v)}
        >
          <Icon name="menu" size={20} />
          <span className="k-nav-label">メニュー</span>
        </button>
      </nav>
      {sheet ? (
        <nav
          id="k-sheet"
          aria-label="メニュー（全部）"
          className="k-sheet"
          onClick={(e) => {
            // 中の行き先を押したら、道が同じでも閉じる（運営の引き出し K-1340 と同じ閉じ方）
            if ((e.target as Element).closest("a[href]")) setSheet(false);
          }}
        >
          {sidebar(true)}
        </nav>
      ) : null}
    </div>
  );
}
