// 日の小窓の「この日が期限のチケットを作る」（K-1961）：作る面を道の印（?new=1&title=…&due=YYYY-MM-DD）で開く道と、押せない訳。
//   口は呼ばない。作るのは作る面（F4）で、ここは題名とその日を渡すだけ。期限は今日より前にできないので、過ぎた日の小窓では押せない

/** 過ぎた日の小窓で「作る」を押せない訳（押せる日は undefined） */
export const dayCreateOff = (day: string, today: string): string | undefined =>
  day < today ? "過ぎた日は期限にできません" : undefined;

/** 作る面の道：いまの道（href）に new・due（と題名）を足す。見え方（view）・グループ（scope）は残し、下書きの印は外す */
export const dayCreatePath = (href: string, day: string, title: string): string => {
  const u = new URL(href);
  const t = title.normalize("NFKC").trim();
  u.searchParams.set("new", "1");
  u.searchParams.delete("draft");
  if (t) u.searchParams.set("title", t);
  else u.searchParams.delete("title");
  u.searchParams.set("due", day);
  return `${u.pathname}${u.search}`;
};
