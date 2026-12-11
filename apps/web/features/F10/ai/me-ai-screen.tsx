"use client";
// 自分の設定 › つないだ AI（K-1524・画面 account・道 /account/ai・D-191.8）。同じログインの全部の会社のつなぎを並べ、取り消せる。
//   読み込み中は並びの所だけ棒・読めない時は「読み込めませんでした」と［もう一度］。一覧の下と、まだ無い時にもつなぎ方のカード
import { Bot } from "lucide-react";
import { useState } from "react";
import { Empty, ErrorState, LoadingBody, PAGE_ERROR } from "@/components/k";
import { SettingCard, SettingNote } from "@/components/k/setting-parts";
import { MeShell } from "@/features/F10/account/me-shell";
import { GrantRow, HowCard, useRevokeFlow } from "./ai-parts";
import { rowOf } from "./ai-shape";
import { revokeConnection, useAiConnections } from "./use-ai-connections";

const LOADING = "つないだ AI を読み込んでいます…";
const EMPTY_BODY =
  "Claude に Kaname をつなぐと、Claude から Kaname でできることを、あなたの役割とプランの範囲で使えます（承認と請求・プランは除く）";
const NOTE = "Claude がしたことは、あなたの名前で記録に残る。取り消しても、これまでの記録は消えない";

export function MeAiScreen() {
  const { load, reload } = useAiConnections("mine");
  const flow = useRevokeFlow("mine", revokeConnection, reload);
  const [now] = useState(() => new Date());
  const body = (() => {
    if (load.state === "loading") return <LoadingBody label={LOADING} shape="list" />;
    if (load.state === "error") return <ErrorState code={PAGE_ERROR.loadFailed} acts={[() => void reload()]} />;
    const rows = load.list.connections.map((c) => rowOf(c, now));
    if (rows.length === 0)
      return (
        <>
          {flow.failedBox}
          <Empty icon={<Bot size={20} />} title="まだ AI をつないでいません">
            {EMPTY_BODY}
          </Empty>
          <HowCard />
        </>
      );
    return (
      <>
        {flow.failedBox}
        <SettingCard title="つないだ AI" labelledBy="ai-mine">
          {rows.map((r) => (
            <GrantRow key={r.id} row={r} onRevoke={flow.ask} />
          ))}
          <SettingNote>{NOTE}</SettingNote>
        </SettingCard>
        <HowCard />
      </>
    );
  })();
  return (
    <MeShell current="ai">
      <section className="k-page k-me-page" aria-labelledby="ai-title">
        <header className="k-page-head">
          <h1 id="ai-title">つないだ AI</h1>
          <p className="k-desc">Kaname を使えるようにした AI。取り消すと、その AI はすぐに Kaname を使えなくなる</p>
        </header>
        {body}
      </section>
      {flow.dialog}
    </MeShell>
  );
}
