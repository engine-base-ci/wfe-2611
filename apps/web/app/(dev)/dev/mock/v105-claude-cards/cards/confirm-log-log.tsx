"use client";
// v1.0.5 下絵 v105-claude-cards（係 cd2）：カード「記録」（T13）。
//   purpose：自分と、Claude が自分の名前で Kaname に何をしたかを、会話の中で新しい順に 4 行だけ確かめ、全部は広い形か Kaname で見る。
//   範囲（代表の決め）：管理者は会社全体まで・メンバーは自分の操作と見られるチケットの記録だけ（会社全体は灰＋理由）。
//   Claude からの操作は名前のあとに「Claude から」の札（＝「高本（Claude から）」）。行は 4 行まで・中に縦の巻き取りなし。
//   行の対象は番号だけ・前 → 後は出さない（口の 1 行は番号だけを返す・決め P18）。全画面は対象を番号のボタン（押すと Kaname のそのチケット）。
//   操作は 2 つまで：Kaname で開く／全部を見る（横の面・全画面＝web とデスクトップだけ・幅 480 以下は出さない）。
import { Badge } from "@/components/k";
import { Acts, Card, CardHead, CardSkel, CardState, Why, type Act } from "../frame";

export type LogState =
  | "lg-recent"
  | "lg-ticket"
  | "lg-member"
  | "lg-loading"
  | "lg-nothing"
  | "lg-error"
  | "lg-off-plan"
  | "lg-auth"
  | "lg-full";

interface Entry {
  id: string;
  when: string;
  who: string;
  via: boolean;
  text: string;
  target?: string;
}

const T128 = "EG-128";
// prettier-ignore
const E1: Entry = { id: "1", when: "10:44", who: "高本", via: true, text: "期限・担当者を変えた", target: T128 };
// prettier-ignore
const E3: Entry = { id: "3", when: "10:30", who: "佐藤", via: false, text: "状態を「作業中」にした", target: T128 };
// prettier-ignore
const ALL: readonly Entry[] = [
  E1,
  { id: "2", when: "10:42", who: "高本", via: true, text: "チケットを作った", target: "EG-129" },
  E3,
  { id: "4", when: "09:58", who: "高本", via: true, text: "佐藤に渡した", target: "EG-121" },
  { id: "5", when: "09:40", who: "鈴木", via: true, text: "仕事を始めた", target: "EG-117" },
  { id: "6", when: "09:12", who: "鈴木", via: false, text: "確認項目を 2 つ済にした", target: "EG-110" },
  { id: "7", when: "08:55", who: "高本", via: false, text: "Claude を Kaname につないだ" },
];
const TICKET: readonly Entry[] = [
  E1,
  E3,
  { id: "8", when: "12/05 15:20", who: "高本", via: false, text: "チケットを作った" },
];
// prettier-ignore
const MEMBER: readonly Entry[] = [
  { id: "9", when: "11:02", who: "佐藤", via: true, text: "チケットを読んだ（3 本）" },
  E3,
  { id: "10", when: "10:05", who: "佐藤", via: true, text: "本文に下書きを足した", target: T128 },
  E1,
];

type Range = "me" | "tickets" | "all";
const RANGES: readonly { key: Range; label: string }[] = [
  { key: "me", label: "自分の操作" },
  { key: "tickets", label: "見られるチケット" },
  { key: "all", label: "会社全体" },
];
const OPEN: Act = { label: "Kaname で開く", external: true };
const SUB_ALL = "会社全体・新しい順。Claude からの操作は名前のあとに札";

function Rows({
  entries,
  full = false,
  target = true,
}: {
  entries: readonly Entry[];
  full?: boolean;
  target?: boolean;
}) {
  return (
    <ol className="ccl-log">
      {entries.map((e) => (
        <li key={e.id}>
          <time className="ccl-when">{e.when}</time>
          <p className="ccl-what">
            <b>{e.who}</b>
            {e.via ? (
              <>
                {" "}
                <Badge tone="neutral">Claude から</Badge>
              </>
            ) : null}{" "}
            が {e.text}
          </p>
          {target && e.target ? (
            <p className="ccl-target">{full ? <button type="button">{e.target}</button> : e.target}</p>
          ) : null}
        </li>
      ))}
    </ol>
  );
}

/** 範囲の切り替え（見える切り替え・メニューなし）。押すと list_audit_events を呼び直す */
function Seg({ on, off }: { on: Range; off?: { key: Range; why: string } }) {
  return (
    <>
      <div className="ccl-seg" role="group" aria-label="記録の範囲">
        {RANGES.map((r) => (
          <button
            key={r.key}
            type="button"
            aria-pressed={r.key === on}
            disabled={off?.key === r.key}
            aria-describedby={off?.key === r.key ? "ccl-why-range" : undefined}
          >
            {r.label}
          </button>
        ))}
      </div>
      {off ? <Why id="ccl-why-range">{off.why}</Why> : null}
    </>
  );
}

function more(n: number, off = false): Act {
  return { label: n > 0 ? `全部を見る（ほか ${n} 件）` : "全部を見る", variant: "primary", wideOnly: true, off };
}

function Blocked({ state, title, body, act }: { state: string; title: string; body: string; act: Act }) {
  return (
    <Card state={state}>
      <CardState title={title}>{body}</CardState>
      <Acts acts={[act]} />
    </Card>
  );
}

export function LogCard({ state }: { state: LogState }) {
  switch (state) {
    case "lg-recent":
      return (
        <Card state={state}>
          <CardHead title="今日の記録" sub={SUB_ALL} />
          <Seg on="all" />
          <Rows entries={ALL.slice(0, 4)} />
          <Acts acts={[OPEN, more(ALL.length - 4)]} />
        </Card>
      );
    case "lg-ticket":
      return (
        <Card state={state}>
          <CardHead title="EG-128 の記録" sub="セイコー商事の 11 月分の請求書を送る・新しい順" />
          <Rows entries={TICKET} target={false} />
          <Acts acts={[OPEN]} />
        </Card>
      );
    case "lg-member":
      return (
        <Card state={state}>
          <CardHead title="今日の記録" sub="自分の操作と、見られるチケットの記録・新しい順" />
          <Seg on="tickets" off={{ key: "all", why: "会社全体の記録は管理者とマネージャーが見られます" }} />
          <Rows entries={MEMBER} />
          <Acts acts={[OPEN, more(3)]} />
        </Card>
      );
    case "lg-loading":
      return (
        <Card state={state}>
          <CardHead title="今日の記録" sub={SUB_ALL} />
          <CardSkel
            rows={[
              ["chip", "wide"],
              ["chip", "half"],
              ["chip", "wide"],
              ["chip", "half"],
            ]}
          />
          <Acts acts={[{ ...OPEN, off: true }, more(0, true)]} />
        </Card>
      );
    case "lg-nothing":
      return (
        <Card state={state}>
          <CardHead title="今日の記録" sub={SUB_ALL} />
          <Seg on="all" />
          <CardState title="今日の記録はまだありません">
            チケットを作る・直す・渡すと、ここに新しい順に並びます
          </CardState>
          <Acts acts={[OPEN]} />
        </Card>
      );
    case "lg-error":
      return (
        <Blocked
          state={state}
          title="記録を読めませんでした"
          body="Kaname とつながりませんでした。少し待ってから、もう一度読んでください"
          act={{ label: "もう一度読む", variant: "primary" }}
        />
      );
    case "lg-off-plan":
      return (
        <Blocked
          state={state}
          title="記録を開けません"
          body="今のプランでは、Claude から記録を見られません。プランは管理者が Kaname で変えられます"
          act={OPEN}
        />
      );
    case "lg-auth":
      return (
        <Blocked
          state={state}
          title="Kaname へのログインが切れました"
          body="もう一度ログインすると、記録をこのまま見られます"
          act={{ label: "Kaname にログインする", variant: "primary", external: true }}
        />
      );
    case "lg-full":
      return (
        <Card state={state}>
          <CardHead title="記録" sub={SUB_ALL} />
          <Seg on="all" />
          <p className="ccl-day">今日 12/06（日）</p>
          <Rows entries={ALL} full />
          <Acts acts={[OPEN]} />
        </Card>
      );
  }
}
