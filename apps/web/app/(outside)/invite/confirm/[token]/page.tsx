"use client";
// 確認のメールのリンクを開いた画面（/invite/confirm/:token・K-423）。画面の中身は features/F2/invite/confirm-page。ここは入れ物だけ
import { GatedSuspense } from "@/components/k/hydration-gate";
import { AuthLoading } from "@/features/F1/sign-up/auth-loading";
import { InviteConfirmPage } from "@/features/F2/invite/confirm-page";

export default function InviteConfirmRoute() {
  return (
    <GatedSuspense fallback={<AuthLoading />}>
      <InviteConfirmPage />
    </GatedSuspense>
  );
}
