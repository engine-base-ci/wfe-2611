// カレンダー・概要・ガントの色の下絵（K-1624・D-192.13）。色のタグ（ColorFace）に、例の会社（下絵 ticket-colors の 5）の状態・種別の色の鍵を渡すだけ（口は呼ばない）。
//   例の会社：状態「未着手」＝浅葱・「作業中」＝藍・「確認中」＝桃・「差し戻し」＝赤・「完了」＝緑、種別「タスク」＝青緑・「請求」＝茶。
//   完了と期限切れは色だけで伝えない（チェック・炎の印と読み上げの字を持つ）
import { Check, Flame } from "lucide-react";
import type { ReactNode } from "react";
import { ColorFace, type ColorLook } from "@/components/k";

type StageLook = Extract<ColorLook, { kind: "stage" }>;
type KindLook = Extract<ColorLook, { kind: "kind" }>;

const TODO: StageLook = { kind: "stage", name: "未着手", color: "teal-light" };
const DOING: StageLook = { kind: "stage", name: "作業中", color: "indigo" };
const CHECKING: StageLook = { kind: "stage", name: "確認中", color: "pink" };
const RETURNED: StageLook = { kind: "stage", name: "差し戻し", color: "red" };
const DONE: StageLook = { kind: "stage", name: "完了", color: "green" };
const TASK: KindLook = { kind: "kind", name: "タスク", color: "teal" };
const BILL: KindLook = { kind: "kind", name: "請求", color: "brown" };

const Late = () => (
  <span role="img" aria-label="期限切れ">
    <Flame aria-hidden="true" size="1em" />
  </span>
);
const Finished = () => (
  <span role="img" aria-label="完了">
    <Check aria-hidden="true" size="1em" />
  </span>
);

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

const BARS: readonly { number: string; title: string; stage: StageLook; mark?: ReactNode }[] = [
  { number: "EG-124", title: "【親】保守契約の更新（帯は親の状態の色）", stage: DOING },
  { number: "EG-125", title: "更新の条件をすり合わせる", stage: DONE, mark: <Finished /> },
  { number: "EG-126", title: "更新の見積を作る", stage: CHECKING },
  { number: "EG-128", title: "11月分の請求書を送る", stage: RETURNED, mark: <Late /> },
  { number: "EG-129", title: "契約書の更新版を送る", stage: TODO },
];

function GanttColors() {
  return (
    <Frame title="ガントの棒の色">
      <ul>
        {BARS.map((b) => (
          <li key={b.number}>
            <ColorFace look={b.stage} size="sm" /> {b.mark} {b.number} {b.title}
          </li>
        ))}
      </ul>
    </Frame>
  );
}

const DAY: readonly { number: string; title: string; kind: KindLook; stage: StageLook; late?: boolean }[] = [
  { number: "EG-128", title: "11月分の請求書", kind: BILL, stage: RETURNED, late: true },
  { number: "EG-126", title: "更新の見積", kind: TASK, stage: CHECKING },
  { number: "EG-125", title: "条件のすり合わせ", kind: TASK, stage: DONE },
];

function CalendarColors() {
  return (
    <Frame title="カレンダーの色">
      <ul>
        {DAY.map((i) => (
          <li key={i.number}>
            <ColorFace look={{ ...i.kind, name: `${i.number} ${i.title}` }} size="sm" /> {i.late ? <Late /> : null}{" "}
            <ColorFace look={i.stage} size="sm" />
          </li>
        ))}
      </ul>
    </Frame>
  );
}

const COUNTS: readonly { stage: StageLook; count: number }[] = [
  { stage: TODO, count: 6 },
  { stage: DOING, count: 7 },
  { stage: CHECKING, count: 4 },
  { stage: RETURNED, count: 2 },
  { stage: DONE, count: 45 },
];

function OverviewColors() {
  return (
    <Frame title="概要の色">
      <dl>
        {COUNTS.map((c) => (
          <div key={c.stage.name}>
            <dt>
              <ColorFace look={c.stage} size="sm" />
            </dt>
            <dd>{c.count}</dd>
          </div>
        ))}
      </dl>
      <p>
        <ColorFace look={{ kind: "milestone", name: "11 月の締め", color: "violet" }} size="sm" /> 62% 完了
      </p>
    </Frame>
  );
}

/** この区画の状態（無ければ null。render.tsx が続けて見る） */
export function viewsSample(id: string): ReactNode {
  if (id === "v1061-colors-gantt") return <GanttColors />;
  if (id === "v1061-colors-calendar") return <CalendarColors />;
  if (id === "v1061-colors-overview") return <OverviewColors />;
  return null;
}
