"use client";
// 表の下の「もっと見る」（一覧とガントが同じ物を使う・K-251・K-1675・K-1678）。次がある時だけ出し、読んでいる間は押せない。
//   続きが読めなかったら、読んだ行を残してその所に失敗の行と「もう一度」（429 は待つ秒の間は押せない）。
//   続きの鍵が読めず最初の分から読み直したとき（E-LST-001・K-478）は、正本の文を全部出し、続きは「もっと見る」で読む
import { Button } from "@/components/k";
import { errorText } from "@/components/k/error-of";
import { waitText } from "@/features/F1/sign-up/wait-text";
import { RetryButton } from "./list-wait";
import { LIST_RESTART, type ReadError } from "./use-ticket-list";

export interface ListMoreProps {
  hasMore: boolean;
  /** 読んでいる間（押せない・読み込み中の印） */
  loading: boolean;
  /** ほかの読みの間だけ押せない（読み込み中の印は出さない） */
  disabled?: boolean;
  error: ReadError | null;
  onMore: () => void;
}

export function ListMore({ hasMore, loading, disabled = false, error, onMore }: ListMoreProps) {
  const more = (
    <Button variant="outlined" loading={loading} disabled={disabled} onClick={onMore}>
      もっと見る
    </Button>
  );
  if (error?.code === LIST_RESTART) {
    const text = errorText(error.code);
    return (
      <div className="k-list-more" role="alert">
        <span>
          {text.title}
          {text.body}
        </span>
        {hasMore ? more : null}
      </div>
    );
  }
  if (error)
    return (
      <div className="k-list-more" role="alert">
        <span>{error.waitSec !== null ? waitText(error.waitSec) : errorText(error.code).title}</span>
        <RetryButton waitSec={error.waitSec} stamp={error} onRetry={onMore} />
      </div>
    );
  return hasMore ? <div className="k-list-more">{more}</div> : null;
}
