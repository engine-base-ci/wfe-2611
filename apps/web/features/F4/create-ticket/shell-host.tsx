"use client";
// 社内の外枠の置き場（K-1341）。根の layout が 1 か所で ShellHost を置き、道の表（shell-frames.ts）に在る道では外枠（TicketShell）をここで描く。
//   頁が替わっても外枠の要素は残し、中身（children）だけを替える（左のメニューの開いたグループ・右のパネルを作り直さない）。
//   外枠の口 getShell は TicketShell の中の 1 本のまま（1 画面 1 回・移っても読み直さない・D-151.7）。
//   頁は ShellFrame で「上の帯のいまの場所・数・作るボタン・PC の状態・畳むか」を伝えるだけ。screen は道の表が決める。
//   頁が伝える前（組み立てた頁・最初の描き）は、上の帯のいまの場所を画面の名前 1 つで出す。
//   NoShell：頁が「この道では外枠なし」を伝える（/mfa-setup の 2 段階を付けさせる形）。記録は道ごとに持ち、道を離れるまで残す。
//   useShellBack：今の道の「外枠なし」の記録を消して外枠を戻す（根のエラーの画面の［もう一度］だけが使う）。NoShell が外れても記録は消さない
//   （エラーの画面は外枠なしに替わる時の作り直しで一度外れるので、外れたら消すと「あり → 落ちる → なし → あり…」を繰り返す）
//   表に無い道では外枠を描かず children だけを返す（頁の部品が今までどおり自分で描く・二重にしない）。役は見ない。
import {
  createContext,
  useCallback,
  useContext,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { usePathname } from "next/navigation";
import { WEB_ENV } from "@/lib/env";
import { NAV, type ScreenId } from "@/lib/nav";
import { useScrollTop } from "@/lib/scroll-top";
import { frameOf, type ShellScreen } from "./shell-frames";
import { TicketShell, type TicketShellProps } from "./ticket-shell";

/** 頁が外枠に伝える値（screen と children は伝えない：screen は道の表が決める） */
type Reported = Omit<TicketShellProps, "screen" | "children" | "onCreate"> & { hasCreate: boolean };
interface Report {
  path: string;
  value: Reported;
}
interface HostApi {
  /** 今の道を受け持っているときの今いる項目（受け持っていなければ null） */
  screen: ShellScreen | null;
  path: string;
  report: (r: Report | null, path: string) => void;
  setCreate: (fn: (() => void) | undefined) => void;
  markBare: (path: string) => void;
  clearBare: (path: string) => void;
}

const HostContext = createContext<HostApi | null>(null);

const sameReported = (a: Reported, b: Reported): boolean => JSON.stringify(a) === JSON.stringify(b);

/** 頁が伝える前の上の帯：画面の名前 1 つ */
const firstCrumbs = (screen: ShellScreen): TicketShellProps["crumbs"] => [
  { label: NAV.screens[screen as ScreenId]?.name ?? "" },
];

export function ShellHost({ children }: { children: ReactNode }) {
  const pathname = usePathname() ?? "/";
  const frame = frameOf(pathname);
  useScrollTop(pathname);
  const [report, setReport] = useState<Report | null>(null);
  // 外枠なしと記録された道（道が替わったら消す。NoShell が外れても消さない）
  const [bare, setBare] = useState<{ seen: string; path: string | null }>({ seen: pathname, path: null });
  if (bare.seen !== pathname) setBare({ seen: pathname, path: null });
  const createRef = useRef<(() => void) | undefined>(undefined);

  const reportFn = useCallback((r: Report | null, path: string) => {
    setReport((cur) => {
      if (r === null) return cur?.path === path ? null : cur;
      if (cur && cur.path === r.path && sameReported(cur.value, r.value)) return cur;
      return r;
    });
  }, []);
  const setCreate = useCallback((fn: (() => void) | undefined) => {
    createRef.current = fn;
  }, []);
  const markBare = useCallback((path: string) => {
    setBare((cur) => (cur.path === path && cur.seen === path ? cur : { seen: path, path }));
  }, []);
  const clearBare = useCallback((path: string) => {
    setBare((cur) => (cur.path === path ? { seen: cur.seen, path: null } : cur));
  }, []);
  const api = useMemo<HostApi>(
    () => ({ screen: frame, path: pathname, report: reportFn, setCreate, markBare, clearBare }),
    [frame, pathname, reportFn, setCreate, markBare, clearBare],
  );
  const onCreate = useCallback(() => createRef.current?.(), []);

  if (!frame || bare.path === pathname) return <HostContext.Provider value={api}>{children}</HostContext.Provider>;
  const value = report?.path === pathname ? report.value : null;
  return (
    <HostContext.Provider value={api}>
      <TicketShell
        screen={frame}
        crumbs={value?.crumbs ?? firstCrumbs(frame)}
        {...(value?.counts ? { counts: value.counts } : {})}
        {...(value && value.bridgeConnected !== undefined ? { bridgeConnected: value.bridgeConnected } : {})}
        {...(value?.railed ? { railed: value.railed } : {})}
        {...(value?.hasCreate ? { onCreate } : {})}
      >
        {children}
      </TicketShell>
    </HostContext.Provider>
  );
}

/** 頁の部品が <TicketShell> の代わりに使う。置き場が今の道を受け持っていれば値を伝えて中身だけを描き、受け持っていなければ自分で外枠を描く */
export function ShellFrame(props: TicketShellProps) {
  const host = useContext(HostContext);
  const owned = host !== null && host.screen !== null;
  const { screen, children, onCreate, crumbs, counts, bridgeConnected, railed } = props;
  const path = host?.path ?? "";
  const report = host?.report;
  const setCreate = host?.setCreate;
  useLayoutEffect(() => {
    if (!owned || !setCreate) return;
    setCreate(onCreate);
  });
  useLayoutEffect(() => {
    if (!owned || !report) return;
    const value: Reported = {
      crumbs,
      ...(counts ? { counts } : {}),
      ...(bridgeConnected !== undefined ? { bridgeConnected } : {}),
      ...(railed ? { railed } : {}),
      hasCreate: onCreate !== undefined,
    };
    report({ path, value }, path);
  });
  useLayoutEffect(() => {
    if (!owned || !report) return;
    return () => report(null, path);
  }, [owned, report, path]);
  if (owned && !WEB_ENV.isProduction && host.screen !== screen)
    console.error(`ShellFrame：頁の screen「${screen}」が道の表の「${host.screen}」と違う（${path}）。表の値で描く`);
  if (owned) return <>{children}</>;
  return <TicketShell {...props} />;
}

/** 頁が「この道では外枠なし」を伝える。置き場が今の道を受け持っていれば記録して（道を離れるまで残す）中身だけを描く */
export function NoShell({ children }: { children: ReactNode }) {
  const host = useContext(HostContext);
  const owned = host !== null && host.screen !== null;
  const markBare = host?.markBare;
  const path = host?.path ?? "";
  useLayoutEffect(() => {
    if (owned && markBare) markBare(path);
  }, [owned, markBare, path]);
  return <>{children}</>;
}

/** 今の道の「外枠なし」の記録を消す関数（置き場が今の道を受け持っていなければ何もしない）。根のエラーの画面の［もう一度］が使う */
export function useShellBack(): () => void {
  const host = useContext(HostContext);
  const owned = host !== null && host.screen !== null;
  const clearBare = host?.clearBare;
  const path = host?.path ?? "";
  return useCallback(() => {
    if (owned && clearBare) clearBare(path);
  }, [owned, clearBare, path]);
}
