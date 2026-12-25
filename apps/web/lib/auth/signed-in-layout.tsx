"use client";
// 設定の画面の入れ物（K-1607・設定の画面はどれもこの 1 つの置き方）：入っていない人の案内と戻り。各 layout.tsx はこれを出し直すだけ（写しを作らない）。
//   入っていないと分かったら /login?next=<今の道と問い> へ移し、入った後はその道へ戻る（lib/auth/session の RequireSession）。
//   セッションを読む間は中身をそのまま描く（wait="page"：頁が自分の読み込み中の形を出す・K-1576）。頁の中で RequireSession を重ねない
import type { ReactNode } from "react";
import { RequireSession } from "./session";

export default function SignedInLayout({ children }: { children: ReactNode }) {
  return <RequireSession wait="page">{children}</RequireSession>;
}
