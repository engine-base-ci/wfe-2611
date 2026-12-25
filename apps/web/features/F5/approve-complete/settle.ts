// 書いた後に手元の答えを合わせる（K-1671）。アプリの中の移りで頁を丸ごと読み直さなくなったので、左のメニューの数（外枠の答え）と、
//   移った先・戻った先に残っている前の答えを、書いた所・移る所で合わせる。
//   外枠の口 getShell は「1 画面 1 回」（K1341-UI-006）のまま：頁の移りでは読まず、数が変わる書き込みの後だけ 1 回読む
import type { QueryClient } from "@tanstack/react-query";
import { SHELL_KEY, readShell } from "@/features/F4/create-ticket/ticket-shell";
import { getToken } from "@/lib/api/client";

/** 承認待ちの一覧（承認待ちの画面）の問い合わせの鍵 */
export const queueKey = ["k63", "queue"] as const;
/** 分身の部屋の「ようす」の問い合わせの鍵の頭（room/use-clone.ts） */
export const ROOM_KEY = ["k755"] as const;

let latest = 0;

/** 外枠の答え（承認待ちの数・グループの件数・ベルの数）を 1 回読んで合わせる。まだ外枠を読んでいなければ何もしない。
 *  読めなければ前の答えのまま（失敗の状態にすると左のメニューが空になる）、次に使う時に読み直す印だけ付ける。待つのは要らない（void で呼ぶ） */
export async function settleShell(qc: QueryClient, screen: string): Promise<void> {
  if (qc.getQueryData(SHELL_KEY) === undefined) return;
  latest += 1;
  const mine = latest;
  const asked = getToken();
  // 後から始めた読みが在る・ログインした人が替わった・器が空になった（ログアウト）なら入れない
  const stale = () => mine !== latest || asked !== getToken() || qc.getQueryData(SHELL_KEY) === undefined;
  try {
    const data = await readShell(screen);
    if (!stale()) qc.setQueryData(SHELL_KEY, data);
  } catch {
    if (!stale()) await qc.invalidateQueries({ queryKey: SHELL_KEY, exact: true, refetchType: "none" });
  }
}

/** 承認・差し戻し・止める・取り下げ・完了・渡しの答えの後（口の答え r を渡す）。
 *  決まった（2xx）・もう決まっていた（409）・無くなっていた（404）なら数が変わっている。ほかの断りでは何もしない */
export function settleDecided(
  qc: QueryClient,
  screen: "approvals" | "tickets",
  r: { ok: boolean; status: number },
): void {
  if (!r.ok && r.status !== 409 && r.status !== 404) return;
  void settleShell(qc, screen);
  void qc.invalidateQueries({ queryKey: ROOM_KEY, refetchType: "none" });
  // 詳細で決めた後に承認待ちへ戻ると、決めた行が前の答えのまま一瞬出る。一覧を見ていない時は、その答えを捨てる
  const shown = qc.getQueryCache().findAll({ queryKey: queueKey, type: "active" }).length > 0;
  if (!shown) qc.removeQueries({ queryKey: queueKey });
}

/** チケットへ移る前：そのチケット（と承認）の id を鍵に持つ、今は見ていない答えを捨てる（前に開いた時の古い中身を出さない） */
export function dropTicket(qc: QueryClient, ...ids: string[]): void {
  qc.removeQueries({ type: "inactive", predicate: (q) => q.queryKey.some((k) => ids.includes(k as string)) });
}
