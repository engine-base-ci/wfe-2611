import type { ReactNode } from "react";
import { StepUpWhoProvider } from "@/features/F1/security/step-up-shape";
import { OpsFrame } from "@/features/F12/ops/ops-frame";

// 運営の場所 /ops（K-946・D-156.1）。頁は本文だけを持ち、運営の外枠はこの入れ物が包む（/ops/login と /ops/setup は包まない）
//   取り直しの小窓は運営の人の形（いつもパスキー）で聞く（StepUpWhoProvider who="ops"・呼ぶ側は選ばない・K-1316）
export default function OpsLayout({ children }: { children: ReactNode }) {
  return (
    <StepUpWhoProvider who="ops">
      <OpsFrame>{children}</OpsFrame>
    </StepUpWhoProvider>
  );
}
