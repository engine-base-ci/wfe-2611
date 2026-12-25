// グループの行の「…」の中身（K-1914）。お気に入りは DB と口ができてから足す
export interface GroupMenuInput {
  /** グループの行の行き先 */
  href: string;
  /** 行き先がまだ効かない（概要を出さない） */
  pending?: boolean | undefined;
  /** このグループにチケットを作る道。書けないグループには無い */
  createHref?: string | undefined;
}
export interface GroupMenuItem {
  key: "open" | "create" | "copy";
  label: string;
  href: string;
}

export function groupMenuItems(g: GroupMenuInput): GroupMenuItem[] {
  const open: GroupMenuItem[] = g.pending ? [] : [{ key: "open", label: "概要を開く", href: g.href }];
  const create: GroupMenuItem[] = g.createHref
    ? [{ key: "create", label: "このグループにチケットを作る", href: g.createHref }]
    : [];
  return [...open, ...create, { key: "copy", label: "リンクを写す", href: g.href }];
}

/** このグループを選んだ形で作る面を開く道 */
export const createHrefOf = (scopeId: string): string => `/tickets?new=1&scope=${encodeURIComponent(scopeId)}`;

/** 作る面の最初のグループ：道の scope が書けるグループにあればそれ、無ければ最初のグループ */
export function seedScopeOf(scopes: readonly { id: string }[], seed: string | undefined): string | null {
  const hit = seed ? scopes.find((s) => s.id === seed) : undefined;
  return hit?.id ?? scopes[0]?.id ?? null;
}
