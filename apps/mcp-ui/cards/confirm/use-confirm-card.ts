// K-1521 確かめのカード：器とのやり取り（K-1519 の useCard("confirm") の上）。
//   答えを受けて形を決め、押す（tools/call 1 回・送る間は呼ばない）・もう一度読む（refetch）・出し直しを頼む（ui/message）・
//   開く（ui/open-link）。控え（前の下書き・押した答え）は localStorage に書くが、使えなくても止めない（Claude の iframe は別の元で投げることが多い）。
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useCard, type DisplayMode } from "../../lib/host";
import { kanameUrl, webBaseOf } from "../../lib/links";
import type { ToolResultLike } from "../../lib/outcome";
import { isBatch, mergeResult } from "./confirm-batch";
import {
  confirmTool,
  confirmView,
  lastKey,
  lastOf,
  memoryKey,
  pressCall,
  redraftText,
  rereadCall,
  type CardMemory,
  type ConfirmAct,
  type ConfirmView,
  type Phase,
  type ToolReply,
} from "./confirm-shape";

export type ActKey = ConfirmAct["key"];
export type ConfirmHandlers = Partial<Record<ActKey, () => void>>;
export interface ConfirmCardModel {
  view: ConfirmView;
  on: ConfirmHandlers;
  /** 会話に送れなかった時の字（Acts の error） */
  error: string | null;
  /** カードの根の形（主の pip は inline の形で描く・K-1519 の Card は inline か fullscreen） */
  mode: "inline" | "fullscreen";
}

const cardModeOf = (m: DisplayMode): "inline" | "fullscreen" => (m === "fullscreen" ? "fullscreen" : "inline");

const SEND_FAILED = "会話に送れませんでした。もう一度押してください";
const EMPTY_MEMORY: CardMemory = { last: null, done: null };
const ABSOLUTE = /^https?:\/\//;

/** K-1519 の答えの形 → 形を決める側の答えの形（本文は字の組だけ） */
function toReply(r: ToolResultLike | null): ToolReply | null {
  if (r === null) return null;
  const content = (r.content ?? []).flatMap((x) => {
    if (typeof x !== "object" || x === null) return [];
    const o = x as { type?: unknown; text?: unknown };
    return typeof o.type === "string"
      ? [{ type: o.type, ...(typeof o.text === "string" ? { text: o.text } : {}) }]
      : [];
  });
  return {
    ...(r.isError === undefined ? {} : { isError: r.isError }),
    ...(r.structuredContent === undefined ? {} : { structuredContent: r.structuredContent }),
    content,
  };
}

function storage(): Storage | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}
function readJson(key: string): unknown {
  try {
    const raw = storage()?.getItem(key);
    return raw ? (JSON.parse(raw) as unknown) : null;
  } catch {
    return null;
  }
}
function writeJson(key: string, value: unknown): void {
  try {
    storage()?.setItem(key, JSON.stringify(value));
  } catch {
    // 控えは端末の中の補い。書けなくてもカードは止めない（下書きと「作る」はそのまま出る）
  }
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

function readMemory(tool: string | null, args: Record<string, unknown> | null, reply: ToolReply | null): CardMemory {
  if (tool === null || reply === null) return EMPTY_MEMORY;
  const done = readJson(memoryKey(tool, args, reply));
  const last = readJson(lastKey(tool));
  return {
    done:
      isObj(done) && isObj(done["reply"]) && typeof done["at"] === "string"
        ? { reply: done["reply"] as ToolReply, at: done["at"] }
        : null,
    last:
      isObj(last) && isObj(last["input"])
        ? { target: typeof last["target"] === "string" ? last["target"] : null, input: last["input"] }
        : null,
  };
}

/** 画面の元が無い時は開く・ログインを押せない形にする（open_url の住所はそのまま開ける） */
function withBase(view: ConfirmView, base: string | null): ConfirmView {
  if (base !== null) return view;
  return {
    ...view,
    acts: view.acts.map((a) =>
      (a.key === "open" || a.key === "login") && !ABSOLUTE.test(a.path ?? "") ? { ...a, off: true } : a,
    ),
  };
}

export function useConfirmCard(): ConfirmCardModel {
  const card = useCard("confirm");
  const [phase, setPhase] = useState<Phase>({ at: "shown" });
  const [error, setError] = useState<string | null>(null);
  const busy = useRef(false);
  // 押した答えを受けた時刻。押した後の記録の時刻はこれに留める（描き直しで動かさない・控えの at と同じ時刻）
  const pressedAt = useRef<Date | null>(null);
  // 何件かの道具（K-1608）の前の答え。できなかった行だけを送り直し、できた行と合わせて見せるために留める
  const lastResult = useRef<ToolReply | null>(null);

  const reply = useMemo(() => (card.phase === "ready" ? toReply(card.result) : null), [card.phase, card.result]);
  const args = card.phase === "ready" ? card.input : (card.input ?? null);
  const tool = confirmTool(card.tool, reply);
  const memory = useMemo(() => readMemory(tool, args, reply), [tool, args, reply]);

  // 答えが替わった（読み直した）ら押す前に戻し、今の下書きを前の下書きとして控える（読んだ後に書く）
  useEffect(() => {
    setPhase({ at: "shown" });
    setError(null);
    lastResult.current = null;
    if (tool === null) return;
    const last = lastOf(tool, args, reply);
    if (last !== null) writeJson(lastKey(tool), last);
  }, [tool, args, reply]);

  const stopped = card.phase === "cancelled" ? "cancelled" : card.phase === "failed" ? "failed" : null;
  const base = webBaseOf(card.result);
  const now = phase.at === "pressed" && pressedAt.current !== null ? pressedAt.current : new Date();
  const view = withBase(confirmView({ tool: card.tool, args, reply, phase, stopped, now, memory }), base);

  const press = useCallback(async () => {
    const host = card.host;
    // 何件かの道具は、前の答え（押した後・控え）にできなかった行が在れば、その行だけを送る
    const after = tool !== null && isBatch(tool) ? (lastResult.current ?? memory.done?.reply ?? null) : null;
    const call = tool === null ? null : pressCall(tool, reply, after);
    if (busy.current || host === null || call === null || tool === null) return;
    busy.current = true;
    setPhase({ at: "sending" });
    const got = toReply(await host.callTool(call.name, call.arguments)) ?? {};
    busy.current = false;
    if (got.structuredContent?.["code"] === "HOST_CALL_FAILED") {
      setPhase({ at: "lost" });
      return;
    }
    const r = isBatch(tool) ? mergeResult(after, got) : got;
    lastResult.current = r;
    const at = new Date();
    pressedAt.current = at;
    setPhase({ at: "pressed", reply: r });
    if (r.isError !== true) writeJson(memoryKey(tool, args, reply), { reply: r, at: at.toISOString() });
  }, [card.host, tool, reply, args, memory]);

  const reread = useCallback(() => {
    if (tool === null) return;
    const call = rereadCall(tool, args);
    void card.refetch(call.name, call.arguments);
  }, [card, tool, args]);

  const redraft = useCallback(async () => {
    const host = card.host;
    if (busy.current || host === null || tool === null) return;
    busy.current = true;
    setError(null);
    const ok = await host.sendMessage(redraftText(tool, reply));
    busy.current = false;
    if (!ok) setError(SEND_FAILED);
  }, [card.host, tool, reply]);

  const open = useCallback(
    (key: "open" | "login") => {
      const host = card.host;
      const act = view.acts.find((a) => a.key === key);
      if (host === null || act === undefined || act.off || act.path === undefined) return;
      if (ABSOLUTE.test(act.path)) {
        void host.openLink(act.path);
        return;
      }
      if (base === null) return;
      void host.openLink(kanameUrl(base, act.path, act.query));
    },
    [card.host, view.acts, base],
  );

  const on: ConfirmHandlers = {
    open: () => open("open"),
    login: () => open("login"),
    press: () => void press(),
    retry: () => void press(),
    reread,
    redraft: () => void redraft(),
  };
  return { view, on, error, mode: cardModeOf(card.view.displayMode) };
}
