"use client";
// チケットの設定の入れ物が共通に使う組み立て（K-1426 で出した・状態 stages-container・種別 kinds-container・優先度 priorities-container・
//   マイルストーン milestones-container が読む・同じ組み立てを各入れ物に書かない）：
//   一覧の上の帯（BandStack）・読めなかったときの「もう一度読む」（LoadFailedBox）・書く口を 1 回ずつ走らせる（useOneAtATime）
import { useCallback, useRef, type ReactNode } from "react";
import { Button, NoticeBox } from "@/components/k";

/** 一覧の上の帯（赤い箱）：帯があれば帯と一覧を縦に積み、無ければ一覧だけ */
export function BandStack({ band, children }: { band: string | undefined; children: ReactNode }) {
  if (!band) return <>{children}</>;
  return (
    <div className="k-f9s-stack">
      <NoticeBox>{band}</NoticeBox>
      {children}
    </div>
  );
}

/** 一覧を読めなかったとき：訳（children）の下に「もう一度読む」 */
export function LoadFailedBox({
  retry,
  onRetry,
  children,
}: {
  /** 押す所の字 */
  retry: string;
  onRetry: () => void;
  children: ReactNode;
}) {
  return (
    <div className="k-f9s-stack">
      {children}
      <div>
        <Button onClick={onRetry}>{retry}</Button>
      </div>
    </div>
  );
}

/** 書く口を 1 回ずつ走らせる：走っている間に来た分は受けない（undefined を返す）・走る間は busy の印を立て、帯を消してから呼ぶ */
export function useOneAtATime(setBusy: (busy: boolean) => void, setBand: (band: undefined) => void) {
  const running = useRef(false);
  return useCallback(
    async <T,>(run: () => Promise<T>): Promise<T | undefined> => {
      if (running.current) return undefined;
      running.current = true;
      setBusy(true);
      setBand(undefined);
      try {
        return await run();
      } finally {
        running.current = false;
        setBusy(false);
      }
    },
    [setBusy, setBand],
  );
}
