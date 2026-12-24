"use client";
// 運営のログイン（K-946・下絵 op-login）。「パスキーで入る」で部品の口（K-304・K-944）を通して入り、next（/ops の中の道だけ）か /ops に移る。
//   入っている人を get-session で飛ばさない（押せば入り直す）。失敗と本人がやめたは同じ失敗の文（下絵の文）
//   K-1580：入れた直後に今の印で外枠の口を 1 回読む。403 FORBIDDEN（顧客の人のパスキー）は中へ進めず（進めると空の外枠が出てからここへ戻る）、
//   入れた印をその場で signOut で閉じ、押す前の印に戻して、顧客のログインへ案内する（OpsLoginCustomer）。
//   それ以外の答えは外枠の入れ物へ渡して移る（入れ物は同じ答えをもう一度読まない：handOffOpsShell）
import type { Route } from "next";
import { useQueryClient } from "@tanstack/react-query";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { GatedSuspense } from "@/components/k/hydration-gate";
import { call } from "@/lib/api/call";
import { getToken, setToken } from "@/lib/api/client";
import { refreshSession, signInWithPasskey } from "@/lib/auth/client";
import { fetchOpsShellAfterSignIn } from "@/lib/ops-shell-api";
import { OpsLogin, OpsLoginCustomer } from "@/features/F12/ops/views-team";
import { safeOpsNext } from "@/features/F12/ops/ops-frame";
import { handOffOpsShell } from "@/features/F12/ops/use-ops-shell";

/** 顧客の人のパスキーで入れた印を閉じ、押す前の印（無ければ無し）に戻す（K-1580）。
 *  閉じる口が落ちても手元の印は戻す（閉じられなかったことは口の側の記録に残る） */
async function closeCustomer(token: string, held: string | null): Promise<void> {
  try {
    await call("signOut", {
      body: {},
      headers: { authorization: `Bearer ${token}` },
      keepOn401: true,
      screenId: "ops-login",
    });
  } catch {
    // 網が切れた：下で手元の印は戻す
  } finally {
    setToken(held);
    refreshSession();
  }
}

function OpsLoginPage() {
  const router = useRouter();
  const qc = useQueryClient();
  const next = useSearchParams().get("next");
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [customer, setCustomer] = useState(false);
  const onPasskey = async () => {
    if (busy) return;
    setBusy(true);
    setFailed(false);
    const held = getToken(); // 押す前の印（顧客の人の印を閉じた後に戻す）
    const r = await signInWithPasskey();
    if (!r.ok) {
      setFailed(true);
      setBusy(false);
      return;
    }
    setToken(r.token);
    const shell = await fetchOpsShellAfterSignIn();
    if (shell.customer) {
      await closeCustomer(r.token, held);
      setCustomer(true);
      setBusy(false);
      return;
    }
    handOffOpsShell(qc, shell.result); // 前の印で読んだ外枠の答えを捨て、今読んだ答えを入れ物へ渡す
    refreshSession();
    router.replace(safeOpsNext(next) as Route);
  };
  if (customer) return <OpsLoginCustomer onBack={() => setCustomer(false)} />;
  return <OpsLogin failed={failed} busy={busy} onPasskey={() => void onPasskey()} />;
}

export default function Page() {
  return (
    <GatedSuspense fallback={<OpsLogin />}>
      <OpsLoginPage />
    </GatedSuspense>
  );
}
