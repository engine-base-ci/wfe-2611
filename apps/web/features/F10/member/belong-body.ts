// 所属の編集・外すで口 updateMemberGroups に送る体（K-1702・K-812）。画面の外の純粋な関数。
//   主を替えるとき、前の主は add_scope_ids に入れないと外れる。もう居るグループの役割は口が保ち、新しく入るグループには今の役割を role_key で送る
import type { GroupsBody } from "./use-member-groups";
import type { BelongGroup, GroupRole } from "./types";

const ROLE_KEY: Record<GroupRole, NonNullable<GroupsBody["role_key"]>> = {
  マネージャー: "manager",
  メンバー: "member",
  閲覧のみ: "viewer",
};

/** その場の編集。g＝編集しているグループ・to＝選んだグループの id・main＝主にする印・all＝その人の全部の所属。変わらなければ null */
export function editBody(g: BelongGroup, to: string, main: boolean, all: readonly BelongGroup[]): GroupsBody | null {
  const moved = to !== g.id;
  const role = moved ? { role_key: ROLE_KEY[g.role] } : {};
  // 主のグループを別のグループに替える：前の主（g）は口が外す
  if (g.primary) return moved ? { primary_scope_id: to, ...role } : null;
  if (main) {
    const old = all.find((x) => x.primary);
    return {
      primary_scope_id: to,
      ...(old ? { add_scope_ids: [old.id] } : {}),
      ...(moved ? { remove_scope_ids: [g.id] } : {}),
      ...role,
    };
  }
  return moved ? { add_scope_ids: [to], remove_scope_ids: [g.id], ...role } : null;
}

/** 会社そのもののグループは、内部の名前でなく会社の名前で呼ぶ（所属していない人の選び肢・知らせ・兼ねる小窓でも同じ） */
export const groupNamer =
  (companyId: string | null | undefined, companyName: string) =>
  (g: { id: string; name: string }): string =>
    g.id === companyId ? companyName : g.name;

/** 外した後に見える範囲の 1 文。会社の所属が残れば、どのグループの物も見られるまま（見える範囲＝所属ごとの「そのグループと下のグループ」の和） */
export function removeEffect(
  g: BelongGroup,
  rest: readonly BelongGroup[],
  companyId: string | null,
  name: string,
): string {
  if (g.id === companyId) return "会社全体のチケットは見えなくなり、残るグループのチケットだけ見られます";
  if (rest.some((x) => x.id === companyId)) return `${name}のチケットは、会社全体の所属で引き続き見られます`;
  return `${name}のチケットが見えなくなります`;
}

/** 外す。主のグループは次の主（next）を一緒に送る */
export const removeBody = (g: BelongGroup, next: string): GroupsBody =>
  g.primary ? { primary_scope_id: next } : { remove_scope_ids: [g.id] };
