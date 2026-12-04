"use client";
// 書きかけのまま離れるときの確かめ（K-1471・D-128.181）。頁の中の移り（リンク・戻る・外枠の移り）は共通の確かめの小窓（Confirm）、
//   再読み込み・タブを閉じるはブラウザの決まった小窓（beforeunload・字はブラウザが決める）。
//   効く間：dirty が真で、外していない間。外した後、dirty が偽に戻ってからまた真になったら、また効く。
//   (a) リンク：document の capture の click で a[href] の押下を止め、［移る］で外してから押された a 要素をもう一度押す（持ち主の動きがそのまま走る）
//   (b) 戻る・進む：効き始めに今の履歴に元の印を付け、その上に同じ道の履歴（台の印つき）を 1 つ積む。popstate を window の capture で受け（Next より先）、
//       台から下（元の印・別の道）へ移ったときだけ積み直して聞く。頁の中の # の移り（同じ道で印の無い履歴）と、その後に台へ戻るのは聞かない
//   (c) beforeunload：効く間だけ止める
//   積んだ履歴は残さない：外したとき・dirty が偽に戻ったときに history.back() で取り除き、その popstate は読み捨てる。
//   外さずに消える（unmount）ときは見張りを外すだけで、積んだ履歴には触らない（移った先の頁から 1 つ戻してしまうため）
//   効いている物は lib/leave-guard-state に置き、外枠の移りは requestLeave で、門とログイン切れは releaseLeaveGuards で通る
import type { Route } from "next";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { activeLeave, setActiveLeave, type LeaveHandle } from "@/lib/leave-guard-state";
import { Confirm } from "./dialog";

const TITLE = "この頁から移りますか";
const DESC = "書いた内容は全て失われます。よろしいですか？";
const LEAVE = "移る（書いた内容を捨てる）";
const STAY = "戻って書き続ける";

export interface LeaveGuard {
  /** 確かめの小窓（置く所に描く） */
  dialog: ReactNode;
  /** 効いていなければすぐ go、効いていれば小窓（［移る］で外してから go） */
  confirmLeave: (go: () => void) => void;
  /** 外す（聞かない）。積んだ履歴を取り除いてから then を呼ぶ */
  release: (then?: () => void) => void;
}

/** 確かめずに通すリンクの押下か（修飾キー・別のタブ・落とす・別の出どころ・同じ道（# だけの違い）） */
function leavingLink(e: MouseEvent): { a: HTMLAnchorElement; to: URL } | null {
  if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return null;
  const a = e.target instanceof Element ? e.target.closest<HTMLAnchorElement>("a[href]") : null;
  if (!a) return null;
  const target = a.getAttribute("target");
  if ((target && target !== "_self") || a.hasAttribute("download")) return null;
  const to = new URL(a.href, window.location.href);
  if (to.origin !== window.location.origin) return null;
  if (to.pathname + to.search === window.location.pathname + window.location.search) return null;
  return { a, to };
}

/** 履歴に付ける印（効き始めごとに替える） */
const BASE = "__kLeaveBase";
const TOP = "__kLeaveTop";
let marks = 0;

type HistoryState = Record<string, unknown> | null;
const stateOf = (): HistoryState => {
  const st: unknown = window.history.state;
  return st && typeof st === "object" ? (st as Record<string, unknown>) : null;
};
const hasMark = (key: string, mark: string) => stateOf()?.[key] === mark;
const withMark = (key: string, mark: string) => ({ ...(stateOf() ?? {}), [key]: mark });
const samePath = (href: string) => {
  const u = new URL(href, window.location.href);
  return u.pathname + u.search === window.location.pathname + window.location.search;
};

export function useLeaveGuard(dirty: boolean): LeaveGuard {
  const router = useRouter();
  const [released, setReleased] = useState(false);
  const [open, setOpen] = useState(false);
  /** ［移る］で走らせる物 */
  const pending = useRef<(() => void) | null>(null);
  /** 見張りが付いているか */
  const armed = useRef(false);
  /** 同じ道の履歴を積んでいるか */
  const pushed = useRef(false);
  /** 自分で取り除く history.back() の popstate を待っている数（見張りは読まない） */
  const dropping = useRef(0);
  /** 今付いている見張りを外す */
  const unwatch = useRef<() => void>(() => undefined);
  const handle = useRef<LeaveHandle | null>(null);
  /** 積んだ台の印と、台の道（積み直すときに使う） */
  const mark = useRef("");
  const topHref = useRef("");

  /** 積んだ 1 つを取り除き、その popstate を読み捨ててから then */
  const dropPushed = useCallback((then?: () => void) => {
    if (!pushed.current) return then?.();
    pushed.current = false;
    // 台の上（頁の中の # の移りの後）にいるときは取り除けない：back() は台へ戻るだけなので触らない
    if (!hasMark(TOP, mark.current)) return then?.();
    dropping.current += 1;
    const swallow = (e: PopStateEvent) => {
      e.stopImmediatePropagation();
      window.removeEventListener("popstate", swallow, true);
      dropping.current -= 1;
      then?.();
    };
    window.addEventListener("popstate", swallow, true);
    window.history.back();
  }, []);

  /** 見張りを外す（聞かない・履歴には触らない） */
  const detach = useCallback(() => {
    unwatch.current();
    unwatch.current = () => undefined;
    armed.current = false;
    if (handle.current && activeLeave() === handle.current) setActiveLeave(null);
  }, []);

  const release = useCallback(
    (then?: () => void) => {
      detach();
      setReleased(true);
      setOpen(false);
      pending.current = null;
      dropPushed(then);
    },
    [detach, dropPushed],
  );

  const ask = useCallback((go: () => void) => {
    pending.current = go;
    setOpen(true);
  }, []);

  const confirmLeave = useCallback(
    (go: () => void) => {
      if (!armed.current) return go();
      ask(() => release(go));
    },
    [ask, release],
  );

  // dirty が偽に戻った（同じ頁に残る）：また効くようにし、積んだ履歴を取り除く（effect の後片付けには書かない：unmount でも走るため）
  useEffect(() => {
    if (dirty) return;
    setReleased(false);
    dropPushed();
  }, [dirty, dropPushed]);

  const on = dirty && !released;
  useEffect(() => {
    if (!on) return;
    /** 台を積む（元の履歴に元の印を付けてから、同じ道に台の印を付けて積む） */
    const pushTop = () => {
      window.history.pushState(withMark(TOP, mark.current), "", topHref.current);
      pushed.current = true;
    };
    if (!pushed.current) {
      marks += 1;
      mark.current = `k${marks}`;
      topHref.current = window.location.href;
      window.history.replaceState(withMark(BASE, mark.current), "", window.location.href);
      pushTop();
    }
    const follow = (a: HTMLAnchorElement, to: URL) => {
      if (a.isConnected) a.click();
      else router.push(`${to.pathname}${to.search}${to.hash}` as Route);
    };
    const onClick = (e: MouseEvent) => {
      const hit = leavingLink(e);
      if (!hit) return;
      e.preventDefault();
      e.stopPropagation();
      ask(() => release(() => follow(hit.a, hit.to)));
    };
    const onPop = (e: PopStateEvent) => {
      if (dropping.current > 0) return;
      // 台へ戻った・頁の中の # の移り（同じ道で元の印が無い）は離れていない：聞かずに通す
      if (hasMark(TOP, mark.current)) return;
      if (!hasMark(BASE, mark.current) && samePath(topHref.current)) return;
      e.stopImmediatePropagation();
      pushTop();
      ask(() => release(() => window.history.back()));
    };
    const onUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    document.addEventListener("click", onClick, true);
    window.addEventListener("popstate", onPop, true);
    window.addEventListener("beforeunload", onUnload);
    unwatch.current = () => {
      document.removeEventListener("click", onClick, true);
      window.removeEventListener("popstate", onPop, true);
      window.removeEventListener("beforeunload", onUnload);
    };
    armed.current = true;
    const h: LeaveHandle = {
      confirmLeave,
      detach: () => {
        detach();
        setReleased(true);
        setOpen(false);
        pending.current = null;
      },
    };
    handle.current = h;
    setActiveLeave(h);
    return detach;
  }, [on, router, ask, release, confirmLeave, detach]);

  const dialog = (
    <Confirm
      title={TITLE}
      description={DESC}
      confirmLabel={LEAVE}
      cancelLabel={STAY}
      cancelPrimary
      open={open}
      onOpenChange={(o) => {
        if (o) return;
        setOpen(false);
        pending.current = null;
      }}
      onConfirm={() => {
        const go = pending.current;
        pending.current = null;
        setOpen(false);
        go?.();
      }}
    />
  );
  return { dialog, confirmLeave, release };
}
