"use client";
// 承認の確かめのチェックの無い確認項目の四角の見本（K-1311）。置き場の f5 は more の自前の小窓を描き ApprovePending を描かず、
//   本番の組 approve-modal は確認項目 0 件の答えで開くので四角が出ない。ここは頁の中だけの控えに承認の 1 件を入れてから描き、
//   チェックの無い行 2 つの四角の印と字のずれを測る（K1311-UI-002）。口は呼ばない（押さない・控えが古くならない）
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useState } from "react";
import { ApprovePending } from "@/features/F5/checks/approve-pending";

const APPROVAL_ID = "ap-choice-f5";

function makeClient(): QueryClient {
  const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity, retry: false } } });
  client.setQueryData(["k63", "approval", APPROVAL_ID], {
    ticket: { id: "tk-choice-f5" },
    checks: [
      { id: "s1", text: "送る前に PDF を目で見る", checked: false },
      { id: "s2", text: "山田様へのメールの文面を確かめる", checked: false },
    ],
    check_summary: "確認 0 ／ 2 済み",
  });
  return client;
}

export default function ChoiceF5Page() {
  const [client] = useState(makeClient);
  return (
    <QueryClientProvider client={client}>
      <main className="k-root k-page" aria-labelledby="choice-f5-h">
        <h1 id="choice-f5-h">承認の確かめのチェックの無い確認項目の四角（K-1311）</h1>
        <ApprovePending approvalId={APPROVAL_ID} />
      </main>
    </QueryClientProvider>
  );
}
