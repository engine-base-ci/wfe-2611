// 届いた招待の小窓・新しいワークスペースの小窓の値（K-1916・K-1917）。口の答え → 画面の行と文。DOM を触らない。
import { CATALOG } from "@kaname/errors/catalog";

export interface InviteRow {
  id: string;
  workspace: string;
  inviter: string;
  /** 期限の字（「12/31 まで」）。読めなければ空 */
  until: string;
}

const text = (v: unknown): string => (typeof v === "string" ? v : "");

/** 「2026-12-31T…」→「12/31 まで」。日付で読めなければ空 */
export function untilOf(iso: unknown): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(text(iso));
  return m ? `${Number(m[2])}/${Number(m[3])} まで` : "";
}

/** 口 listMyInvitations の答え → 行。id の無い行は捨てる */
export function inviteRows(data: unknown): InviteRow[] {
  const list = (data as { invitations?: unknown } | null)?.invitations;
  if (!Array.isArray(list)) return [];
  return list.flatMap((x): InviteRow[] => {
    const r = x as { id?: unknown; workspace_name?: unknown; inviter_name?: unknown; expires_at?: unknown } | null;
    const id = text(r?.id);
    if (id === "") return [];
    return [{ id, workspace: text(r?.workspace_name), inviter: text(r?.inviter_name), until: untilOf(r?.expires_at) }];
  });
}

export const INVITES_EMPTY = "届いている招待はありません";
export const INVITES_UNREAD = "届いた招待を読めませんでした";
export const WORKSPACE_NAME_MAX = 120;

/** 断りの文：口の番号の文があればそれ、無ければ E-PAGE-003 の文 */
export function refusalOf(code: string | undefined): string {
  return (code ? CATALOG[code]?.message : undefined) ?? CATALOG["E-PAGE-003"]?.message ?? "E-PAGE-003";
}

/** 招待を受けられなかった時の文（404 は「もう使えない」） */
export function acceptRefusal(kind: string, code: string | undefined): string {
  return kind === "not_found" ? "この招待はもう使えません" : refusalOf(code);
}

/** 名前を作れる形か（前後の空白を落として 1〜120 字） */
export function workspaceNameOk(raw: string): boolean {
  const n = [...raw.trim()].length;
  return n >= 1 && n <= WORKSPACE_NAME_MAX;
}
