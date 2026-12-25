"use client";
// 届いた依頼の「チケットを作る」小窓の選び肢を読む（K-930）。担当＝前からの口 listMembers（会社の人）・グループ＝前からの口 listScopes（meta.writable の物だけ）。
//   小窓を開いたときに 1 回ずつ並べて読む。グループは外枠と同じ問い合わせ（SCOPES_KEY）を使い回すので、外枠がもう読んでいれば呼ばない。
//   自分ではやり直さない（読めないときは小窓の「もう一度」で）
import { useQuery } from "@tanstack/react-query";
import { call } from "@/lib/api/call";
import { MEMBER_NAMES_FRESH_MS, REQUEST_MEMBER_NAMES_KEY } from "@/lib/api/member-names";
import { USABLE_MEMBERS_QUERY, usablePeople } from "@/lib/api/usable-members";
import { ONCE, SCOPES_KEY, readScopes } from "@/features/F4/create-ticket/ticket-shell";
import { RequestCallError, SCREEN } from "./use-requests";

export interface Choice {
  id: string;
  name: string;
}
/** 読んでいる・読めた・読めなかった */
export type ChoicesState = "loading" | "ok" | "failed";

export interface CreateChoices {
  members: Choice[];
  scopes: Choice[];
  membersState: ChoicesState;
  scopesState: ChoicesState;
  retryMembers: () => void;
  retryScopes: () => void;
}


async function readMembers(): Promise<Choice[]> {
  const r = await call("listMembers", { query: USABLE_MEMBERS_QUERY, screenId: SCREEN });
  if (!r.ok) throw new RequestCallError(r);
  // 担当に選べるのは、抜けていない・止められていない会社の人だけ（段 4 の作る画面と同じ・口が切る前に絞る・K-1676）。ゲスト（役 requester・K-918）は会社の人でないので外す
  return usablePeople(r.data).map((m) => ({ id: m.id, name: m.display_name }));
}

/** 前に読めた物があれば、読み直しに失敗してもそれで選べる */
const stateOf = (q: { isError: boolean; data: unknown }): ChoicesState =>
  q.data !== undefined ? "ok" : q.isError ? "failed" : "loading";

export function useCreateChoices(open: boolean): CreateChoices {
  const members = useQuery({
    queryKey: REQUEST_MEMBER_NAMES_KEY,
    queryFn: readMembers,
    enabled: open,
    ...ONCE,
    staleTime: MEMBER_NAMES_FRESH_MS,
  });
  const scopes = useQuery({ queryKey: SCOPES_KEY, queryFn: () => readScopes(SCREEN), enabled: open, ...ONCE });
  const writable = new Set(scopes.data?.writable ?? []);
  return {
    members: members.data ?? [],
    scopes: (scopes.data?.rows ?? []).filter((s) => writable.has(s.id)).map((s) => ({ id: s.id, name: s.name })),
    membersState: stateOf(members),
    scopesState: stateOf(scopes),
    retryMembers: () => void members.refetch(),
    retryScopes: () => void scopes.refetch(),
  };
}
