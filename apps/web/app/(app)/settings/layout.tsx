"use client";
// 預けたログイン情報（/settings/credentials）：入っていない人の案内と戻りの置き場（K-1607・設定の画面はどれもこの 1 つの置き方）。
//   入っていないと分かったら /login?next=<今の道と問い> へ移し、入った後はその道へ戻る（lib/auth/session の RequireSession）。
//   セッションを読む間は中身をそのまま描く（wait="page"：頁が自分の読み込み中の形を出す・K-1576）。頁の中で RequireSession を重ねない
import type { ReactNode } from "react";
import { RequireSession } from "@/lib/auth/session";

export default function SignedInLayout({ children }: { children: ReactNode }) {
  return <RequireSession wait="page">{children}</RequireSession>;
}
