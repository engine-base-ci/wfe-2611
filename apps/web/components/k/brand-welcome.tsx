"use client";
// ようこそ（K-1338・正本 components.brand-welcome・K-1335）。いちばん下の石が転がってきて、上の 2 つが落ちて積み上がり、名前が出て、また始めから。
//   決める人の答え：動きは繰り返す（da5fda1df835）・出すのは はじめの設定の最初の画面 と アプリを開くたび（c5f1db4803bf）・
//   開くたびは ブラウザで新しく開いたとき・準備ができるまで繰り返して自動で閉じる・最低 1 周・［飛ばす］ですぐ閉じる（c8587d69883d）
//   1 巡の動きは作り手（04_design/logo/gen_kit.py）が書く brand-welcome.generated.css。ここは当てるだけで、動きの名前を作らない
//   「見た」の記録は出し方ごとに 2 つの cookie（k-welcome=shown と k-welcome-setup=done・期限なし＝ブラウザを閉じれば消える）。
//   書き方と読み方は document.cookie の 1 つだけ
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type AnimationEvent } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { STONES, WORD } from "./brand-shapes.generated";
import { Button } from "./button";
import "./brand-welcome.css";
import "@/styles/brand-welcome.generated.css";
import { useSession } from "@/lib/auth/session";
import { useMyRoles } from "@/lib/auth/role";
import { useSetupStep } from "@/lib/onboarding";
import { frameOf } from "@/features/F4/create-ticket/shell-frames";
import { SHELL_KEY } from "@/features/F4/create-ticket/ticket-shell";

/** 開いたときの形を見た記録（どちらかの形を出すときに書く） */
const SEEN_COOKIE = "k-welcome";
const SEEN_VALUE = "shown";
/** はじめの設定の形で押した記録（押したときに書く） */
const SETUP_COOKIE = "k-welcome-setup";
const SETUP_VALUE = "done";
/** はじめの設定の最初の画面 */
const SETUP_PATH = "/setup/bridge";
/** 社内の外枠の道の表に在っても出さない道（登録の直後に 2 段階を付けさせる画面の前に重ねない） */
const NEVER_PATHS = ["/mfa-setup"];
/** 1 巡の長さの変数（作り手が :root に書く） */
const CYCLE_VAR = "--k-brand-welcome-cycle";
/** 変数が読めないときの 1 巡の長さ（作り手の約 5.5 秒） */
const CYCLE_FALLBACK_MS = 5500;
/** 下の石の動き（この巡の切れ目で、準備ができていれば閉じる） */
const ROLL = "k-brand-welcome-roll";
/** 絵の中で名前の線を置く所（石の真ん中の下・作り手の welcome-animation.svg と同じ） */
const WORD_CENTER_X = 110;
const WORD_BASELINE_Y = 208;
/** 石 3 つを絵の中に置く形（作り手の welcome-animation.svg と同じ） */
const STONES_PLACE = "translate(110 92) scale(1.55) translate(-50 -57)";
/** 絵の広さ（下の石が左の外から転がってくる分を含む・作り手の welcome-animation.svg と同じ） */
const ART_VIEWBOX = "-330 0 880 230";

export type WelcomeMode = "open" | "setup";

type Stone = (typeof STONES)[number];
/** 石の形を 1 つの形に読む（作り手の表の並びは cx・cy・rx・ry・傾き） */
function stoneOf(s: Stone): { cx: number; cy: number; rx: number; ry: number; rotate: number } {
  if (Array.isArray(s)) {
    const [cx, cy, rx, ry, rotate] = s as unknown as number[];
    return { cx: cx!, cy: cy!, rx: rx!, ry: ry!, rotate: rotate! };
  }
  const o = s as unknown as Record<string, number>;
  return { cx: o.cx!, cy: o.cy!, rx: o.rx!, ry: o.ry!, rotate: o.rotate ?? o.rot ?? o.r ?? 0 };
}

function readCookie(name: string): string | null {
  try {
    for (const part of document.cookie.split(";")) {
      const [k, ...v] = part.trim().split("=");
      if (k === name) return v.join("=");
    }
  } catch {
    return null;
  }
  return null;
}

/** 書いて読み直す。書けなければ false（誤りの字は出さない） */
function writeCookie(name: string, value: string): boolean {
  try {
    document.cookie = `${name}=${value}; path=/; SameSite=Lax`;
  } catch {
    return false;
  }
  return readCookie(name) === value;
}

function cycleMs(): number {
  const v = getComputedStyle(document.documentElement).getPropertyValue(CYCLE_VAR).trim();
  const n = v.endsWith("ms") ? Number(v.slice(0, -2)) : Number(v.replace(/s$/, "")) * 1000;
  return Number.isFinite(n) && n > 0 ? n : CYCLE_FALLBACK_MS;
}

const reducedMotion = () =>
  typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** 閉じたら焦点を下の画面の h1（tabIndex=-1 の物）か本文に戻す */
function focusPage() {
  const h1 = document.querySelector<HTMLElement>('h1[tabindex="-1"]');
  (h1 ?? document.getElementById("k-main"))?.focus();
}

/** 外枠の口 getShell が答えた（成功か失敗）か */
function useShellAnswered(): boolean {
  const qc = useQueryClient();
  const subscribe = useCallback((cb: () => void) => qc.getQueryCache().subscribe(cb), [qc]);
  const answered = () => {
    const s = qc.getQueryState(SHELL_KEY);
    return s !== undefined && (s.status === "success" || s.status === "error");
  };
  return useSyncExternalStore(subscribe, answered, () => false);
}

/** 絵と動きと閉じ方。open は準備ができた後の最初の巡の切れ目で自分で閉じる。setup は押すまで出したまま */
export function KanameWelcome({ mode, ready, onDone }: { mode: WelcomeMode; ready: boolean; onDone: () => void }) {
  const first = useRef<HTMLButtonElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const readyRef = useRef(ready);
  const [minPassed, setMinPassed] = useState(false);
  const still = useRef(reducedMotion());
  readyRef.current = ready;

  useEffect(() => {
    first.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onDone();
      if (e.key === "Tab") keepFocusInside(e, box.current);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onDone]);

  // 動きを減らす設定では巡の切れ目が無いので、1 巡の長さを時間で数える（開いたときの形だけ）
  useEffect(() => {
    if (mode !== "open" || !still.current) return;
    const t = setTimeout(() => setMinPassed(true), cycleMs());
    return () => clearTimeout(t);
  }, [mode]);
  useEffect(() => {
    if (mode === "open" && still.current && minPassed && ready) onDone();
  }, [mode, minPassed, ready, onDone]);

  const onIteration = (e: AnimationEvent<SVGGElement>) => {
    if (mode === "open" && e.animationName === ROLL && readyRef.current) onDone();
  };

  const word = WORD as unknown as { d: string; width: number; height: number; baseline: number };
  return (
    <div ref={box} className="k-brand-welcome" role="dialog" aria-modal="true" aria-label="Kaname へようこそ">
      <svg className="k-brand-welcome-art" viewBox={ART_VIEWBOX} aria-hidden="true">
        <g transform={STONES_PLACE}>
          {STONES.map((raw, i) => {
            const s = stoneOf(raw);
            return (
              <g
                key={i}
                className="k-brand-welcome-stone"
                data-part={i === 1 ? "mid" : i === 0 ? "bottom" : undefined}
                data-top={i === 2 ? "" : undefined}
                onAnimationIteration={i === 0 ? onIteration : undefined}
              >
                <ellipse cx={s.cx} cy={s.cy} rx={s.rx} ry={s.ry} transform={`rotate(${s.rotate} ${s.cx} ${s.cy})`} />
              </g>
            );
          })}
        </g>
        <svg
          x={WORD_CENTER_X - word.width / 2}
          y={WORD_BASELINE_Y - word.baseline}
          width={word.width}
          height={word.height}
          viewBox={`0 0 ${word.width} ${word.height}`}
          overflow="visible"
        >
          <path className="k-brand-welcome-word" d={word.d} />
        </svg>
      </svg>
      <div className="k-brand-welcome-actions">
        {mode === "setup" && (
          <Button ref={first} variant="primary" size="lg" onClick={onDone}>
            始める
          </Button>
        )}
        <Button ref={mode === "setup" ? undefined : first} variant="ghost" size="sm" onClick={onDone}>
          飛ばす
        </Button>
      </div>
    </div>
  );
}

/** 重ねの外へ焦点を出さない：Tab／Shift+Tab を重ねの中のボタンの間で回す（aria-modal） */
function keepFocusInside(e: KeyboardEvent, root: HTMLElement | null) {
  if (!root) return;
  const items = [...root.querySelectorAll<HTMLButtonElement>("button:not([disabled])")];
  if (items.length === 0) return;
  const at = items.indexOf(document.activeElement as HTMLButtonElement);
  const next = e.shiftKey ? (at <= 0 ? items.length - 1 : at - 1) : at === -1 || at === items.length - 1 ? 0 : at + 1;
  e.preventDefault();
  items[next]!.focus();
}

/** 道だけで決まる「社内の画面か」：外枠の道の表に在るか /setup/bridge（/mfa-setup を除く） */
function isAppPath(pathname: string): boolean {
  return (frameOf(pathname) !== null || pathname === SETUP_PATH) && !NEVER_PATHS.includes(pathname);
}

/** 根に置く入口。道だけを先に見て、社内の画面でなければ何も描かない（入口・/help・/portal・/ops で session や /me の口を新しく呼ばない） */
export function WelcomeGate() {
  const pathname = usePathname() ?? "/";
  if (!isAppPath(pathname)) return null;
  return <WelcomeDecider pathname={pathname} />;
}

/** 出す時の決め：入っている・ゲストでない・その形の記録が無い（社内の画面の道のときだけ描く） */
function WelcomeDecider({ pathname }: { pathname: string }) {
  const { session } = useSession();
  const { roles, isGuest } = useMyRoles();
  const ready = useShellAnswered();
  const [shown, setShown] = useState<WelcomeMode | null>(null);
  const [decidedAt, setDecidedAt] = useState<string | null>(null);

  const signedIn = session != null;
  const inApp = isAppPath(pathname);
  // 問い合わせの from は window から読む（根で useSearchParams を使うと、どの頁も Suspense の境が要る）
  const setupCandidate =
    signedIn &&
    inApp &&
    pathname === SETUP_PATH &&
    typeof window !== "undefined" &&
    !new URLSearchParams(window.location.search).get("from");
  const { step, loading } = useSetupStep(setupCandidate && !isGuest);
  const shownRef = useRef<WelcomeMode | null>(null);
  shownRef.current = shown;

  useEffect(() => {
    if (shown !== null || decidedAt === pathname) return;
    if (session === undefined || roles === undefined) return; // まだ分からない間は出さない
    if (!signedIn || isGuest || !inApp) {
      setDecidedAt(pathname);
      return;
    }
    let mode: WelcomeMode | null = null;
    if (setupCandidate && readCookie(SETUP_COOKIE) !== SETUP_VALUE) {
      if (loading) return; // 進み具合を読んでいる間は決めない
      if (step === 0) mode = "setup";
    }
    if (mode === null && readCookie(SEEN_COOKIE) !== SEEN_VALUE) mode = "open";
    setDecidedAt(pathname);
    if (mode === null) return;
    if (!writeCookie(SEEN_COOKIE, SEEN_VALUE)) return; // 書けないなら出さない（毎回出してしまうのを避ける）
    setShown(mode);
  }, [shown, decidedAt, pathname, session, roles, signedIn, isGuest, inApp, setupCandidate, loading, step]);

  const done = useCallback(() => {
    if (shownRef.current === "setup") writeCookie(SETUP_COOKIE, SETUP_VALUE); // 書けなければ次に開いたときにまた出る（閉じるのは止めない）
    shownRef.current = null;
    setShown(null);
    requestAnimationFrame(focusPage);
  }, []);

  if (shown === null) return null;
  return <KanameWelcome mode={shown} ready={ready} onDone={done} />;
}
