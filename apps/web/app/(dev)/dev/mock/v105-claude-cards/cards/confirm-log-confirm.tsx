"use client";
// v1.0.5 下絵 v105-claude-cards（係 cd2）：カード「作る・更新・渡すの確かめ」（T12・T14 の渡す）。
//   purpose：Claude が会話から出したチケットの下書きを本人が見て（直すのは会話で頼む）、自分の名前で作る・直す・渡すを押して送り、送った後を確かめる。
//   値は 5 つまで・操作は下に 2 つまで（主は 作る／直す／渡す・従は Kaname で開く）。直す欄はカードに置かない（文字の入力は会話の欄・公式の決まり）。
//   押せない時は隠さず灰＋理由の字。記録はその人の名前に「Claude から」（代表の決め：本人（Claude から））。
import type { ReactNode } from "react";
import { Badge, Callout } from "@/components/k";
import { Acts, Card, CardHead, CardSkel, CardState, Facts, type Act, type Fact } from "../frame";
import { ChangeVal, FieldMark, type Change } from "./confirm-log-parts";

export type ConfirmState =
  | "cf-create"
  | "cf-redrafted"
  | "cf-update"
  | "cf-handoff"
  | "cf-loading"
  | "cf-sending"
  | "cf-created"
  | "cf-updated"
  | "cf-handed"
  | "cf-nochange"
  | "cf-invalid"
  | "cf-conflict"
  | "cf-send-error"
  | "cf-notfound"
  | "cf-off-target"
  | "cf-off-role"
  | "cf-off-plan"
  | "cf-auth";

// 道具の答えに使う人の名前が無い（ctx は memberId だけ）ので「あなた」（決め P23・K-1521 の字）
const ME = "あなた";
const SUB_CREATE = `作ると${ME}の名前で作られ、記録に「${ME}（Claude から）」と残ります`;
const SUB_UPDATE = `直すと記録に「${ME}（Claude から）」と変わった所が残ります`;
const SUB_HAND = `渡すと相手に Kaname の帯と鈴で届き、記録に「${ME}（Claude から）」と残ります`;
const OPEN: Act = { label: "Kaname で開く", external: true };

const T128 = { num: "EG-128", title: "セイコー商事の 11 月分の請求書を送る" };
const T121 = { num: "EG-121", title: "展示会の案内状の文面を決める" };

const D_WHO: Fact = { label: "担当者", value: "佐藤" };
const D_DUE: Fact = { label: "期限", value: "12/11（金）" };
const D_GROUP: Fact = { label: "グループ", value: "経理" };
const DRAFT: readonly Fact[] = [{ label: "題名", value: T128.title }, D_WHO, D_DUE, D_GROUP];
const REDRAFT: readonly Fact[] = DRAFT.map((f) =>
  f.label === "期限"
    ? {
        label: "期限",
        value: (
          <>
            12/10（木）<FieldMark tone="fixed">直しました</FieldMark>
          </>
        ),
      }
    : f,
);
const INVALID: readonly Fact[] = [
  { label: "題名", value: <FieldMark tone="bad">空です</FieldMark> },
  { label: "担当者", value: "佐藤" },
  {
    label: "期限",
    value: (
      <>
        <span className="ccl-bad">12/1（火）</span>
        <FieldMark tone="bad">過ぎた日です</FieldMark>
      </>
    ),
  },
  { label: "グループ", value: "経理" },
];
const CHANGES: readonly Change[] = [
  { name: "期限", before: "12/11（金）", after: "12/18（金）" },
  { name: "担当者", before: "高本", after: "佐藤" },
];
const changeFacts = (cs: readonly Change[]): readonly Fact[] =>
  cs.map((c) => ({ label: c.name, value: <ChangeVal c={c} /> }));
const H_TO: Fact = { label: "相手", value: "佐藤（経理）" };
const H_WORD: Fact = { label: "一言", value: "12/9 から休みのため、引き継ぎをお願いします" };
const H_DUE: Fact = { label: "期限", value: "12/15（火）" };
const HAND: readonly Fact[] = [H_TO, H_WORD, H_DUE];
const HAND_OFF: readonly Fact[] = [{ label: "相手", value: "田中（外れたメンバー）" }, H_WORD, H_DUE];

function Create({ state, facts, off, why }: { state: string; facts: readonly Fact[]; off?: boolean; why?: string }) {
  return (
    <Card state={state}>
      <CardHead title="チケットを作る" sub={SUB_CREATE} />
      <Facts items={facts} />
      <Acts acts={[OPEN, { label: "作る", variant: "primary", off }]} why={why} />
    </Card>
  );
}

function Update({ state }: { state: "cf-update" | "cf-nochange" | "cf-conflict" }) {
  const facts = state === "cf-nochange" ? [{ label: "担当者", value: "佐藤（今のまま）" }] : changeFacts(CHANGES);
  return (
    <Card state={state}>
      <CardHead title={`直す：${T128.title}`} sub={`${T128.num}・${SUB_UPDATE}`} />
      <Facts items={facts} />
      {state === "cf-conflict" ? (
        <Callout tone="danger" title="直せませんでした">
          この案を出した後に、鈴木さんが期限を 12/14（月）に変えました。Kaname には何も書いていません
        </Callout>
      ) : null}
      {state === "cf-conflict" ? (
        <Acts
          acts={[OPEN, { label: "出し直してもらう", variant: "primary" }]}
          note="今の値で案を作り直すよう会話に送ります"
        />
      ) : (
        <Acts
          acts={[OPEN, { label: "直す", variant: "primary", off: state === "cf-nochange" }]}
          why={state === "cf-nochange" ? "変わる所がありません。EG-128 はもう佐藤さんが担当です" : undefined}
        />
      )}
    </Card>
  );
}

function Hand({ state, facts, why }: { state: string; facts: readonly Fact[]; why?: string }) {
  return (
    <Card state={state}>
      <CardHead title={`渡す：${T121.title}`} sub={`${T121.num}・${SUB_HAND}`} />
      <Facts items={facts} />
      <Acts acts={[OPEN, { label: "渡す", variant: "primary", off: Boolean(why) }]} why={why} />
    </Card>
  );
}

function Done({
  state,
  title,
  badge,
  facts,
  sent,
}: {
  state: string;
  title: string;
  badge: ReactNode;
  facts: readonly Fact[];
  sent: string;
}) {
  return (
    <Card state={state}>
      <CardHead title={title} sub={badge} />
      <Facts items={facts} />
      <Acts acts={[OPEN]} sent={sent} />
    </Card>
  );
}

function Blocked({ state, title, body, act }: { state: string; title: string; body: string; act: Act }) {
  return (
    <Card state={state}>
      <CardState title={title}>{body}</CardState>
      <Acts acts={[act]} />
    </Card>
  );
}

export function ConfirmCard({ state }: { state: ConfirmState }) {
  switch (state) {
    case "cf-create":
      return <Create state={state} facts={DRAFT} />;
    case "cf-redrafted":
      return <Create state={state} facts={REDRAFT} />;
    case "cf-update":
    case "cf-nochange":
    case "cf-conflict":
      return <Update state={state} />;
    case "cf-handoff":
      return <Hand state={state} facts={HAND} />;
    case "cf-loading":
      return (
        <Card state={state}>
          <CardHead title="チケットを作る" sub={SUB_CREATE} />
          <CardSkel
            rows={[
              ["chip", "wide"],
              ["chip", "half"],
              ["chip", "half"],
              ["chip", "short"],
            ]}
          />
          <Acts
            acts={[
              { ...OPEN, off: true },
              { label: "作る", variant: "primary", off: true },
            ]}
          />
        </Card>
      );
    case "cf-sending":
      return (
        <Card state={state}>
          <CardHead title="チケットを作る" sub={SUB_CREATE} />
          <Facts items={DRAFT} />
          <Acts
            acts={[
              { ...OPEN, off: true },
              { label: "作っています…", variant: "primary", off: true },
            ]}
            note="閉じても作るのは 1 回だけです"
          />
        </Card>
      );
    case "cf-created":
      return (
        <Done
          state={state}
          title={`EG-129 ${T128.title}`}
          badge={<Badge tone="success">作りました</Badge>}
          facts={[D_WHO, D_DUE, D_GROUP]}
          sent={`佐藤さんに鈴で知らせました。記録：${ME}（Claude から）が作った・12/06 10:42`}
        />
      );
    case "cf-updated":
      return (
        <Done
          state={state}
          title={`${T128.num} ${T128.title}`}
          badge={<Badge tone="success">直しました</Badge>}
          facts={changeFacts(CHANGES)}
          sent={`記録：${ME}（Claude から）が期限・担当者を変えた・12/06 10:44`}
        />
      );
    case "cf-handed":
      return (
        <Done
          state={state}
          title={`${T121.num} ${T121.title}`}
          badge={<Badge tone="warning">返事待ち</Badge>}
          facts={[H_TO, H_DUE]}
          sent="佐藤さんに渡しました。受ける・断るの返事は Kaname の鈴で届きます。取り消し・催促は Kaname で"
        />
      );
    case "cf-invalid":
      return (
        <Create
          state={state}
          facts={INVALID}
          off
          why="まだ作れません。題名と期限を会話で Claude に伝えるか、Kaname で開いて直してください"
        />
      );
    case "cf-send-error":
      return (
        <Card state={state}>
          <CardHead title="チケットを作る" sub={SUB_CREATE} />
          <Facts items={DRAFT} />
          <Callout tone="danger" title="作れませんでした">
            Kaname とつながりませんでした。チケットはまだできていません
          </Callout>
          <Acts acts={[OPEN, { label: "もう一度送る", variant: "primary" }]} />
        </Card>
      );
    case "cf-notfound":
      return (
        <Blocked
          state={state}
          title="チケットを開けません"
          body="EG-140 は見つからないか、見る権限がありません。番号を確かめて、会話でもう一度頼んでください"
          act={{ label: "Kaname でチケットを探す", external: true }}
        />
      );
    case "cf-off-target":
      return (
        <Hand
          state={state}
          facts={HAND_OFF}
          why="田中さんはこのワークスペースから外れたため、渡せません。会話で別の相手を伝えてください"
        />
      );
    case "cf-off-role":
      return (
        <Create
          state={state}
          facts={DRAFT}
          off
          why="閲覧のみの役割では作れません。作れるようにするには、ワークスペースの管理者に役割を頼んでください"
        />
      );
    case "cf-off-plan":
      return (
        <Create
          state={state}
          facts={DRAFT}
          off
          why="今のプランでは、Claude からチケットを作れません。プランは管理者が Kaname で変えられます"
        />
      );
    case "cf-auth":
      return (
        <Blocked
          state={state}
          title="Kaname へのログインが切れました"
          body="もう一度ログインすると、この下書きの続きから使えます。下書きはまだ Kaname に書いていません"
          act={{ label: "Kaname にログインする", variant: "primary", external: true }}
        />
      );
  }
}
