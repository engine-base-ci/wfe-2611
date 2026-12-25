"use client";
// 一覧の読みの失敗のうち、待つ秒のある物（送りすぎ・429）と、前の行を残したままの知らせ（K-1594）。
//   送りすぎ：正本 E-LIM-005 の文に待つ秒を入れて出し、その秒が過ぎるまで「もう一度」を押せない（押しても口を呼ばない）。
//   窓から消した・元に戻した後の読み直しの失敗：一覧をエラーに替えず、表の上に 1 行で知らせる（role=alert）
import { useEffect, useState } from "react";
import { Button, ErrorState } from "@/components/k";
import { errorText } from "@/components/k/error-of";
import { waitText } from "@/features/F1/sign-up/wait-text";
import type { ReadError } from "./use-ticket-list";

/** 待つ秒が過ぎたか（waitSec が null なら最初から押せる）。失敗が替わるたびに数え直す */
function useWaited(waitSec: number | null, stamp: unknown): boolean {
  const [done, setDone] = useState<unknown>(null);
  useEffect(() => {
    if (waitSec === null) return;
    const timer = window.setTimeout(() => setDone(stamp), waitSec * 1000);
    return () => window.clearTimeout(timer);
  }, [waitSec, stamp]);
  return waitSec === null || done === stamp;
}

interface RetryProps {
  waitSec: number | null;
  /** 失敗の 1 回ごとの印（同じ秒の失敗が続いても数え直す） */
  stamp: unknown;
  onRetry: () => void;
  variant?: "primary" | "outlined";
}

/** 「もう一度」。待つ秒があれば、その間は押せない（木の続きの失敗の行も使う） */
export function RetryButton({ waitSec, stamp, onRetry, variant = "outlined" }: RetryProps) {
  const ready = useWaited(waitSec, stamp);
  return (
    <Button variant={variant} disabled={!ready} onClick={onRetry}>
      もう一度
    </Button>
  );
}

/** 一覧が読めなかった 1 件。待つ秒があれば正本の待つ文と押せない「もう一度」、無ければ正本のエラーの 1 件 */
export function ListError({ code, waitSec, onRetry }: { code: string; waitSec?: number; onRetry: () => void }) {
  if (waitSec === undefined) return <ErrorState code={code} acts={[onRetry]} />;
  return (
    <section className="k-state" data-state="error" data-code={code} data-wait={waitSec} role="alert">
      <p className="k-state-body">{waitText(waitSec)}</p>
      <div className="k-state-actions">
        <RetryButton waitSec={waitSec} stamp={code} onRetry={onRetry} variant="primary" />
      </div>
    </section>
  );
}

/** 前の行を残したままの知らせ（読み直しの失敗）。待つ秒があれば、その間「もう一度」は押せない */
export function ReloadNote({ error, onRetry }: { error: ReadError; onRetry: () => void }) {
  return (
    <div className="k-list-more k-list-tree-fail" role="alert" data-code={error.code}>
      <span>{error.waitSec !== null ? waitText(error.waitSec) : errorText(error.code).title}</span>
      <RetryButton waitSec={error.waitSec} stamp={error} onRetry={onRetry} />
    </div>
  );
}
