"use client";
// はじめの設定（1〜6）を通していない人を、いま進んでいる段へ戻す（D-089）。アプリの枠の画面がこれで包む。
// はじめの設定の画面そのもの（手順バーの段）は包まない ── 包むとその段から出られなくなる。
import { usePathname, useRouter } from "next/navigation";
import { useEffect, type ReactNode } from "react";
import { useSession } from "@/lib/auth/session";
import { resumeHref, SETUP_STEPS, useSetupStep } from "@/lib/onboarding";
import { canAskSelf, useMyRoles } from "@/lib/auth/role";
import { NAV } from "@/lib/nav.legacy";
import { PageLoading } from "@/components/k/skeleton";

/** 自分の設定の中の画面（預けたログイン情報）。左下の「自分の設定」から開く普通の設定なので、はじめの設定の途中でも戻さない（K-1900）。
 *  前は段 4 より手前の人がここを開くと、読み込み中が一瞬出て「PC と使った量」（段 1）へ移っていた */
const SETTINGS_PREFIX = "/settings/";

export function RequireSetup({ children, fallback }: { children: ReactNode; fallback?: ReactNode }) {
  const { session } = useSession();
  // 進み具合は /me と同じく、手元に印が在ればセッションの答えを待たずに読み始める（使うのはセッションが分かった後・K-1672）
  const { step, loading } = useSetupStep(canAskSelf(session));
  const router = useRouter();
  const path = usePathname();
  const { roles } = useMyRoles();
  // その権限で見えない画面は、戻す前に「この権限では見えない」を出す（D-086 が先・無言で別画面へ飛ばさない）
  const scr = Object.values(NAV.screens).find((x) => x.route === path);
  const cannotSee = !!scr && !!roles && scr.roles.length > 0 && !roles.some((r) => scr.roles.includes(r));
  const target = step === null || roles === undefined || cannotSee ? null : resumeHref(step);
  // いま開いている画面が「戻す先」そのものなら、そこが今の段なので通す（でないとその段から出られない）。
  // はじめの設定の段の画面（届く段まで。4 ログイン情報 はアプリの枠の中にある・D-116.3）も通す：5 ができた後、4 を通した人が 4 の画面を開いても 5 へ飛ばさない（2026-10-04）
  const onStep = step !== null && SETUP_STEPS.some((s) => path.startsWith(s.href) && s.n <= step + 1);
  const inSettings = path.startsWith(SETTINGS_PREFIX);
  const back = target === null || path.startsWith(target) || onStep || inSettings ? null : target;
  useEffect(() => {
    if (session == null || loading || step === null || back === null) return;
    router.replace(back);
  }, [session, loading, step, back, router]);
  // 入っていないときは何もしない。画面の RequireSession が入り直し（/login?next=…）へ送る（D-086.4）
  if (session === null) return <>{children}</>;
  // 段と役が分かるまで：まっさらにせず、どの頁とも同じ読み込み中の形（K-1576）
  if (session === undefined || loading || step === null || roles === undefined) return fallback ?? <PageLoading />;
  // 戻している最中。中身を一瞬でも見せない。まっさらにもしない（読み込み中の形のまま次の頁へ・K-1576）
  if (back !== null) return fallback ?? <PageLoading />;
  return <>{children}</>;
}
