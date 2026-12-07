"use client";
// v1.0.5 下絵 v105-claude-cards（係 cd3）：Claude の会話の中のカード「実行の進み」（範囲 T14 の実行・道具は T7）。
//   Claude 自身が Kaname の道具で仕事をする：始める → 進み → 結果（承認待ち）／止める（Kaname に止めた印＋会話に「止めて」）→ Kaname に残った記録へ。
//   本番の部品（components/k の Button・Badge・Callout・SkelBar）で組み、色・字・角は Claude の CSS 変数だけ（run.css が k の値をカードの中で Claude の変数に向ける）。
//   カードの中に Kaname の印・ロゴは描かない（つないだサービスのアイコンは Claude が会話の枠に出す＝frame.tsx）。
//   決まり：1 枚に操作 2 つまで（下に置く）・値 5 つまで・メニューと小窓なし・中に縦の巻き取りなし（Vals と Acts が数を超えたら投げて止める）。
//   候補：RunSteps に now を足す（今の部品は「作る」が今で固定）→ ここは同じ k-run-steps の形を now つきで写した StepsAt。
import type { ReactNode } from "react";
import { Badge, Button, Callout, SkelBar, type BadgeTone, type ButtonVariant } from "@/components/k";
import { Frame } from "../frame";
import { RUN_MOCKS, RUN_PROMPT } from "./run.mocks";
import "./run.css";

export type RunState =
  | "run-loading"
  | "run-before"
  | "run-sent"
  | "run-running"
  | "run-asking"
  | "run-stop-confirm"
  | "run-stopped"
  | "run-failed"
  | "run-done"
  | "run-records"
  | "run-empty"
  | "run-off-plan"
  | "run-off-role"
  | "run-off-busy"
  | "run-off-stop"
  | "run-error-read"
  | "run-error-send"
  | "run-error-stop"
  | "run-auth";

const TITLE = "問い合わせ（山田様）に一次返信する";
const SUB = "EG-119 ・ 担当 高本";
const STEP_NAMES = ["受け取る", "作る", "確かめる", "あなたの承認", "実行"] as const;

type Kind = "記録" | "読んだ" | "書いた";
interface LogLine {
  at: string;
  kind: Kind;
  text: string;
}
const LOG: readonly LogLine[] = [
  { at: "10:42", kind: "記録", text: "仕事を始めました" },
  { at: "10:42", kind: "読んだ", text: "チケットの本文" },
  { at: "10:43", kind: "読んだ", text: "問い合わせのメール（添付 1 件）" },
  { at: "10:45", kind: "書いた", text: "返信の下書き 1 版" },
  { at: "10:45", kind: "記録", text: "下書き 1 版を書きました。値引きの条件を確かめています" },
];

// ---- 小さな形 ----
interface Act {
  label: string;
  /** 幅 440 以下（モバイル）で替える字。広い形が無いので Kaname で開く */
  narrow?: string;
  variant?: ButtonVariant;
  off?: boolean;
}
type Val = readonly [name: string, value: ReactNode];

function StepsAt({ now }: { now: number }) {
  return (
    <ol className="k-run-steps" aria-label="進み">
      {STEP_NAMES.map((name, i) => (
        <li key={name} data-state={i < now ? "done" : i === now ? "now" : "next"}>
          {name}
        </li>
      ))}
    </ol>
  );
}

function Last({ line }: { line: LogLine }) {
  return (
    <>
      <span className="cr-tm">{line.at}</span>
      {line.kind}：{line.text}
    </>
  );
}

interface CardProps {
  state: RunState;
  pill?: { tone: BadgeTone; text: string };
  vals?: readonly Val[];
  steps?: number;
  acts?: readonly Act[];
  /** 知らせ（押した後・失敗）。danger は role=alert */
  note?: { tone: "info" | "warn" | "danger"; text: string };
  /** 押せない訳（灰のボタンの上に字で・ホバーに頼らない） */
  why?: string;
  off?: boolean;
  title?: string;
  sub?: string | null;
}

function Card({ state, pill, vals = [], steps, acts = [], note, why, off, title = TITLE, sub = SUB }: CardProps) {
  if (vals.length > 5) throw new Error(`値が 5 を超えた：${state}`);
  if (acts.length > 2) throw new Error(`操作が 2 を超えた：${state}`);
  const whyId = `${state}-why`;
  return (
    <section className="cr" data-ps="v1.0.5" data-state={state} data-off={off || undefined} aria-label="実行の進み">
      <div className="cr-top">
        <div>
          <h3 className="cr-title">{title}</h3>
          {sub ? <p className="cr-sub">{sub}</p> : null}
        </div>
        {pill ? <Badge tone={pill.tone}>{pill.text}</Badge> : null}
      </div>
      {steps !== undefined ? <StepsAt now={steps} /> : null}
      {vals.length ? (
        <dl className="cr-vals">
          {vals.map(([k, v]) => (
            <div key={k}>
              <dt>{k}</dt>
              <dd>{v}</dd>
            </div>
          ))}
        </dl>
      ) : null}
      {note ? (
        <div className="cr-note">
          <Callout tone={note.tone}>{note.text}</Callout>
        </div>
      ) : null}
      {why ? (
        <p className="cr-why" id={whyId}>
          {why}
        </p>
      ) : null}
      {acts.length ? (
        <div className="cr-acts">
          {acts.map((a) => (
            <Button
              key={a.label}
              variant={a.variant ?? "outlined"}
              aria-disabled={a.off || undefined}
              aria-describedby={a.off && why ? whyId : undefined}
            >
              {a.narrow ? (
                <>
                  <span className="cr-wide">{a.label}</span>
                  <span className="cr-narrow">{a.narrow}</span>
                </>
              ) : (
                a.label
              )}
            </Button>
          ))}
        </div>
      ) : null}
    </section>
  );
}

const OPEN: Act = { label: "Kaname で開く" };
const LOGS: Act = { label: "記録を開く", narrow: "Kaname で記録を開く" };
const STOP: Act = { label: "止める" };
const ASK: Act = { label: "Claude に頼む", variant: "primary" };
const AGAIN: Act = { label: "もう一度頼む", variant: "primary" };
const BEFORE_VALS: readonly Val[] = [
  ["実施事項", "3 件（問い合わせのメールと添付を読む ほか）"],
  ["確認項目", "2 件（敬語と宛名が正しい・値引きの条件が決まりと合う）"],
  ["Claude が使う道具", "Kaname を読む・書く・記録する"],
  ["押すと会話に送る文", <span className="cr-quote">{RUN_PROMPT}</span>],
];
const RUN_VALS: readonly Val[] = [
  ["いま", "返信の下書きを書いています"],
  ["経過", "10:42 から 3 分"],
  ["最後の記録", <Last line={LOG[4]!} />],
  ["Kaname の記録", "5 件（あなたの名前・Claude から）"],
];

function Off({ state, why, plan = false }: { state: RunState; why: string; plan?: boolean }) {
  // プランの断り（403・MCP_PLAN_CLOSED）はチケットの中身を返さない：題「Claude に頼めません」・副題なし・値なし（決め P25・K-1522 の行 024）
  const head = plan ? { title: "Claude に頼めません", sub: null } : {};
  return (
    <Card
      state={state}
      {...head}
      pill={{ tone: "neutral", text: "頼めません" }}
      vals={plan ? [] : BEFORE_VALS.slice(0, 3)}
      acts={[{ ...ASK, off: true }, OPEN]}
      why={why}
      off
    />
  );
}

function Loading() {
  return (
    <section className="cr" data-ps="v1.0.5" data-state="run-loading" aria-label="実行の進み" aria-busy="true">
      <div className="cr-skel" role="status">
        <span className="cr-sr">読み込んでいます…</span>
        <SkelBar w="half" />
        <SkelBar w="short" />
        <SkelBar w="full" />
        <SkelBar w="wide" />
        <SkelBar w="half" />
        <div className="cr-skel-acts">
          <span className="cr-skel-btn" />
          <span className="cr-skel-btn" />
        </div>
      </div>
    </section>
  );
}

/** 「記録を開く」で開く広い形（横の面・無い所は全画面）。web・デスクトップだけ。中は巻き取ってよい */
function Records() {
  return (
    <section className="cr-panel" data-ps="v1.0.5" data-state="run-records" aria-label="実行の記録">
      <header className="cr-panel-bar">
        <span>EG-119 の実行の記録</span>
        <span className="cr-panel-host">閉じる・会話へ戻る（Claude の枠）</span>
      </header>
      <div className="cr-panel-body">
        <h3 className="cr-title">{TITLE}</h3>
        <p className="cr-sub">{SUB} ・ 10:42 から 3 分 ・ 記録 5 件（あなたの名前・Claude から）</p>
        <StepsAt now={1} />
        <ol className="cr-log" aria-label="Kaname に残った記録">
          {LOG.map((l) => (
            <li key={`${l.at}-${l.text}`}>
              <span className="cr-tm">{l.at}</span>
              <span className="cr-kind">{l.kind}</span>
              <span>{l.text}</span>
            </li>
          ))}
        </ol>
      </div>
      <footer className="cr-acts cr-panel-foot">
        <Button variant="outlined">止める</Button>
        <Button variant="outlined">Kaname で開く</Button>
      </footer>
    </section>
  );
}

export function RunCard({ state }: { state: RunState }) {
  switch (state) {
    case "run-loading":
      return <Loading />;
    case "run-before":
      return (
        <Card
          state={state}
          pill={{ tone: "neutral", text: "まだ頼んでいません" }}
          vals={BEFORE_VALS}
          acts={[ASK, OPEN]}
        />
      );
    case "run-sent":
      return (
        <Card
          state={state}
          pill={{ tone: "warning", text: "始まるのを待っています" }}
          vals={[
            ["頼んだ時", "10:42（この会話に送りました）"],
            ["いま", "Claude が仕事を始めるのを待っています"],
          ]}
          acts={[OPEN]}
          note={{ tone: "info", text: "1 分たっても始まらないときは、会話に送った文を確かめてください" }}
        />
      );
    case "run-running":
      return (
        <Card
          state={state}
          pill={{ tone: "progress", text: "進んでいます" }}
          steps={1}
          vals={RUN_VALS}
          acts={[STOP, LOGS]}
        />
      );
    case "run-asking":
      return (
        <Card
          state={state}
          pill={{ tone: "warning", text: "あなたの答えを待っています" }}
          steps={1}
          vals={[
            ["Claude の問い", "値引きの条件は 5% で書いてよいですか（答えは会話に書く）"],
            ["経過", "10:42 から 4 分"],
            ["Kaname の記録", "4 件"],
          ]}
          acts={[STOP, LOGS]}
        />
      );
    case "run-stop-confirm":
      return (
        <Card
          state={state}
          pill={{ tone: "progress", text: "進んでいます" }}
          steps={1}
          vals={[["Kaname の記録", "5 件"]]}
          note={{
            tone: "danger",
            text: "止めると Kaname に止めた印が付き、Claude はこのチケットに書けなくなります。この会話にも「止めて」を送ります。途中までの記録と書いた物は残ります",
          }}
          acts={[{ label: "やめる" }, { label: "止める", variant: "danger" }]}
        />
      );
    case "run-stopped":
      return (
        <Card
          state={state}
          pill={{ tone: "neutral", text: "止めました" }}
          steps={1}
          vals={[
            ["止めた", "10:47 ・ 高本が止めました"],
            ["書いた物", "返信の下書き 1 版（Kaname に残っています）"],
            ["Kaname の記録", "6 件（止めたも記録）"],
          ]}
          note={{ tone: "info", text: "この後 Claude がこのチケットに書こうとしても Kaname が断ります" }}
          acts={[AGAIN, LOGS]}
        />
      );
    case "run-failed":
      return (
        <Card
          state={state}
          pill={{ tone: "danger", text: "止まりました" }}
          steps={1}
          vals={[
            ["最後の記録", <Last line={LOG[4]!} />],
            ["Kaname の記録", "5 件"],
          ]}
          note={{
            tone: "danger",
            text: "10 分 Kaname に記録が届いていないので、止まったとみなしました。会話が閉じられたか、Claude が別のことをしている可能性があります",
          }}
          acts={[AGAIN, LOGS]}
        />
      );
    case "run-done":
      return (
        <Card
          state={state}
          pill={{ tone: "success", text: "承認待ち" }}
          steps={3}
          vals={[
            ["確認項目", "2 件とも合う"],
            ["成果物", "返信の下書き（本文に入れました）"],
            ["かかった時間", "10:42〜10:49（7 分）"],
            ["Kaname の記録", "8 件（あなたの名前・Claude から）"],
          ]}
          acts={[{ label: "Kaname で承認する", variant: "primary" }, LOGS]}
        />
      );
    case "run-records":
      return <Records />;
    case "run-empty":
      return (
        <Card
          state={state}
          pill={{ tone: "neutral", text: "頼めません" }}
          vals={[
            ["実施事項", "まだありません"],
            ["確認項目", "まだありません"],
          ]}
          why="実施事項が無いので、Claude に頼めません。Kaname で実施事項を書くと頼めます"
          acts={[{ ...ASK, off: true }, { label: "Kaname で実施事項を書く" }]}
        />
      );
    case "run-off-plan":
      return (
        <Off
          state={state}
          plan
          why="いまのプランでは Claude に頼めません。ワークスペースの管理者がプランを変えると使えます"
        />
      );
    case "run-off-role":
      return <Off state={state} why="担当者だけが頼めます（あなたは閲覧のみ）。担当者の高本さんに頼んでください" />;
    case "run-off-busy":
      return <Off state={state} why="高本のAI（PC）がこのチケットで作っています。終わるか止めてから頼めます" />;
    case "run-off-stop":
      return (
        <Card
          state={state}
          pill={{ tone: "progress", text: "進んでいます" }}
          steps={1}
          vals={[["頼んだ人", "高本（Claude から）"], ...RUN_VALS.slice(0, 3)]}
          why="止められるのは頼んだ高本さんとワークスペースの管理者だけです"
          acts={[{ ...STOP, off: true }, LOGS]}
        />
      );
    case "run-error-read":
      return (
        <Card
          state={state}
          note={{ tone: "danger", text: "読み込めませんでした。通信を確かめて、もう一度読んでください" }}
          acts={[{ label: "もう一度読む", variant: "primary" }, OPEN]}
        />
      );
    case "run-error-send":
      return (
        <Card
          state={state}
          pill={{ tone: "warning", text: "まだ頼んでいません" }}
          vals={[["会話に送る文", <span className="cr-quote">{RUN_PROMPT}</span>]]}
          note={{ tone: "warn", text: "会話に送れませんでした。文を写して、会話の欄に貼って送ってください" }}
          acts={[{ label: "文を写す", variant: "primary" }, OPEN]}
        />
      );
    case "run-error-stop":
      return (
        <Card
          state={state}
          pill={{ tone: "progress", text: "進んでいます" }}
          steps={1}
          vals={[["Kaname の記録", "5 件"]]}
          note={{
            tone: "danger",
            text: "Kaname に止めた印を付けられませんでした。会話には「止めて」を送っていません。もう一度止めるか、Kaname で止めてください",
          }}
          acts={[{ label: "もう一度止める", variant: "danger" }, OPEN]}
        />
      );
    case "run-auth":
      return (
        <Card
          state={state}
          title="Kaname へのログインが切れました"
          sub="もう一度ログインすると、続きから使えます"
          acts={[{ label: "Kaname にログインする", variant: "primary" }]}
        />
      );
  }
}

/** cd1 の mocks.tsx から呼ぶ：会話の枠（Frame）に利用者の文・Claude の返事・カードを入れる */
export function RunMockView({ id }: { id: string }) {
  const m = RUN_MOCKS.find((x) => x.id === id);
  if (!m) return <p>この状態はありません：{id}</p>;
  return (
    <Frame user={m.user} reply={m.reply}>
      <RunCard state={m.id as RunState} />
    </Frame>
  );
}
