// 画面のログインの解決が null を返したとき、どの理由で解けなかったかを要求の頭（Headers）ごとに覚える（K-1545）。
//   401 の理由の 1 行（apps/api の logUnresolved401）が読む。覚えるのは理由の種と id の伏せた形だけ（印・IP・UA・メールは持たない）。
//   解けた道では何もしない（set も sha256 もしない・K-237）。鍵は要求の頭なので、要求が終われば消える（WeakMap）
import { createHash } from "node:crypto";

/** 解けなかった理由の種：部品のセッションが無い／session_check が行を返さない／運営の印が許さない値 */
export type SessionMissReason = "auth_session_missing" | "session_check_empty" | "ops_not_allowed";

export interface SessionMiss {
  readonly reason: SessionMissReason;
  /** public.sessions の member_id の伏せた形（分からなければ null） */
  readonly member: string | null;
  /** 部品の人の id（kaname_auth の userId）の伏せた形（分からなければ null） */
  readonly authUser: string | null;
}

/** id の伏せた形：# ＋ sha256 の 16 進の頭 12 桁（signup.ts の mailTag に揃える・元に戻せない） */
export const idTag = (id: string): string => "#" + createHash("sha256").update(id).digest("hex").slice(0, 12);

const misses = new WeakMap<Headers, SessionMiss>();

/** 解けなかった理由をその要求の頭に覚える */
export function noteSessionMiss(h: Headers, m: SessionMiss): void {
  misses.set(h, m);
}

/** その要求の頭に覚えた理由（無ければ undefined） */
export function sessionMissOf(h: Headers): SessionMiss | undefined {
  return misses.get(h);
}

/** 写しの頭（from）で覚えた理由を元の頭（to）に移す。from に無ければ何もしない */
export function carrySessionMiss(from: Headers, to: Headers): void {
  const m = misses.get(from);
  if (m) misses.set(to, m);
}
