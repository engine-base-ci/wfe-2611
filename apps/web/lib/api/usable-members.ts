// 担当に選べる人の読み方（K-1676）。担当者を選ぶ画面（チケットを作る面・一覧の帯・決定を足す小窓・届いた依頼）が同じ物を使う。
//   口が 200 人で切る前に、使える人だけに絞る（listMembers の usable=true：止めた人・抜けた人・ゲスト・人以外を DB で外す）。
//   前は 200 人で切った後に画面で外していたので、外した分だけ選べる人が減った。
//   画面の側でも外す（usable を知らない前の API が答えても、選べない人を出さない）。200 人を超える会社の「探す」はまだ無い（見た目の決めの後）

export const USABLE_MEMBERS_QUERY = { limit: 200, usable: "true" } as const;

export interface MemberRow {
  id: string;
  display_name: string;
  deleted_at?: string | null;
  suspended_at?: string | null;
  kind_id?: string;
  role_id?: string | null;
}

/** 口の答えから、担当に選べる人だけを口の並びのまま残す（消した・止めた・人以外・ゲストを外す）。並びでない答えは空 */
export function usablePeople(data: unknown): MemberRow[] {
  const rows = Array.isArray(data) ? (data as MemberRow[]) : [];
  return rows.filter(
    (m) => !m.deleted_at && !m.suspended_at && (m.kind_id ?? "human") === "human" && m.role_id !== "requester",
  );
}
