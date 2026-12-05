"use client";
// 手当て（hydration）が付くまで、中の押せる物・打つ欄を押せない形にする門（K-1356）。
//   サーバーで描いた形は aria-disabled="true"。手当てが付いたら（effect）外して data-hydrated を立てる。
//   Playwright と支援技術は祖先の aria-disabled をたどるので、中の button・a・input は手当てを待つ。
//   門は display: contents（components/k/k.css の .k-gate）で箱を作らず、見た目を変えない。役も持たない。
//   Suspense の境目の中は根より後に手当てが付くので、境目は GatedSuspense（Suspense の中に門）だけで作る。
//   react の Suspense を直に取り込むのはこのファイルだけ（apps/web/test/k1356-gate-shape.test.ts が見張る）
import { Suspense, useEffect, useState, type ReactNode } from "react";

/** 手当てが付くまで中身を押せない形にする門（箱を作らない） */
export function HydrationGate({ children }: { children?: ReactNode }) {
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => {
    setHydrated(true);
  }, []);
  return (
    <div
      className="k-gate"
      data-k-gate=""
      aria-disabled={hydrated ? undefined : "true"}
      data-hydrated={hydrated ? "" : undefined}
    >
      {children}
    </div>
  );
}

/** Suspense の境目（中に門を持つ）。fallback は省ける（children は react の Suspense と同じく省ける形の型） */
export function GatedSuspense({ fallback, children }: { fallback?: ReactNode; children?: ReactNode }) {
  return (
    <Suspense fallback={fallback}>
      <HydrationGate>{children}</HydrationGate>
    </Suspense>
  );
}
