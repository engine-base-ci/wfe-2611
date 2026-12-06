// K-1522 カード「実行の進み」の押す動き（useRunCard）。主とつなぐのは K-1519 の useCard("run") の host だけ。
//   頼む＝会話に文を送るだけ（Kaname の道具は呼ばない・始めるのは Claude の run_start）。
//   止める＝run_stop で Kaname に止めた印 → 付いたら会話に「止めて」→ run_get で読み直す（印が付かなければ文を送らない）。
//   読み直し＝送った後・進んでいる・聞いている間だけ 10 秒ごとに run_get（refetch は棒に戻るので使わず、答えはここで持つ）。
//   答えは出した順の番号を持ち、後に出した物の答えが先に来ていたら古い答えを捨てる。カードが呼ぶ道具は run_get と run_stop だけ。
import { useCallback, useEffect, useRef, useState } from "react";
import type { CardState } from "../../build/host";
import { kanameUrl, webBaseOf } from "../../build/links";
import type { ToolResultLike } from "../../build/outcome";
import { POLL_STATES, T, parseView, readRun, type ActKey, type RunShow, type TicketPart } from "./run-view";

const POLL_MS = 10_000;
const GAVE_UP: ToolResultLike = { isError: true, structuredContent: { status: 0, code: "HOST_CALL_FAILED" } };

export interface Flash {
  kind: "error" | "sent";
  text: string;
}

export interface RunCardModel {
  show: RunShow;
  /** Kaname の画面の元（無い間は Kaname を開く操作を押せない） */
  web: string | null;
  /** 待っている押す物（その Act を押せなくし、カードを aria-busy に） */
  pending: ActKey | null;
  flash: Flash | null;
  /** 記録を広い形で開けるか（偽なら「Kaname で記録を開く」で Kaname を開く） */
  wideLogs: boolean;
  press(key: ActKey): void;
}

interface Answer {
  result: ToolResultLike;
  seq: number;
}

const ticketIdOf = (input: Record<string, unknown> | null): string | null =>
  input && typeof input.ticket_id === "string" ? input.ticket_id : null;

/** 写す：主の iframe が写しの許しを持たない時は隠した textarea と execCommand で写す */
async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.append(ta);
    ta.select();
    const ok = document.execCommand("copy");
    ta.remove();
    return ok;
  }
}

export function useRunCard(card: CardState): RunCardModel {
  const host = card.host;
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [web, setWeb] = useState<string | null>(null);
  const [lastTicket, setLastTicket] = useState<TicketPart | null>(null);
  const [sent, setSent] = useState<{ runId: string | null; at: Date } | null>(null);
  const [sendFailed, setSendFailed] = useState(false);
  const [copied, setCopied] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [stopFailed, setStopFailed] = useState(false);
  const [refused, setRefused] = useState(false);
  const [pending, setPending] = useState<ActKey | null>(null);
  const [flash, setFlash] = useState<Flash | null>(null);
  const seqRef = useRef(0);
  const appliedRef = useRef(0);
  const busyRef = useRef(false);
  const sentRef = useRef(sent);
  sentRef.current = sent;

  /** 答えを 1 つ受ける（出した順の番号が前に受けた物より古ければ捨てる） */
  const apply = useCallback((result: ToolResultLike, seq: number) => {
    if (seq <= appliedRef.current) return;
    appliedRef.current = seq;
    setAnswer({ result, seq });
    const base = webBaseOf(result);
    if (base !== null) setWeb(base);
    const v = result.isError === true ? null : parseView(result.structuredContent);
    if (!v) return;
    setLastTicket(v.ticket);
    setSendFailed(false);
    const s = sentRef.current;
    if (s && (v.run?.id ?? null) !== s.runId) setSent(null);
    if (!v.run || (v.run.status !== "running" && v.run.status !== "asking")) {
      setConfirm(false);
      setStopFailed(false);
    }
  }, []);

  // 主が渡した道具の答え（Claude が呼んだ run_get・run_start・run_progress・run_result）
  useEffect(() => {
    if (card.result) apply(card.result, ++seqRef.current);
  }, [card.result, apply]);

  const inputTicketId = ticketIdOf(card.input);
  const lastTicketIdRef = useRef<string | null>(null);
  lastTicketIdRef.current = lastTicket?.id ?? null;
  const reread = useCallback(async () => {
    if (!host) return;
    const seq = ++seqRef.current;
    const r = await host.callTool("run_get", { ticket_id: inputTicketId ?? lastTicketIdRef.current });
    apply(r, seq);
  }, [host, inputTicketId, apply]);

  // 経過の字は描くたびの今で決める（答えが来るたびに描き直す）
  // 主が取りやめた・つなげなかった時は、答えが無くても棒のままにせず「読めない」（もう一度読むで run_get）
  const gaveUp = card.phase === "cancelled" || card.phase === "failed";
  const shown = answer?.result ?? (gaveUp ? GAVE_UP : null);
  const show = readRun(shown, {
    now: new Date(),
    inputTicketId,
    sent,
    sendFailed,
    copied,
    confirm,
    stopFailed,
    records: card.view.displayMode === "fullscreen",
    lastTicket,
  });

  // 読み直し（決めた状態の間だけ・状態が替わるまで同じ時計）
  const pollOn = host !== null && POLL_STATES.has(show.state);
  const rereadRef = useRef(reread);
  rereadRef.current = reread;
  useEffect(() => {
    if (!pollOn) return;
    const t = setInterval(() => void rereadRef.current(), POLL_MS);
    return () => clearInterval(t);
  }, [pollOn, show.state]);

  const wideLogs = card.view.canFullscreen && !card.view.mobile && !refused;

  const run = useCallback(async (key: ActKey, job: () => Promise<void>) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setPending(key);
    setFlash(null);
    try {
      await job();
    } finally {
      busyRef.current = false;
      setPending(null);
    }
  }, []);

  const openPath = useCallback(
    async (path: string) => {
      if (!host || web === null) return;
      // 主が JSON-RPC の誤りで断っても開けなかったと同じに扱う（知らせを出す）
      const ok = await host.openLink(kanameUrl(web, path)).catch(() => false);
      if (!ok) setFlash({ kind: "error", text: T.openFailed });
    },
    [host, web],
  );

  const ticketPath = `/tickets/${encodeURIComponent(show.ticketId ?? "")}`;

  const ask = useCallback(async () => {
    if (!host || !show.prompt) return;
    const runId = show.runId;
    const ok = await host.sendMessage(show.prompt);
    if (ok) {
      setSent({ runId, at: new Date() });
      setSendFailed(false);
    } else {
      setSendFailed(true);
      setCopied(false);
    }
  }, [host, show.prompt, show.runId]);

  const stop = useCallback(async () => {
    if (!host || !show.runId) return;
    const r = await host.callTool("run_stop", { run_id: show.runId });
    const raw = r.structuredContent?.status;
    const status = typeof raw === "number" ? raw : 0;
    if (r.isError === true && ![401, 403, 404, 409].includes(status)) {
      setStopFailed(true);
      setConfirm(false);
      return;
    }
    setStopFailed(false);
    setConfirm(false);
    if (r.isError !== true && show.stopText) {
      const ok = await host.sendMessage(show.stopText);
      if (!ok) setFlash({ kind: "error", text: T.stopSendFailed });
    }
    await reread();
  }, [host, show.runId, show.stopText, reread]);

  const openLogs = useCallback(async () => {
    if (!host) return;
    if (!wideLogs) return openPath(ticketPath);
    // 偽・投げた（JSON-RPC の誤り）は主が断った：面に替えず、次からは Kaname で記録を開く
    const ok = await host.requestDisplayMode("fullscreen").catch(() => false);
    if (!ok) setRefused(true);
  }, [host, wideLogs, openPath, ticketPath]);

  const copy = useCallback(async () => {
    if (!show.prompt) return;
    const ok = await copyText(show.prompt);
    if (ok) setCopied(true);
    setFlash(ok ? { kind: "sent", text: T.copied } : { kind: "error", text: T.copyFailed });
  }, [show.prompt]);

  const press = useCallback(
    (key: ActKey) => {
      switch (key) {
        case "ask":
        case "again":
          return void run(key, ask);
        case "stop":
          setFlash(null);
          return setConfirm(true);
        case "cancel":
          return setConfirm(false);
        case "stopYes":
        case "stopAgain":
          return void run(key, stop);
        case "reread":
          return void run(key, reread);
        case "logs":
          return void run(key, openLogs);
        case "copy":
          return void run(key, copy);
        case "login":
          return void run(key, () => openPath("/login"));
        case "open":
        case "approve":
        case "write":
          return void run(key, () => openPath(ticketPath));
      }
    },
    [run, ask, stop, reread, openLogs, copy, openPath, ticketPath],
  );

  return { show, web, pending, flash, wideLogs, press };
}
