"use client";
// 概要（キャンバス Overview・D-128.10・D-151.10）の部品：最近の更新・状態の内訳・残りの量・マイルストーン・分類ごと。値を受け取って描くだけ（K-480）。
//   契約どおりに出すのは 状態の内訳・マイルストーンの進み・最近の更新。「残りの量」と「分類ごと」は契約にも決定にも無いので、空の枠をグレーで押せない形に置く（D-145.9）。
//   マイルストーンは開始日・終わりの日の列が無い間は 0 件（空の一言を出す）。同じチケットはまとめて 1 行（D-128.10）
import type { ReactNode } from "react";
import { ColorTag, type ColorKey } from "@/components/k";
import { personTone } from "@/components/k/tone";
import { ColorRect } from "../gantt/gantt-bar";
import "./tones.css";

export interface UpdateItem {
  initial: string;
  /** した人の id（丸の色は personTone）。仕組みは null */
  personId: string | null;
  who: string;
  /** 「チケットを」「チケットに」など、名前の次に続く言葉 */
  verb: string;
  tag: string;
  /** 更新の種類（札の色は種類で決まる・overview.css） */
  kind: "post" | "change" | "system" | "decision";
  when: string;
  number: string;
  title: string;
  /** 変更の 1 行（「成果物を作成 → 確認 ① 2 件確実 …」） */
  change: string;
  href?: string;
}
export interface UpdateDay {
  label: string;
  items: readonly UpdateItem[];
}
export interface UpdateFilter {
  label: string;
  current?: boolean;
  /** 押したとき（手元で絞る）。無ければ押しても何もしない */
  onPick?: () => void;
  /** 押せない札（aria-disabled・Tab で止まらない） */
  disabled?: boolean;
}
export interface UpdateFeedProps {
  filters: readonly UpdateFilter[];
  days: readonly UpdateDay[];
  /** 0 件のときの 1 行（無ければ「最近の更新はありません」） */
  none?: string;
}

function Box({
  id,
  title,
  aside,
  empty,
  tip,
  children,
}: {
  id: string;
  title: string;
  aside?: ReactNode;
  /** 空の枠（グレー・押せない形） */
  empty?: boolean;
  tip?: string;
  children: ReactNode;
}) {
  return (
    <section
      className="k-f7-overview-box"
      aria-labelledby={id}
      data-empty={empty || undefined}
      aria-disabled={empty ? "true" : undefined}
      title={tip}
    >
      <h2 id={id} className="k-f7-overview-box-title">
        {title}
        {aside ? <span className="k-f7-overview-box-aside">{aside}</span> : null}
      </h2>
      {children}
    </section>
  );
}

/** 最近の更新：日ごとの見出しと、1 件 3 行（誰が・どのチケット・変更の 1 行） */
export function UpdateFeed({ filters, days, none }: UpdateFeedProps) {
  return (
    <section className="k-f7-overview-box" aria-labelledby="k-f7-overview-feed">
      <div className="k-f7-overview-box-title">
        <h2 id="k-f7-overview-feed" className="k-f7-overview-box-heading">
          最近の更新
        </h2>
        <span className="k-f7-overview-chips" role="group" aria-label="更新の種類">
          {filters.map((f) => (
            <button
              key={f.label}
              type="button"
              className="k-f7-overview-chip"
              data-current={f.current || undefined}
              aria-pressed={f.current ?? false}
              aria-disabled={f.disabled ? "true" : undefined}
              tabIndex={f.disabled ? -1 : undefined}
              onClick={f.disabled ? undefined : f.onPick}
            >
              {f.label}
            </button>
          ))}
        </span>
      </div>
      {days.length === 0 ? <p className="k-f7-overview-none">{none ?? "最近の更新はありません"}</p> : null}
      {days.map((d) => (
        <div key={d.label}>
          <h3 className="k-f7-overview-day-label">{d.label}</h3>
          <ul className="k-f7-overview-events">
            {d.items.map((e, i) => (
              <li key={`${e.number}-${e.tag}-${i}`} className="k-f7-overview-event">
                <span
                  className="k-f7-overview-avatar"
                  data-f7-tone={e.personId ? personTone(e.personId) : "hold"}
                  aria-hidden="true"
                >
                  {e.initial}
                </span>
                <div className="k-f7-overview-event-body">
                  <div className="k-f7-overview-event-head">
                    <b>{e.who}</b> が {e.verb}
                    <span className="k-f7-overview-tag" data-event={e.kind}>
                      {e.tag}
                    </span>
                    <span className="k-list-dim k-f7-overview-event-when">{e.when}</span>
                  </div>
                  <div>
                    <a className="k-list-link k-list-number" href={e.href ?? "#"}>
                      {e.number}
                    </a>{" "}
                    <span>{e.title}</span>
                  </div>
                  <div className="k-list-dim">{e.change}</div>
                </div>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </section>
  );
}

export interface StatusCount {
  label: string;
  count: number;
  /** 状態の色の鍵（colorOf の答え） */
  color: ColorKey;
}
export interface StatusBarProps {
  /** 「62% 完了（72 件中 45）」 */
  summary: string;
  counts: readonly StatusCount[];
}

/** 棒の段（幅は合計を 100 とした割合・x は前の段の幅の和）。データで決まる幅は style でなく svg の rect の属性で書く */
function barSegments(counts: readonly StatusCount[]) {
  const total = counts.reduce((sum, c) => sum + Math.max(0, c.count), 0);
  return counts.reduce<{ label: string; color: ColorKey; x: number; width: number }[]>((acc, c) => {
    const last = acc[acc.length - 1];
    const x = last ? last.x + last.width : 0;
    const width = total > 0 ? (Math.max(0, c.count) / total) * 100 : 0;
    return [...acc, { label: c.label, color: c.color, x, width }];
  }, []);
}

/** 進みの割合を 0〜100 に収める */
const clampPercent = (n: number) => Math.min(100, Math.max(0, n));

/** 状態の内訳：1 本の棒と、状態ごとの件数 */
export function StatusBar({ summary, counts }: StatusBarProps) {
  return (
    <Box id="k-f7-overview-status" title="状態" aside={summary}>
      <div className="k-f7-overview-bar" role="img" aria-label="状態の内訳">
        <svg className="k-f7-overview-svg" viewBox="0 0 100 1" preserveAspectRatio="none" aria-hidden="true">
          {barSegments(counts).map((c) => (
            <ColorRect key={c.label} color={c.color} x={c.x} width={c.width} />
          ))}
        </svg>
      </div>
      <dl className="k-f7-overview-counts">
        {counts.map((c) => (
          <div key={c.label}>
            <dt>
              <ColorTag color={c.color} size="sm">
                {c.label}
              </ColorTag>
            </dt>
            <dd>{c.count}</dd>
          </div>
        ))}
      </dl>
    </Box>
  );
}

/** 残りの量（折れ線）：契約にも決定にも無いので、空の枠をグレーで置く */
export function RemainingLine() {
  return (
    <Box id="k-f7-overview-remaining" title="残りの量" empty tip="残りの量（準備中）">
      <div className="k-f7-overview-frame" aria-hidden="true" />
      <div className="k-f7-overview-legend" aria-hidden="true">
        <span>━ 実績</span>
        <span>┅ 予定</span>
      </div>
    </Box>
  );
}

export interface MilestoneRow {
  name: string;
  percent: number;
  /** 「11/30 まで ・ 残り 13 件」「10/31 終了」 */
  end: string;
  /** マイルストーンの色の鍵（colorOf の答え） */
  color: ColorKey;
  href?: string;
}

/** マイルストーンの進み。0 件のときは一言（案）を出す */
export function MilestoneList({ items }: { items: readonly MilestoneRow[] }) {
  return (
    <Box id="k-f7-overview-milestones" title="マイルストーン">
      {items.length === 0 ? (
        <p className="k-f7-overview-none">マイルストーンはまだありません</p>
      ) : (
        <ul className="k-f7-overview-milestones">
          {items.map((m) => (
            <li key={m.name}>
              <div className="k-f7-overview-milestone-head">
                <a className="k-list-link" href={m.href ?? "#"}>
                  <ColorTag color={m.color} size="sm" mark="flag">
                    {m.name}
                  </ColorTag>
                </a>
                <span className="k-list-dim">{m.percent}% 完了</span>
              </div>
              <div className="k-f7-overview-meter" role="img" aria-label={`${m.percent}% 完了`}>
                <svg className="k-f7-overview-svg" viewBox="0 0 100 1" preserveAspectRatio="none" aria-hidden="true">
                  <ColorRect color={m.color} width={clampPercent(m.percent)} />
                </svg>
              </div>
              <div className="k-list-dim">{m.end}</div>
            </li>
          ))}
        </ul>
      )}
    </Box>
  );
}

/** 分類ごと：契約にも決定にも無いので、空の枠をグレーで置く */
export function ClassCounts() {
  return (
    <Box id="k-f7-overview-classes" title="分類ごと" empty tip="分類ごと（準備中）">
      <div className="k-f7-overview-frame" data-short aria-hidden="true" />
    </Box>
  );
}

export interface OverviewPanelsProps {
  feed: UpdateFeedProps;
  status: StatusBarProps;
  milestones: readonly MilestoneRow[];
}

/** 概要の本文：左に最近の更新、右に 状態・残りの量・マイルストーン・分類ごと */
export function OverviewPanels({ feed, status, milestones }: OverviewPanelsProps) {
  return (
    <div className="k-list-body k-fixed-scroll" data-panes="wide">
      <section className="k-list-main" aria-labelledby="tickets-title">
        <UpdateFeed {...feed} />
      </section>
      <aside className="k-list-side" aria-label="概要の右の列">
        <StatusBar {...status} />
        <RemainingLine />
        <MilestoneList items={milestones} />
        <ClassCounts />
      </aside>
    </div>
  );
}
