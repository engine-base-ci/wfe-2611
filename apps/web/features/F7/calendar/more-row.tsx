"use client";
// 50 件ずつの一覧の終わりの行（K-1679・日の小窓と期限なしの列）：「もっと見る」か、読めなかった文と「もう一度」。形は一覧（list-table.tsx）と同じ .k-list-more
import { Button, errorText } from "@/components/k";
import "../../F4/ticket-list/ticket-list.css";

export interface MoreRowProps {
  loading: boolean;
  /** 続きが読めなかった（正本のエラーの ID） */
  error: string | null;
  onMore: () => void;
}

export function MoreRow({ loading, error, onMore }: MoreRowProps) {
  return (
    <div className="k-list-more" {...(error ? { role: "alert" } : {})}>
      {error ? <span>{errorText(error).title}</span> : null}
      <Button variant="outlined" loading={loading} onClick={onMore}>
        {error ? "もう一度" : "もっと見る"}
      </Button>
    </div>
  );
}
