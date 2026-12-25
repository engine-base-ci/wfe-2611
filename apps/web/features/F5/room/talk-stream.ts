// 分身の部屋「話す」の流れ（K-762）：streamConversation（K-759）を fetch で読む。合図は ready・change・down・end（reconnect／unauthenticated）。
//   1 ページに 1 本。トークンは見出しに付ける（URL に載せない）。会話の字は流れない（合図だけ）。
//   開いた直後の最初の ready では読み直さない（会話の読みは流れを開いた直後に始まる。同じ口を 1 画面で 2 回呼ばない）。
//   2 回目からの ready と change で onRefresh。同じ瞬間に来た change は 1 回にまとめる。
//   503（E-TALK-020）・down・切れた・読めない → onDown（画面は見に行く形に戻る）。end:reconnect はすぐつなぎ直す。end:unauthenticated → onSignedOut
//   画面が隠れている間は流れを止める（K-1671・onDown は呼ばない）。見えたらすぐ開き直し、つながったら 1 回読む（隠れていた間の分を拾う）。
//     送った直後・答えを受けている最中（busy）は隠れても切らず、終わった後のつなぎ直しの時に止める。使えない流れは、見えた時に 1 回読むだけ（開き直さない）
import { ENDPOINTS } from "@kaname/contracts";
import { pathOf } from "@/lib/api/call";
import { getToken } from "@/lib/api/client";
import { openConversationStream } from "@/lib/conversation-stream";
import { onVisibility, pageHidden } from "./page-visible";

export interface TalkStreamHandlers {
  /** 会話を読み直す（取りこぼしを拾う・変わった） */
  onRefresh: () => void;
  /** 流れが使えない（見に行く形へ）。woke＝見えて開き直した流れのとき（すぐ後に onRefresh が 1 回来る） */
  onDown: (woke: boolean) => void;
  /** 流れがつながった（見に行く形をやめる） */
  onLive: () => void;
  onSignedOut: () => void;
  /** 送った直後・答えを受けている最中か。真の間は、画面が隠れても流れを切らない（K-1671） */
  busy?: () => boolean;
}

const STREAM = ENDPOINTS.find((e) => e.operationId === "streamConversation");

function streamPath(id: string): string {
  if (!STREAM) throw new Error("契約に無い口: streamConversation");
  return pathOf(STREAM.path, { id });
}

type Signal = "ready" | "change" | "down" | "end:reconnect" | "end:unauthenticated" | "other";

/** 合図の 1 かたまり（空行で区切られた event:／data: の行）を読む */
function signalOf(block: string): Signal {
  let event = "";
  let data = "";
  for (const line of block.split("\n")) {
    if (line.startsWith("event:")) event = line.slice(6).trim();
    else if (line.startsWith("data:")) data += line.slice(5).trim();
  }
  if (event === "ready" || event === "change" || event === "down") return event;
  if (event !== "end") return "other";
  try {
    const reason = (JSON.parse(data || "{}") as { reason?: unknown }).reason;
    if (reason === "unauthenticated") return "end:unauthenticated";
  } catch {
    // 形の違う data は reconnect と同じに扱う（つなぎ直して ready で読み直す）
  }
  return "end:reconnect";
}

/** 会話 id の流れを開く。返り値は閉じる関数 */
export function openTalkStream(id: string, h: TalkStreamHandlers): () => void {
  /** 今の流れ（使えない・止めているなら null）。前の流れの遅れた失敗は、ここと違うので無視する */
  let ctrl: AbortController | null = null;
  let closed = false;
  let paused = false;
  let down = false;
  /** 見えて開き直した流れがつながったら（使えなければその時に）1 回読む印 */
  let wake = false;
  let readies = 0;
  let queued = false;
  const refresh = () => {
    if (queued) return;
    queued = true;
    queueMicrotask(() => {
      queued = false;
      if (!closed) h.onRefresh();
    });
  };
  const idle = () => h.busy?.() !== true;
  const rest = () => {
    paused = true;
    ctrl?.abort();
    ctrl = null;
  };
  const lost = (mine: AbortController) => {
    if (closed || ctrl !== mine) return;
    ctrl = null;
    down = true;
    const woke = wake;
    wake = false;
    h.onDown(woke);
    if (woke) refresh();
  };
  const signedOut = (mine: AbortController) => {
    if (closed || ctrl !== mine) return;
    close();
    h.onSignedOut();
  };

  const run = async (mine: AbortController): Promise<void> => {
    const gone = () => closed || ctrl !== mine;
    const headers: Record<string, string> = { accept: "text/event-stream" };
    const token = getToken();
    if (token) headers["authorization"] = `Bearer ${token}`;
    const res = await openConversationStream(streamPath(id), headers, mine.signal);
    if (res.status === 401) return signedOut(mine);
    if (!res.ok || !res.body) return lost(mine);
    const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
    let buf = "";
    for (;;) {
      const { value, done } = await reader.read();
      if (done || gone()) break;
      buf += value.replace(/\r\n/g, "\n");
      let cut = buf.indexOf("\n\n");
      while (cut >= 0) {
        const s = signalOf(buf.slice(0, cut));
        buf = buf.slice(cut + 2);
        cut = buf.indexOf("\n\n");
        if (s === "ready") {
          h.onLive();
          if (readies++ > 0 || wake) refresh();
          wake = false;
        } else if (s === "change") refresh();
        else if (s === "down") {
          void reader.cancel();
          return lost(mine);
        } else if (s === "end:unauthenticated") {
          void reader.cancel();
          return signedOut(mine);
        } else if (s === "end:reconnect") {
          void reader.cancel();
          if (gone()) return;
          if (pageHidden() && idle()) return rest();
          return start();
        }
      }
    }
    lost(mine); // 合図なしで切れた
  };
  const start = () => {
    const mine = new AbortController();
    ctrl = mine;
    void run(mine).catch(() => lost(mine));
  };

  const unwatch = onVisibility((hidden) => {
    if (hidden) {
      if (ctrl && idle()) rest();
    } else if (paused) {
      paused = false;
      wake = true;
      start();
    } else if (down) refresh();
  });
  function close() {
    closed = true;
    unwatch();
    ctrl?.abort();
  }
  if (pageHidden() && idle()) paused = true;
  else start();
  return close;
}
