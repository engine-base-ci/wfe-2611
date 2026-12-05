"use client";
// 招待を受けて参加する（/invite/:token・A03）。画面の中身は features/F2/invite（K-335・入口の枠と k の部品）。ここは入れ物だけ
import { GatedSuspense } from "@/components/k/hydration-gate";
import { AuthLoading } from "@/features/F1/sign-up/auth-loading";
import { InvitePage } from "@/features/F2/invite/invite-page";

export default function InviteAcceptRoute() {
  return (
    <GatedSuspense fallback={<AuthLoading />}>
      <InvitePage />
    </GatedSuspense>
  );
}
