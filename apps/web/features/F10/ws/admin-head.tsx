"use client";
// ワークスペースの管理の会社の帯（K-1405）。外枠と同じ「自分の情報」の答え（鍵 ["me"]）の会社名を使う（二重に読まない）。
//   会社名がまだ無ければ WsHead が棒にする。known=false（役が分からない・管理者と決まっていない）なら「あなたは管理者」を付けない（K-1404）
import { useQuery } from "@tanstack/react-query";
import { me } from "@/lib/auth/ext";
import { ONCE } from "@/features/F4/create-ticket/ticket-shell";
import { WsHead } from "@/features/F10/invite/views";

export function AdminHead({ known = true }: { known?: boolean }) {
  const who = useQuery({ queryKey: ["me"], queryFn: me, ...ONCE });
  const company = (who.data as { workspace_name?: string | null } | undefined)?.workspace_name?.trim() ?? "";
  return <WsHead name={company} initial={company.slice(0, 1)} known={known} />;
}
