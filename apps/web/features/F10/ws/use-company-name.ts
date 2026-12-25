"use client";
// ワークスペースの管理の会社の帯（K-1405）が出す会社名。外枠と同じ「自分の情報」の答え（鍵 ["me"]）を使う（二重に読まない）。
//   口を読むのはこの hook だけ。帯の部品 admin-head.tsx は見た目だけ（F10 の部品の置き場の .tsx は口を呼ばない・K801-MK-004）
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { me } from "@/lib/auth/ext";
import { ONCE } from "@/features/F4/create-ticket/ticket-shell";

/** 会社名（前後の空白を除く）。まだ読めていない・無いときは空の字 */
export function useCompanyName(): string {
  const who = useQuery({ queryKey: ["me"], queryFn: me, ...ONCE });
  return (who.data as { workspace_name?: string | null } | undefined)?.workspace_name?.trim() ?? "";
}

/** 会社名を直した直後に、ほかのタブの帯も新しい名前にする関数（読み直さない・K-1690） */
export function usePatchCompanyName(): (name: string) => void {
  const qc = useQueryClient();
  return (name) => qc.setQueryData<Record<string, unknown>>(["me"], (a) => (a ? { ...a, workspace_name: name } : a));
}
