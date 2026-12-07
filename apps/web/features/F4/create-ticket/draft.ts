// 作る面の下書き（K-60 → K-1470・D-128.180）。書いている間はサーバーにもこの PC にも残さない。
//   下書きは「下書きのまま閉じる」を押したときだけサーバーに残す（saveDraft）。続きは下書きから開いたとき（?new=1&draft=<id>）だけ出す（openDraft）。
//   下書きの id は作る面を開くたびに newDraftId で作る（置き場に置かない）。作る口と残す口の両方に同じ id を渡す。
//   この PC の前の形の写し（kaname.ticket-draft:… と kaname.ticket-draft-id:…）は開いたときに消す（clearOldCreateCopies・D-128.182）。
//     詳細の本文の写し kaname.ticket-draft.body.〈id〉（K-447）は残す。ログアウトとログイン切れの消し（lib/api/client の clearDraftCopies）は今のまま
//   中身の形は draft-shape（K-442）。サーバーから読んだ中身は readDraftBody を通す（古い鍵 sections は読み捨てる）
import { isUuid } from "@kaname/contracts";
import { call, type CallResult } from "@/lib/api/call";
import { readDraftBody, type DraftBody } from "./draft-shape";

export type { DraftBody } from "./draft-shape";

/** 前の形（K-60）の作る面の写しの鍵の頭。開いたときに消す */
const OLD_PREFIXES = ["kaname.ticket-draft:", "kaname.ticket-draft-id:"] as const;
/** 下書きを残す口の答えを待つ上限（ミリ秒）。越えたら残せなかったと知らせる */
export const SAVE_WAIT_MS = 5_000;

/** 下書きの id：正式な uuid（契約の isUuid）を毎回作る。置き場には書かない */
export function newDraftId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID();
  return "10000000-1000-4000-8000-100000000000".replace(/[018]/g, (c) =>
    (Number(c) ^ ((Math.random() * 16) >> (Number(c) / 4))).toString(16),
  );
}

/** 置き場の中で前の形の鍵だけを消す。置き場が読めない（非公開の窓）ときは何もしない */
function clearIn(pick: () => Storage): void {
  try {
    const store = pick();
    const keys: string[] = [];
    for (let i = 0; i < store.length; i++) {
      const k = store.key(i);
      if (k && OLD_PREFIXES.some((p) => k.startsWith(p))) keys.push(k);
    }
    for (const k of keys) store.removeItem(k);
  } catch {
    /* 置き場が読めない環境でも作る面は開く */
  }
}

/** この PC の前の形の作る面の写しを、localStorage と sessionStorage の両方から消す（投げない） */
export function clearOldCreateCopies(): void {
  clearIn(() => window.localStorage);
  clearIn(() => window.sessionStorage);
}

/** 下書きの一覧の口の答え（通信の失敗は null）。本人が分かる前から呼べる（作る面の最初の読み込みで同時に呼ぶ・K-235） */
export type DraftList = CallResult<"listMyTicketDrafts"> | null;
export const readDraftList = (): Promise<DraftList> =>
  call("listMyTicketDrafts", { screenId: "tickets" }).catch(() => null);

export type OpenResult = { kind: "ok"; body: DraftBody } | { kind: "missing" } | { kind: "failed" };

/** 下書きから開く：一覧の口の答えからその id の下書きだけを出す（ほかの下書きは出さない）。
 *  形でない id は口を呼ばず missing。一覧に無ければ missing。口の断り・落ち・null は failed */
export async function openDraft(id: string, listed?: Promise<DraftList>): Promise<OpenResult> {
  if (!isUuid(id)) return { kind: "missing" };
  let r: DraftList;
  try {
    r = await (listed ?? readDraftList());
  } catch {
    return { kind: "failed" };
  }
  if (!r || !r.ok) return { kind: "failed" };
  const rows = Array.isArray(r.data) ? (r.data as unknown as { draft_id?: unknown; body?: unknown }[]) : [];
  const hit = rows.find((d) => d.draft_id === id);
  if (!hit || !hit.body || typeof hit.body !== "object") return { kind: "missing" };
  return { kind: "ok", body: readDraftBody(hit.body) };
}

/** 下書きを残した答え。used：もうチケットになった下書き（作る口が消した id・D-129.13） */
export type SaveResult =
  | { kind: "saved"; savedAt: string }
  | { kind: "used" }
  | { kind: "expired" }
  | { kind: "too_large"; message: string | null }
  | { kind: "failed" };

/** 下書きを 1 回残す（「下書きのまま閉じる」から）。打ち切りは setTimeout で数える（画面の時計で進められる・AbortSignal.timeout は使わない） */
export async function saveDraft(id: string, body: DraftBody, timeoutMs = SAVE_WAIT_MS): Promise<SaveResult> {
  const ac = new AbortController();
  const stop = setTimeout(() => ac.abort(), timeoutMs);
  try {
    const r = await call("saveMyTicketDraft", {
      body: { draft_id: id, body: body as Record<string, unknown> },
      screenId: "tickets",
      signal: ac.signal,
    });
    if (r.ok) {
      const savedAt = (r.data as { saved_at?: string | null }).saved_at ?? null;
      return savedAt ? { kind: "saved", savedAt } : { kind: "used" };
    }
    if (r.kind === "unauthenticated") return { kind: "expired" };
    if (r.kind === "too_large") return { kind: "too_large", message: r.message ?? null };
    return { kind: "failed" };
  } catch {
    return { kind: "failed" };
  } finally {
    clearTimeout(stop);
  }
}

/** 下書きを消すのを待つ上限（ミリ秒・残すのと同じ 5 秒・K-1472） */
const DISCARD_WAIT_MS = 5_000;

/** 下書きを消す（K-1472・D-128.183）。残す口を体 { draft_id, discard: true } で 1 回呼ぶ。
 *  本物の消す答えは 201 で body と saved_at が null なので、残すときの「used」の決めは使わない：
 *  201 なら ok・401 は expired・ほか（429・5xx・例外・打ち切り）は failed */
export async function discardDraft(id: string): Promise<"ok" | "failed" | "expired"> {
  // 打ち切りは setTimeout で数える（画面の時計で進められる・AbortSignal.timeout は使わない）
  const ac = new AbortController();
  const stop = setTimeout(() => ac.abort(), DISCARD_WAIT_MS);
  try {
    const r = await call("saveMyTicketDraft", {
      body: { draft_id: id, discard: true },
      screenId: "tickets",
      signal: ac.signal,
    });
    if (r.ok) return "ok";
    return r.kind === "unauthenticated" ? "expired" : "failed";
  } catch {
    return "failed";
  } finally {
    clearTimeout(stop);
  }
}
