// v1.0.5 下絵 v105-claude-cards（係 cd1）：Claude の会話の中のカード「1 本を確かめる」（範囲 T11）。
//   purpose：会話の中で 1 本のチケットの今（状態・担当・期限・確認項目の進み・最後の更新）を確かめ、Claude に頼むか Kaname で開く。
//   本番の部品（components/k の ColorTag・Button）と共通の形（../frame）で組む。色・字・角は Claude の CSS 変数だけ（frame.css が向け直す）。
//   カードの中に Kaname の印・ロゴは描かない。値は 5 つ・下の操作 2 つ（Kaname で開く／Claude に頼む）。タブ・中へ入る作りは置かない（深い所は Kaname で開く）。
import type { ReactNode } from "react";
import { ColorTag, colorOf } from "@/components/k";
import { sampleStage } from "@/features/F4/ticket-list/sample-masters";
import { Acts, Card, CardHead, CardSkel, CardState, Facts, type Act, type Fact } from "../frame";
import type { Stage } from "./list";
import { ONE_MOCKS } from "./one.mocks";

const OPEN: Act = { label: "Kaname で開く", variant: "outlined", external: true };
const ASK: Act = { label: "Claude に頼む", variant: "primary" };

function facts(stage: Stage, last: ReactNode, specs = "3 つのうち 1 つ済み"): readonly Fact[] {
  return [
    { label: "状態", value: <ColorTag color={colorOf(sampleStage(stage))}>{stage}</ColorTag> },
    { label: "担当", value: "高本" },
    { label: "期限", value: "11/04（あと 2 日）" },
    { label: "確認項目", value: specs },
    { label: "最後の更新", value: last },
  ];
}

const HEAD = <CardHead title="問い合わせ（山田様）に一次返信する" sub="EG-119 ・ 営業" />;
const NORMAL = facts("作業中", "高本（Claude から）・11/02 10:12");

function Body({ id }: { id: string }) {
  switch (id) {
    case "one-sent":
      return (
        <>
          {HEAD}
          <Facts items={NORMAL} />
          <Acts acts={[OPEN, { ...ASK, off: true }]} sent="「EG-119 を進めて」を会話に送りました" />
        </>
      );
    case "one-loading":
      return (
        <>
          <CardSkel rows={[["wide"], ["short"]]} />
          <CardSkel
            rows={[
              ["chip", "chip", "chip"],
              ["chip", "chip"],
            ]}
          />
        </>
      );
    case "one-notfound":
      return (
        <>
          <CardHead title="EG-099" />
          <CardState title="このチケットは開けません">
            番号を確かめてください。消されたか、見る権限がありません。
          </CardState>
          <Acts acts={[{ ...OPEN, label: "Kaname で一覧を開く" }]} />
        </>
      );
    case "one-error":
      return (
        <>
          <CardHead title="EG-119" />
          <CardState title="チケットを読み込めませんでした">
            通信が切れたか、Kaname が混み合っています。もう一度読んでください。
          </CardState>
          <Acts acts={[OPEN, { label: "もう一度読む", variant: "primary" }]} />
        </>
      );
    case "one-viewer":
      return (
        <>
          {HEAD}
          <Facts items={NORMAL} />
          <Acts
            acts={[OPEN, { ...ASK, off: true }]}
            why="閲覧のみの役割では Claude に頼めません。役割は管理者が変えられます。"
          />
        </>
      );
    case "one-plan":
      return (
        <>
          {HEAD}
          <Facts items={NORMAL} />
          <Acts
            acts={[OPEN, { ...ASK, off: true }]}
            why="このワークスペースのプランでは、Claude にチケットを頼めません。プランは管理者が変えられます。"
          />
        </>
      );
    case "one-busy":
      return (
        <>
          {HEAD}
          <Facts items={facts("実行中", "高本（Claude から）・11/02 10:45")} />
          <Acts
            acts={[OPEN, { ...ASK, off: true }]}
            why="Claude が 10:42 から進めています。1 本のチケットで頼めるのは 1 つずつです。"
          />
        </>
      );
    case "one-done":
      return (
        <>
          <CardHead title="京蟻 10 月の定例の議事録を送る" sub="JD-112 ・ 受託開発" />
          <Facts
            items={[
              { label: "状態", value: <ColorTag color={colorOf(sampleStage("完了"))}>完了</ColorTag> },
              { label: "担当", value: "鈴木" },
              { label: "期限", value: "10/31" },
              { label: "確認項目", value: "2 つ全部済み" },
              { label: "最後の更新", value: "鈴木・10/30 17:20" },
            ]}
          />
          <Acts acts={[OPEN, { ...ASK, off: true }]} why="完了したチケットです。頼むことはありません。" />
        </>
      );
    case "one-auth":
      return (
        <>
          <CardHead title="EG-119" />
          <CardState title="Kaname へのログインが切れました">ログインし直すと、このまま続けられます。</CardState>
          <Acts acts={[{ label: "Kaname にログインする", variant: "primary", external: true }]} />
        </>
      );
    default:
      return (
        <>
          {HEAD}
          <Facts items={NORMAL} />
          <Acts acts={[OPEN, ASK]} />
        </>
      );
  }
}

/** mocks.tsx が集める（[id] の頁が行の user・reply・tool で Frame に包む） */
export function OneCard({ id }: { id: string }) {
  if (!ONE_MOCKS.some((m) => m.id === id)) return <p>この状態はありません：{id}</p>;
  return (
    <Card state={id}>
      <Body id={id} />
    </Card>
  );
}
