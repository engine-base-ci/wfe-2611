"use client";
// パスワードの再設定（T-U-06・A31）。画面の中身は features/F1/password-reset（K-320・入口の枠と k の部品）。ここは入れ物だけ
import { GatedSuspense } from "@/components/k/hydration-gate";
import { AuthLoading } from "@/features/F1/sign-up/auth-loading";
import { PasswordResetPage } from "@/features/F1/password-reset";

export default function PasswordResetRoute() {
  return (
    <GatedSuspense fallback={<AuthLoading />}>
      <PasswordResetPage />
    </GatedSuspense>
  );
}
