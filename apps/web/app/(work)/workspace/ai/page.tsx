// ワークスペースの管理 › つないだ AI（K-1524・画面 members・行為 A36）。管理者だけ（ほかは入れ物が「見る権限がありません」）。
//   名前で探す字は URL（?q）。入れ物が読む（useSearchParams）ので、読み終えるまでの間を Suspense で受ける。中身は apps/web/features/F10/ai/ws-ai-screen.tsx
import { GatedSuspense } from "@/components/k/hydration-gate";
import { Loading } from "@/components/k";
import { WsAiScreen } from "@/features/F10/ai/ws-ai-screen";

export default function WorkspaceAi() {
  return (
    <GatedSuspense fallback={<Loading />}>
      <WsAiScreen />
    </GatedSuspense>
  );
}
