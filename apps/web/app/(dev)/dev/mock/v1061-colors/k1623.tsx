// 色のタグを各画面へ当てた後の下絵（K-1623・下絵 ticket-colors 3・4）：一覧のセル・詳細の頭と項目・選ぶ欄の行と選んだ値・探す帯の札・つながり・Claude のカード。
//   本番の部品（ColorTag・ColorFace）だけで描く（口は呼ばない）。同じ会社の見本 1 組を全部の場所で読む＝同じ状態はどこでも同じ色・同じ形。
//   見本の色は下絵 5 の例の会社（「社内レビュー」は会社が足した状態）
import type { ReactNode } from "react";
import { ColorFace, ColorTag, type ColorLook } from "@/components/k";

type StageLook = Extract<ColorLook, { kind: "stage" }>;
type KindLook = Extract<ColorLook, { kind: "kind" }>;
type PriorityLook = Extract<ColorLook, { kind: "priority" }>;

const TODO: StageLook = { kind: "stage", name: "未着手", color: "teal-light" };
const DOING: StageLook = { kind: "stage", name: "作業中", color: "indigo" };
const CHECKING: StageLook = { kind: "stage", name: "確認中", color: "pink" };
const WAITING: StageLook = { kind: "stage", name: "承認待ち", color: "orange" };
const DONE: StageLook = { kind: "stage", name: "完了", color: "green" };
const HOLD: StageLook = { kind: "stage", name: "保留", color: "gray" };
const REVIEW: StageLook = { kind: "stage", name: "社内レビュー", color: "violet" };
const STAGES: readonly StageLook[] = [TODO, DOING, CHECKING, WAITING, DONE, HOLD, REVIEW];

const TASK: KindLook = { kind: "kind", name: "タスク", color: "teal" };
const BILL: KindLook = { kind: "kind", name: "請求", color: "brown" };
const QA: KindLook = { kind: "kind", name: "QA", color: "red" };

const HIGH: PriorityLook = { kind: "priority", name: "高", color: "red", dir: "up" };
const MID: PriorityLook = { kind: "priority", name: "中", color: "amber", dir: "flat" };
const LOW: PriorityLook = { kind: "priority", name: "低", color: "gray", dir: "down" };

const MILESTONE: ColorLook = { kind: "milestone", name: "v1.0.7 公開", color: "indigo" };

const TICKETS: readonly { no: string; title: string; kind: KindLook; stage: StageLook; priority: PriorityLook }[] = [
  { no: "K-201", title: "11月分の請求書を送る", kind: BILL, stage: CHECKING, priority: HIGH },
  { no: "K-202", title: "ログイン画面の確かめ", kind: QA, stage: DOING, priority: MID },
  { no: "K-203", title: "議事録をまとめる", kind: TASK, stage: REVIEW, priority: LOW },
];

function Frame({ title, children }: { title: string; children: ReactNode }) {
  return (
    <main className="k-root k-page" aria-labelledby="mock-v1061-colors-state">
      <header className="k-page-head">
        <h1 id="mock-v1061-colors-state">{title}</h1>
      </header>
      {children}
    </main>
  );
}

function Looks({ title, looks }: { title: string; looks: readonly ColorLook[] }) {
  return (
    <section aria-label={title}>
      <h2>{title}</h2>
      <ul>
        {looks.map((look) => (
          <li key={`${look.kind}-${look.name}`}>
            <ColorFace look={look} />
          </li>
        ))}
      </ul>
    </section>
  );
}

function List() {
  return (
    <Frame title="一覧のセル">
      <table>
        <thead>
          <tr>
            <th scope="col">番号</th>
            <th scope="col">題名</th>
            <th scope="col">種別</th>
            <th scope="col">状態</th>
            <th scope="col">優先度</th>
          </tr>
        </thead>
        <tbody>
          {TICKETS.map((t) => (
            <tr key={t.no}>
              <td>{t.no}</td>
              <td>{t.title}</td>
              {[t.kind, t.stage, t.priority].map((look) => (
                <td key={look.kind}>
                  <ColorFace look={look} />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </Frame>
  );
}

function Detail() {
  return (
    <Frame title="詳細の頭と項目">
      <p>
        <ColorFace look={BILL} /> <ColorFace look={CHECKING} />
      </p>
      <dl>
        <dt>状態</dt>
        <dd>
          <ColorFace look={CHECKING} />
        </dd>
        <dt>種別</dt>
        <dd>
          <ColorFace look={BILL} />
        </dd>
        <dt>優先度</dt>
        <dd>
          <ColorFace look={HIGH} />
        </dd>
        <dt>マイルストーン</dt>
        <dd>
          <ColorFace look={MILESTONE} />
        </dd>
      </dl>
    </Frame>
  );
}

function Select() {
  return (
    <Frame title="選ぶ欄の行と選んだ値">
      <Looks title="選んだ値" looks={[CHECKING, BILL, HIGH, MILESTONE]} />
      <Looks title="状態の行" looks={STAGES} />
      <Looks title="種別の行" looks={[TASK, BILL, QA]} />
      <Looks title="優先度の行" looks={[HIGH, MID, LOW]} />
    </Frame>
  );
}

function Band() {
  return (
    <Frame title="探す帯の状態の札">
      <div role="group" aria-label="状態">
        <button type="button" aria-pressed="false">
          すべて
        </button>{" "}
        {STAGES.map((look) => (
          <button key={look.name} type="button" aria-pressed={look.name === CHECKING.name}>
            <ColorFace look={look} />
          </button>
        ))}{" "}
        <button type="button" aria-pressed="false">
          完了以外
        </button>
      </div>
    </Frame>
  );
}

function Links() {
  return (
    <Frame title="つながり">
      <ul>
        {TICKETS.map((t) => (
          <li key={t.no}>
            {t.no} {t.title} <ColorFace look={t.stage} size="sm" />
          </li>
        ))}
      </ul>
    </Frame>
  );
}

function Claude() {
  return (
    <Frame title="Claude のカード">
      <section aria-label="一覧のカード">
        <h2>一覧のカード</h2>
        <ul>
          {TICKETS.map((t) => (
            <li key={t.no}>
              {t.no} {t.title}{" "}
              <ColorTag color={t.stage.color} size="sm">
                {t.stage.name}
              </ColorTag>
            </li>
          ))}
        </ul>
      </section>
      <Looks title="1 枚のカード" looks={[CHECKING, BILL, HIGH]} />
    </Frame>
  );
}

/** K-1623 の状態だけを描く。ほかの id は null（render.tsx が続きを見る） */
export function K1623View({ id }: { id: string }) {
  if (id === "v1061-colors-list") return <List />;
  if (id === "v1061-colors-detail") return <Detail />;
  if (id === "v1061-colors-select") return <Select />;
  if (id === "v1061-colors-band") return <Band />;
  if (id === "v1061-colors-links") return <Links />;
  if (id === "v1061-colors-claude") return <Claude />;
  return null;
}

/** K-1623 が描く状態の id か */
export const isK1623 = (id: string): boolean =>
  ["list", "detail", "select", "band", "links", "claude"].some((s) => id === `v1061-colors-${s}`);
