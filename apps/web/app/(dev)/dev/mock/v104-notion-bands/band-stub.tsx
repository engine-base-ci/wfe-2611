"use client";
// v1.0.4 の下絵「Notion の作法の詳細の帯」（K-1485）の口の差し替え。下絵の置き場の中だけで使う（本番の部品は替えない）。
//   ① 問い合わせの入れ物（QueryClient）に、帯が読む答え（["me"]・チケットの詳細・承認の 1 件）を先に詰める
//   ② 帯が走っている間に読み直す口（getTicket の 3 秒ごとの読み直し・承認の 1 件など）は、この置き場の中だけ window.fetch を差し替えて
//      band-data.ts の答えを返す。網には 1 本も出ない（置き場の試験 K1485-UI-001 が /api/ を 599 で数えて 0 を見る）
//   差し替えは子を描く前に入れ、置き場を離れたら元に戻す
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useLayoutEffect, useState, type ReactNode } from "react";
import { ticketKey } from "@/features/F5/approve-complete/band";
import { approvalDetail, detailOf, meAnswer, TICKET_ID, type BandStateKey } from "./band-data";

/** 口の道ごとの答え（帯が読む物だけ。ほかの /api/ は空の一覧） */
function answerOf(key: BandStateKey, path: string): unknown {
  if (path.endsWith("/auth-ext/me")) return meAnswer;
  if (path.includes("/approvals/")) return approvalDetail();
  if (path.endsWith(`/tickets/${TICKET_ID}`)) return detailOf(key);
  return [];
}

function stubFetch(key: BandStateKey): () => void {
  const original = window.fetch;
  window.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const url = new URL(
      typeof input === "string" ? input : input instanceof URL ? input.href : input.url,
      location.href,
    );
    if (!url.pathname.startsWith("/api/")) return original(input, init);
    const body = JSON.stringify({ data: answerOf(key, url.pathname) });
    return new Response(body, { status: 200, headers: { "content-type": "application/json" } });
  };
  return () => {
    window.fetch = original;
  };
}

function seeded(key: BandStateKey): QueryClient {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Infinity, refetchOnWindowFocus: false } },
  });
  qc.setQueryData(["me"], meAnswer);
  qc.setQueryData(ticketKey(TICKET_ID), detailOf(key));
  const a = detailOf(key).approval as { id?: string } | null;
  if (a?.id) qc.setQueryData(["k63", "approval", a.id], approvalDetail());
  return qc;
}

/** 帯の状態 1 つぶんの口の差し替え（子は差し替えを入れた後に描く） */
export function BandStub({ stateKey, children }: { stateKey: BandStateKey; children: ReactNode }) {
  const [qc] = useState(() => seeded(stateKey));
  const [ready, setReady] = useState(false);
  useLayoutEffect(() => {
    const restore = stubFetch(stateKey);
    setReady(true);
    return restore;
  }, [stateKey]);
  return <QueryClientProvider client={qc}>{ready ? children : null}</QueryClientProvider>;
}
