// 道の表（K-1341・K-1342）：道の形 → 外枠の今いる項目（screen）。根の ShellHost がこの表で外枠を描く道を決める。
// 書き方は 1 行 1 組（K1341-SITE-003・K1342-SITE-002 が字で読む）。道の形は lib/routes.ts と同じ（/tickets/:id）。
// 入る前の /help と運営の /ops は入れない（頁が今までどおり外枠を自分で描く・または描かない）。
import type { TicketShellProps } from "@/features/F4/create-ticket/ticket-shell";

type Screen = TicketShellProps["screen"];

export const SHELL_FRAMES: readonly (readonly [string, Screen])[] = [
  // K-1341（前半の 11 画面）
  ["/tickets", "tickets"],
  ["/tickets/:id", "tickets"],
  ["/tickets/:id/versions", "tickets"],
  ["/approvals", "approvals"],
  ["/ai", "ai-activity"],
  ["/ai/done", "ai-activity"],
  ["/ai/talk", "clone-chat"],
  ["/setup/bridge", "bridge-setup"],
  ["/settings/credentials", "credentials"],
  ["/knowledge", "knowledge"],
  ["/knowledge/:id", "knowledge"],
  ["/workspace/ticket-settings", "masters"],
  ["/mfa-setup", "mfa-setup"],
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
];

/** 道の形（:id）の 1 区切りがどの値にも合う照らし方 */
function matches(pattern: string, pathname: string): boolean {
  const want = pattern.split("/");
  const got = pathname.replace(/\/+$/, "").split("/");
  if (want.length !== got.length) return false;
  return want.every((seg, i) => seg.startsWith(":") || seg === got[i]);
}

/** 今の道の外枠の今いる項目。表に無い道は null（ShellHost は外枠を描かない） */
export function frameOf(pathname: string): Screen | null {
  const path = pathname === "" ? "/" : pathname;
  const hit = SHELL_FRAMES.find(([pattern]) => matches(pattern, path));
  return hit ? hit[1] : null;
}
