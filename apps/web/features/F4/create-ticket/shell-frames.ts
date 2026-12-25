// 社内の外枠を根の 1 か所（ShellHost）に置く道の表（K-1341）。道の形 → 外枠の今いる項目（screen）。
//   ここに在る道では、外枠（TicketShell）を根の ShellHost が描き、頁が替わっても外枠の要素は残す（中身だけ替える）。
//   ここに無い道では、頁の部品が今までどおり自分で外枠を描く（開発用の見本の頁・入る前の /help・運営の場所）。
//   道の形は lib/routes.ts と同じ書き方（:id は 1 つの区切り）。道は頁のファイル（apps/web/app/**/page.tsx）から写した。
//   1 行 1 組の並び（K1341-SITE-003・K1342-SITE-002 が字で読む）。K-1341 の 13 組の後ろに K-1342 の 14 組
import type { TicketShellProps } from "./ticket-shell";

export type ShellScreen = TicketShellProps["screen"];

export const SHELL_FRAMES: readonly (readonly [string, ShellScreen])[] = [
  ["/tickets", "tickets"],
  ["/tickets/:id", "tickets"],
  ["/tickets/:id/versions", "tickets"],
  ["/approvals", "approvals"],
  ["/ai", "ai-activity"],
  ["/ai/done", "ai-activity"],
  ["/ai/talk", "clone-chat"],
  ["/setup/bridge", "bridge-setup"],
  ["/settings/credentials", "credentials"],
  ["/mfa-setup", "mfa-setup"],
  ["/knowledge", "knowledge"],
  ["/knowledge/:id", "knowledge"],
  ["/workspace/ticket-settings", "masters"],
  // K-1342（残りの 11 画面）
  ["/account", "account"],
  ["/notifications", "account"],
  ["/members", "members"],
  ["/members/:id", "member-detail"],
  ["/audit", "audit"],
  ["/settings/company", "company-settings"],
  ["/requests", "requests"],
  ["/requests/:id", "requests"],
  ["/billing", "billing"],
  ["/notices", "notices"],
  ["/notices/:id", "notices"],
  ["/inquiry", "notices"],
  ["/inquiry/:id", "notices"],
  ["/settings/template-updates", "masters"],
  // K-1690（漏れていた 1 画面：ここに無いと、このタブへ移るたびに外枠ごと作り直していた）
  ["/workspace/ai", "members"],
];

const escape = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** 道の形 → 照らす正規表現（:id は 1 つの区切り・末尾の / は 1 つまで許す） */
const MATCHERS: readonly (readonly [RegExp, ShellScreen])[] = SHELL_FRAMES.map(([route, screen]) => {
  const body = route
    .split("/")
    .map((part) => (part.startsWith(":") ? "[^/]+" : escape(part)))
    .join("/");
  return [new RegExp(`^${body}/?$`), screen] as const;
});

/** 今の道の外枠の今いる項目。表に無い道は null（ShellHost は外枠を描かない） */
export function frameOf(pathname: string | null | undefined): ShellScreen | null {
  if (!pathname) return null;
  for (const [re, screen] of MATCHERS) if (re.test(pathname)) return screen;
  return null;
}
