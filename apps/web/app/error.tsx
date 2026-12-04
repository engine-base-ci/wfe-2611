"use client";
// 画面を描いている途中で落ちたとき（K-26）。素の真っ白にしない。文言は正本の E-PAGE-007（読み込めない）
//   画面いっぱいの形のまま：根の外枠の置き場に「この道では外枠なし」を伝える（K-1341）。外枠なしはこの画面が出ている間だけ：
//   ［もう一度］は外枠を戻して（useShellBack）から描き直す（直れば同じ道で外枠が出る・まだ落ちるならまた外枠なしで出る）
import { ErrorPage, PAGE_ERROR } from "@/components/k";
import { NoShell, useShellBack } from "@/features/F4/create-ticket/shell-host";

export default function RouteError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const back = useShellBack();
  const retry = () => {
    back();
    reset();
  };
  return (
    <NoShell>
      <ErrorPage code={PAGE_ERROR.loadFailed} acts={[retry, "/"]} />
    </NoShell>
  );
}
