// K-1520 Claude の中のカード「1 本を確かめる」の動き（K-1519 の useCard("ticket") の上）。
//   器から道具の入力（ticket_id）と get_ticket の答えを受け、値を出し、run_get を 1 回呼んで「Claude に頼む」を押せるかを決める。
//   呼ぶ道具は get_ticket（読み直しだけ）と run_get の 2 つだけ。「Claude に頼む」は会話に字を送るだけで Kaname に書かない。
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useCard } from "../../lib/host";
import { kanameUrl, webBaseOf } from "../../lib/links";
import {
  TICKET_TEXT,
  askMessage,
  askOf,
  readReply,
  shapeTicket,
  ticketPath,
  type Ask,
  type TicketView,
  type ToolReply,
} from "./ticket-shape";

export type CardModel =
  | { kind: "loading" }
  | { kind: "notfound" }
  | { kind: "error"; retrying: boolean }
  | { kind: "auth" }
  | { kind: "viewPlan" }
  | { kind: "ready"; view: TicketView; ask: Ask; sent: boolean; error: string | null }
  | { kind: "cancelled" }
  | { kind: "failed" };

export interface TicketCardPress {
  ask(): void;
  open(): void;
  openList(): void;
  login(): void;
  retry(): void;
}

export interface TicketCardState {
  model: CardModel;
  /** Kaname の画面の元（答えの _meta["kaname/web"]）。null なら開く系は押せない形 */
  web: string | null;
  press: TicketCardPress;
}

/** run_get の答え（どの get_ticket の答えに対して呼んだかを持つ＝後から届いた前の答えを使わない） */
interface RunState {
  forResult: ToolReply;
  id: string;
  reply: ToolReply;
}

/** 送る・開くの結果（どの get_ticket の答えの時の物かを持つ＝別のチケットの答えが来たら元に戻る） */
interface PressState {
  forResult: ToolReply | null;
  sending: boolean;
  sent: boolean;
  error: string | null;
}

const IDLE: Omit<PressState, "forResult"> = { sending: false, sent: false, error: null };

function modelOf(
  phase: string,
  retrying: boolean,
  reply: ReturnType<typeof readReply> | null,
  view: TicketView | null,
  ask: Ask | null,
  press: Omit<PressState, "forResult">,
): CardModel {
  if (phase === "failed") return { kind: "failed" };
  if (phase === "connecting" || phase === "waiting" || retrying) return { kind: "loading" };
  if (phase === "cancelled") return { kind: "cancelled" };
  if (!reply) return { kind: "loading" };
  if (reply.kind === "notfound") return { kind: "notfound" };
  if (reply.kind === "auth") return { kind: "auth" };
  if (reply.kind === "plan") return { kind: "viewPlan" };
  if (reply.kind === "error" || !view || !ask) return { kind: "error", retrying };
  if (ask.kind === "auth") return { kind: "auth" };
  if (ask.kind === "notfound") return { kind: "notfound" };
  // 送る間は押せない形（理由の字なし）＝待つ間と同じ
  const shown: Ask = press.sending && !press.sent ? { kind: "wait" } : ask;
  return { kind: "ready", view, ask: shown, sent: press.sent, error: press.error };
}

export function useTicketCard(): TicketCardState {
  const { phase, input, result, host, refetch } = useCard("ticket");
  const ticketId = typeof input?.["ticket_id"] === "string" ? input["ticket_id"] : null;
  const web = webBaseOf(result);

  const reply = useMemo(() => (phase === "ready" ? readReply(result) : null), [phase, result]);
  const view = useMemo(() => (reply?.kind === "ok" ? shapeTicket(reply.data, new Date()) : null), [reply]);

  const [run, setRun] = useState<RunState | null>(null);
  const [pressState, setPressState] = useState<PressState>({ forResult: null, ...IDLE });
  const [retrying, setRetrying] = useState(false);
  const calledFor = useRef<ToolReply | null>(null);
  const currentResult = useRef<ToolReply | null>(null);
  const sendingRef = useRef(false);
  const retryRef = useRef(false);
  /** 取りやめからの「もう一度読む」の前の答え。次に届く答えでは run_get を呼ばない（K-1520 の「取りやめ」：run_get を呼ばない）。undefined は無し */
  const noRunAfter = useRef<ToolReply | null | undefined>(undefined);

  // 答えが替わったら run_get をその答えの id で 1 回（完了・読めない・開けないは呼ばない）
  useEffect(() => {
    if (currentResult.current !== result) {
      currentResult.current = result;
      sendingRef.current = false;
    }
    if (noRunAfter.current !== undefined && result !== noRunAfter.current) {
      noRunAfter.current = undefined;
      calledFor.current = result;
      return;
    }
    if (!result || !view || view.done || !host) return;
    if (calledFor.current === result) return;
    calledFor.current = result;
    const forResult = result;
    const id = view.id;
    void host.callTool("run_get", { ticket_id: id }).then((r) => {
      if (currentResult.current !== forResult) return;
      setRun({ forResult, id, reply: r });
    });
  }, [result, view, host]);

  const press = pressState.forResult === result ? pressState : IDLE;
  const runReply: ToolReply | "pending" =
    run && view && run.forResult === result && run.id === view.id ? run.reply : "pending";
  const ask = view ? askOf(view, view.done ? null : runReply, new Date()) : null;
  const model = modelOf(phase, retrying, reply, view, ask, press);

  const openPath = useCallback(
    async (path: string) => {
      if (!host || web === null) return;
      const ok = await host.openLink(kanameUrl(web, path)).catch(() => false);
      if (!ok)
        setPressState((s) => ({
          ...(s.forResult === result ? s : IDLE),
          forResult: result,
          error: TICKET_TEXT.openFailed,
        }));
    },
    [host, web, result],
  );

  const doAsk = useCallback(async () => {
    if (!host || !view || sendingRef.current) return;
    if (press.sent || ask?.kind !== "ok") return;
    sendingRef.current = true;
    setPressState({ forResult: result, sending: true, sent: false, error: null });
    const ok = await host.sendMessage(askMessage(view)).catch(() => false);
    if (currentResult.current !== result) return;
    if (ok) {
      setPressState({ forResult: result, sending: false, sent: true, error: null });
      return;
    }
    sendingRef.current = false;
    setPressState({ forResult: result, sending: false, sent: false, error: TICKET_TEXT.sendFailed });
  }, [host, view, press.sent, ask?.kind, result]);

  const doRetry = useCallback(async () => {
    if (retryRef.current) return;
    retryRef.current = true;
    if (phase === "cancelled") noRunAfter.current = result;
    setRetrying(true);
    try {
      await refetch("get_ticket", ticketId === null ? {} : { ticket_id: ticketId });
    } finally {
      retryRef.current = false;
      setRetrying(false);
    }
  }, [refetch, ticketId, phase, result]);

  const pressFns: TicketCardPress = {
    ask: () => void doAsk(),
    open: () => void openPath(view ? ticketPath(view.id) : ticketId !== null ? ticketPath(ticketId) : "/tickets"),
    openList: () => void openPath("/tickets"),
    login: () => void openPath("/login"),
    retry: () => void doRetry(),
  };

  return { model, web, press: pressFns };
}
