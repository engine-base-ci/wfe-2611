"use client";
// ワークスペースの管理の会社の帯（K-1405）が出す会社名とロゴ。外枠がもう読んだ答え（鍵 ["me"] と外枠の口 getShell）を使う（二重に読まない）。
//   口を読むのはこの hook だけ。帯の部品 admin-head.tsx は見た目だけ（F10 の部品の置き場の .tsx は口を呼ばない・K801-MK-004）
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { me } from "@/lib/auth/ext";
import { readShellView } from "@/lib/shell-view";
import { ONCE, SHELL_KEY, readShell, type ShellData } from "@/features/F4/create-ticket/ticket-shell";
import { ME_KEY } from "@/features/F10/account/use-me";

/** 会社名（前後の空白を除く）。まだ読めていない・無いときは空の字 */
export function useCompanyName(): string {
  const who = useQuery({ queryKey: ["me"], queryFn: me, ...ONCE });
  return (who.data as { workspace_name?: string | null } | undefined)?.workspace_name?.trim() ?? "";
}

/** 会社のロゴ（K-1690）。url＝画像（無ければ null）・coming＝画像がある会社だが、まだ url が来ていない（その間は字も出さない）。
 *  外枠の答えを見るだけで、ここからは読みに行かない（enabled: false） */
export function useCompanyLogo(): { url: string | null; coming: boolean } {
  const shell = useQuery({ queryKey: SHELL_KEY, queryFn: () => readShell("members"), ...ONCE, enabled: false });
  return {
    url: shell.data?.workspace.logo_url ?? null,
    coming: shell.isPending && readShellView()?.workspace.logo === true,
  };
}

/** 設定で会社名・ロゴを直した直後に、ほかのタブの帯と外枠も新しい物にする関数（読み直さない・K-1690）。
 *  切り替えの一覧（ME_KEY）は、次に開いたときに読み直す */
export function usePatchCompany(): (next: { name?: string; logo_url?: string }) => void {
  const qc = useQueryClient();
  return (next) => {
    const { name } = next;
    if (name !== undefined)
      qc.setQueryData<Record<string, unknown>>(["me"], (a) => (a ? { ...a, workspace_name: name } : a));
    qc.setQueryData<ShellData>(SHELL_KEY, (a) => (a ? { ...a, workspace: { ...a.workspace, ...next } } : a));
    void qc.invalidateQueries({ queryKey: ME_KEY, refetchType: "none" });
  };
}
