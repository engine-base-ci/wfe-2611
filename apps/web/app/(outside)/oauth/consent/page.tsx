"use client";
// Claude を Kaname につなぐ許可の画面（K-1515・A13 ログインする の続き）。画面の中身は features/oauth-consent。ここは入れ物だけ
import { useSearchParams } from "next/navigation";
import { GatedSuspense } from "@/components/k/hydration-gate";
import { AuthLoading } from "@/features/F1/sign-up/auth-loading";
import { ConsentPage } from "@/features/oauth-consent/consent-page";

function ConsentInner() {
  const sp = useSearchParams();
  return <ConsentPage request={sp.get("request")} error={sp.get("error")} />;
}

// useSearchParams は Suspense の中でしか使えない（本番ビルドの prerender で落ちる）
export default function OAuthConsentPage() {
  return (
    <GatedSuspense fallback={<AuthLoading />}>
      <ConsentInner />
    </GatedSuspense>
  );
}
