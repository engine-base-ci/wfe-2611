"use client";
import { useRouter, usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { authClient, refreshSession } from "./client";
import { call } from "@/lib/api/call";
import { clearDraftCopies, getToken, setToken } from "@/lib/api/client";
import { loginHref } from "./login-href";

/** 今のセッション。無ければ null（読み込み中は undefined）。
 *  failed：セッションの口が答えられなかった（落ちた・網が切れた・404。401 は入っていないの答え）ので session が null でも「入っていない」とは決まっていない */
export function useSession() {
  const s = authClient.useSession();
  return {
    session: s.isPending ? undefined : (s.data ?? null),
    refetch: s.refetch,
    failed: !s.isPending && s.data == null && s.error != null && s.error.status !== 401,
  };
}

export { loginHref };

/** wait="page" がもう読み直しを始めた印（手元の印 kaname.token の値）。部品の中でなくここに持つ：上の入れ物（段の門 RequireSetup）は
 *  セッションを読む間 中身を外すので、部品の中に持つと載り直すたびに忘れ、読み直し → 外れる → 載り直す → 読み直し の輪になる（K-1607 の CI の赤） */
let rereadFor: string | null = null;
/** 今持っている「入っていない」は読み直すべき前の答えか：手元に印があり（Bearer だけ・D-051.2：印が無ければ入っていないで決まり）、
 *  その印でまだ読み直しを始めていない時だけ */
const staleSignedOut = (): boolean => {
  const token = getToken();
  return token !== null && token !== rereadFor;
};

/** ログインが要る画面の入口で使う。無ければ /login?next=<今の道と問い> へ（入力途中の内容は各画面が saveDraft で残す）。
 *  wait：セッションを読む間の形。hold（既定）は fallback（無ければ何も出さない）。page は中身をそのまま描く ──
 *  頁が自分の読み込み中の形を出す（K-1576）設定の画面の置き場（各 layout.tsx・K-1607）が使う。入っていないと分かったら中身を描かずに移す */
export function RequireSession({
  children,
  fallback,
  wait = "hold",
}: {
  children: ReactNode;
  fallback?: ReactNode;
  wait?: "hold" | "page";
}) {
  const { session, failed, refetch } = useSession();
  const router = useRouter();
  const path = usePathname();
  // page：載った時にもう「入っていない」を持っていて、手元に印があるなら、それは前に読んだ答え（ログインの画面へ移した後に入って戻ると、
  //   セッションの見え方は読み直すまで前の答えのまま）。読み直してから決める。読み直す間は中身を描かない（「見る権限がありません」を一瞬も出さない）。
  //   読み直しは印 1 つにつき 1 回（staleSignedOut）：印が無い人・もう読み直した答えは、載り直しても読み直さずにそのまま決める
  const [reread, setReread] = useState(() => wait === "page" && session === null && staleSignedOut());
  useEffect(() => {
    if (!reread) return;
    rereadFor = getToken(); // 始めた時に残す（読み直しの間に上の入れ物がこの部品を外しても、載り直した時に同じ答えを読み直さない）
    let live = true;
    void refetch().finally(() => {
      if (live) setReread(false);
    });
    return () => {
      live = false;
    };
  }, [reread, refetch]);
  // page：セッションの口が答えられなかった時は入っていないと決めない（中身を描き、頁の口の 401・頁のエラーの形に任せる ── 置き場を足す前と同じ動き）
  const out = session === null && !reread && !(wait === "page" && failed);
  useEffect(() => {
    if (out) router.replace(loginHref(`${path}${window.location.search}`));
  }, [out, router, path]);
  if (session === undefined) return wait === "page" ? <>{children}</> : (fallback ?? null);
  if (session === null && (out || reread)) return null;
  return <>{children}</>;
}

/** ログアウト（K-317）：契約の口 signOut（POST /api/v1/auth/sign-out・K-306）で今のセッションを閉じる。部品の道 /api/auth/sign-out は閉じた。
 *  口が失敗しても（落ちた・網が切れた）この PC の印と書きかけの写しは消す（手元に印を残さない。閉じられなかったことは口の側の記録に残る） */
export async function signOut(): Promise<void> {
  try {
    await call("signOut", { body: {}, keepOn401: true });
  } catch {
    // 網が切れた：下で手元の印は消す（ログアウトの押し直しは要らない形にする）
  } finally {
    setToken(null);
    clearDraftCopies(); // この PC の書きかけの写し（K-60）。共有の PC で次の人に見せない
    refreshSession(); // 今のセッションの見え方（useSession）も読み直させる
  }
}
