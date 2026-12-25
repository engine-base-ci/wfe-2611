"use client";
// 期間のタイムライン（共通の部品・K-2002）。仮説と施策 /hypotheses と 目標 /goals の両方が使う（元の下絵の同じ形 D-079 を 1 つにした）。
//   部品の決まり：
//   - いつ出すか：画面の切り替え（タブ）で「タイムライン」を選んだ時だけ。月の列（5〜6 か月）に、行ごとの棒を置く。
//   - どの形で出すか：棒＝期間（目標・施策）／ひし形の札＝検証の時期（月の終わりに寄せる）／灰の棒＝終わった物・効かなかった物（消さずに残す）。
//     今月の列は見出しに「今月」の札。左に名前と補足、右に月の列。狭い幅は箱の中で横に流す（頁は横にはみ出さない）。
//   - 押した後：行（ボタン）を押すと、その行が選ばれた形（aria-pressed）になり、横の欄（1023 以下は下）に 1 件の中身（種類・題・期間・進み・値の並び・操作）を出す。
//     選ぶ動きは呼ぶ側が持つ（この部品は selectedKey と onSelect を受けるだけ・口を呼ばない）。
import { useState } from "react";
import { Diamond } from "lucide-react";
import { Badge, Button, Row } from "@/components/k";
import { Card, KV, Meter, Note, Split, Stack } from "@/features/V2/parts";
import "./timeline.css";

export type TimelineKind = "bar" | "check" | "done";

export interface TimelineRow {
  key: string;
  title: string;
  note: string;
  /** bar＝期間の棒・check＝検証の時期（ひし形）・done＝終わった物（灰の棒） */
  kind: TimelineKind;
  /** 始まる月（1 始まり・months の何番目か） */
  from: 1 | 2 | 3 | 4 | 5 | 6;
  /** 何か月ぶんか */
  span: 1 | 2 | 3 | 4 | 5 | 6;
  /** 棒・札の中の字 */
  label: string;
}

export interface TimelineAct {
  label: string;
  /** 行き先（本物の道）。無ければその場の操作のボタン */
  href?: string;
  variant?: "outlined" | "ghost";
}

export interface TimelineDetail {
  key: string;
  kind: string;
  title: string;
  sub: string;
  progress?: { label: string; value: number };
  items: readonly { k: string; v: string }[];
  acts: readonly TimelineAct[];
}

export interface TimelineProps {
  label: string;
  months: readonly string[];
  /** 今月（1 始まり） */
  nowMonth: number;
  rows: readonly TimelineRow[];
  details: readonly TimelineDetail[];
  selectedKey: string;
  onSelect?: (key: string) => void;
  foot?: string;
}

function DetailCard({ d }: { d: TimelineDetail }) {
  return (
    <Card title={d.title}>
      <Note>{`${d.kind} · ${d.sub}`}</Note>
      {d.progress ? <Meter label={d.progress.label} value={d.progress.value} text={`${d.progress.value}%`} /> : null}
      <KV items={d.items} />
      {d.acts.length > 0 ? (
        <Row>
          {d.acts.map((a) =>
            a.href ? (
              <a key={a.label} className="k-btn" data-variant={a.variant ?? "outlined"} data-size="md" href={a.href}>
                {a.label}
              </a>
            ) : (
              <Button key={a.label} variant={a.variant ?? "outlined"}>
                {a.label}
              </Button>
            ),
          )}
        </Row>
      ) : null}
    </Card>
  );
}

export function Timeline({ label, months, nowMonth, rows, details, selectedKey, onSelect, foot }: TimelineProps) {
  const detail = details.find((d) => d.key === selectedKey);
  const cols = months.length;
  return (
    <Split
      main={
        <>
          <div className="k-v2tl" role="group" aria-label={label} tabIndex={0}>
            <div className="k-v2tl-in">
              <div className="k-v2tl-head">
                <span className="k-v2tl-name" />
                <span className="k-v2tl-track" data-cols={cols}>
                  {months.map((m, i) => (
                    <span key={m} className="k-v2tl-month">
                      {m}
                      {i + 1 === nowMonth ? <Badge tone="progress">今月</Badge> : null}
                    </span>
                  ))}
                </span>
              </div>
              {rows.map((r) => (
                <button
                  key={r.key}
                  type="button"
                  className="k-v2tl-row"
                  aria-pressed={r.key === selectedKey}
                  onClick={() => onSelect?.(r.key)}
                >
                  <span className="k-v2tl-name">
                    <span className="k-v2tl-title">{r.title}</span>
                    <span className="k-v2tl-note">{r.note}</span>
                  </span>
                  <span className="k-v2tl-track" data-cols={cols}>
                    <span className="k-v2tl-mark" data-kind={r.kind} data-from={r.from} data-span={r.span}>
                      {r.kind === "check" ? <Diamond aria-hidden="true" size={12} /> : null}
                      <span className="k-v2tl-label">{r.label}</span>
                    </span>
                  </span>
                </button>
              ))}
            </div>
          </div>
          {foot ? <Note>{foot}</Note> : null}
        </>
      }
      side={detail ? <DetailCard d={detail} /> : <Note>行を押すと、ここに 1 件の中身が出ます。</Note>}
    />
  );
}

/** タイムライン 1 枚ぶんの値（画面の props にそのまま置く） */
export interface TimelineData {
  months: readonly string[];
  /** 今月（1 始まり） */
  nowMonth: number;
  rows: readonly TimelineRow[];
  details: readonly TimelineDetail[];
  /** 最初に選ばれている行 */
  firstKey: string;
  foot: string;
}

/** タブの中身として置く形：上に読み方の 1 行・下にタイムライン。行を選ぶ動きをここで持つ */
export function TimelinePanel({ label, note, data }: { label: string; note: string; data: TimelineData }) {
  const [picked, setPicked] = useState(data.firstKey);
  return (
    <Stack>
      <Note>{note}</Note>
      <Timeline
        label={label}
        months={data.months}
        nowMonth={data.nowMonth}
        rows={data.rows}
        details={data.details}
        selectedKey={picked}
        onSelect={setPicked}
        foot={data.foot}
      />
    </Stack>
  );
}
