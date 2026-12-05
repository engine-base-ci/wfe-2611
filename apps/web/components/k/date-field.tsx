"use client";
// 日付を選ぶ欄（v1.0.4・K-1436・D-128.192・要望 R4）。開始日・期限の欄。押すと小窓くらいの大きさのカレンダーが欄の下に重なって開く。
//   左に早見（今日・明日・今週の金曜・来週の月曜・1 週間後・月末）、右に月の格子（日のマスは 44px 角・押す的を大きく）。
//   開始日と期限は 1 つの範囲として描く（もう片方の日付を other に渡すと、間の日を淡く塗る）。期限は今日より前を選べない（min）。
//   1 回押せば決まって閉じる。開始日は「なくす」がある（期限はなくせない・D-150 の決め）。
//   見た目の大きさ：幅 767 以上は 1 枚の小窓（早見 ＋ 格子）、767 以下は画面の幅いっぱいに出し、早見は格子の上の横並び
//   日付の計算は features/F4/due/dates をそのまま読む（期限の小窓 K-444 と同じ計算を 1 か所に保つ・components から features を読むのは K-1436 の訳のとおり）
import { Popover } from "@base-ui/react/popover";
import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import { useRef, useState } from "react";
import {
  WEEKDAYS,
  addDays,
  mmddWeek,
  monthLabel,
  monthWeeks,
  quickDates,
  shiftMonth,
  spoken,
} from "@/features/F4/due/dates";
import "./date-field.css";

/** 重なる箱と画面の端の間（正本 spacing md・16px） */
const EDGE = 16;

export interface DateFieldProps {
  label: string;
  name: string;
  value: string | null;
  today: string;
  /** これより前は選べない（期限は今日） */
  min?: string;
  /** 範囲のもう片方（期限の欄なら開始日・開始日の欄なら期限） */
  other?: { ymd: string; role: "start" | "due" } | null;
  required?: boolean;
  /** なくせる（開始日） */
  clearable?: boolean;
  error?: string | null;
  onChange?: (ymd: string | null) => void;
  /** 開いた形で描く（下絵） */
  defaultOpen?: boolean;
  /** 出す月（無ければ選んだ日の月・無ければ今日の月） */
  month?: string;
}

function monthEnd(ymd: string): string {
  return addDays(`${shiftMonth(ymd.slice(0, 7), 1)}-01`, -1);
}

function quick(today: string): { label: string; ymd: string }[] {
  return [...quickDates(today), { label: "1 週間後", ymd: addDays(today, 7) }, { label: "月末", ymd: monthEnd(today) }];
}

export function DateField(p: DateFieldProps) {
  const [month, setMonth] = useState(p.month ?? (p.value ?? p.today).slice(0, 7));
  const [open, setOpen] = useState(p.defaultOpen ?? false);
  /** 開いたときの焦点は選んだ日（無ければ今日）。早見の先頭に焦点の輪が出て「選んだ」に見えるのを避ける */
  const focusDay = useRef<HTMLButtonElement>(null);
  const focusYmd = p.value ?? p.today;
  const pick = (ymd: string | null) => {
    p.onChange?.(ymd);
    setOpen(false);
  };
  const lo = p.other?.role === "start" ? p.other.ymd : p.value;
  const hi = p.other?.role === "due" ? p.other.ymd : p.value;
  const inRange = (ymd: string) => Boolean(lo && hi && ymd > lo && ymd < hi);
  /** 間の帯の端（開始日は右半分・期限は左半分に帯を通し、丸の後ろで切れ目なくつなぐ） */
  const edgeOf = (ymd: string): "start" | "end" | undefined =>
    lo && hi && lo < hi ? (ymd === lo ? "start" : ymd === hi ? "end" : undefined) : undefined;
  const isOff = (ymd: string) => Boolean(p.min && ymd < p.min);
  return (
    <div className="k-field k-datefield" data-invalid={p.error ? "" : undefined}>
      <span className="k-label" id={`${p.name}-label`}>
        {p.label}
        {p.required ? (
          <span className="k-req" aria-hidden="true">
            *
          </span>
        ) : null}
      </span>
      <Popover.Root open={open} onOpenChange={setOpen}>
        <Popover.Trigger className="k-datefield-trigger" aria-labelledby={`${p.name}-label ${p.name}-value`}>
          <CalendarDays size={16} aria-hidden="true" className="k-datefield-icon" />
          <span id={`${p.name}-value`} className={p.value ? undefined : "k-datefield-placeholder"}>
            {p.value ? mmddWeek(p.value) : "日付を選ぶ"}
          </span>
        </Popover.Trigger>
        <Popover.Portal>
          <Popover.Positioner className="k-popup-layer" sideOffset={6} collisionPadding={EDGE} align="start">
            <Popover.Popup
              className="k-datefield-pop k-select-field"
              aria-label={`${p.label}を選ぶ`}
              initialFocus={focusDay}
            >
              <header className="k-datefield-head">
                {/* 頭の字は Popover.Title にしない：Title は小窓に aria-labelledby を付け、名前「〇〇を選ぶ」（aria-label）を「〇〇」で上書きする */}
                <span className="k-datefield-title">{p.label}</span>
                <span className="k-datefield-big">{p.value ? spoken(p.value) : "まだ決めていません"}</span>
              </header>
              <div className="k-datefield-body">
                <div className="k-datefield-quick" role="group" aria-label="すぐ決める">
                  {quick(p.today).map((q) => (
                    <button
                      key={q.label}
                      type="button"
                      className="k-datefield-q"
                      aria-pressed={p.value === q.ymd}
                      {...(isOff(q.ymd) ? { "aria-disabled": true, tabIndex: -1 } : {})}
                      onClick={() => (isOff(q.ymd) ? undefined : pick(q.ymd))}
                    >
                      <span>{q.label}</span>
                      <small>{mmddWeek(q.ymd)}</small>
                    </button>
                  ))}
                </div>
                <div className="k-datefield-cal" role="group" aria-label="カレンダー">
                  <div className="k-datefield-month">
                    <button
                      type="button"
                      className="k-datefield-nav"
                      aria-label="前の月"
                      onClick={() => setMonth(shiftMonth(month, -1))}
                    >
                      <ChevronLeft size={18} aria-hidden="true" />
                    </button>
                    <span aria-live="polite">{monthLabel(month)}</span>
                    <button
                      type="button"
                      className="k-datefield-nav"
                      aria-label="次の月"
                      onClick={() => setMonth(shiftMonth(month, 1))}
                    >
                      <ChevronRight size={18} aria-hidden="true" />
                    </button>
                  </div>
                  <div className="k-datefield-grid">
                    {WEEKDAYS.map((w, i) => (
                      <span
                        key={w}
                        className="k-datefield-wd"
                        data-weekend={i === 0 || i === 6 || undefined}
                        aria-hidden="true"
                      >
                        {w}
                      </span>
                    ))}
                    {monthWeeks(month)
                      .flat()
                      .map((c, i) =>
                        c === null ? (
                          <span key={`b${i}`} aria-hidden="true" />
                        ) : (
                          <button
                            key={c.ymd}
                            ref={c.ymd === focusYmd ? focusDay : undefined}
                            type="button"
                            className="k-datefield-day"
                            aria-label={spoken(c.ymd)}
                            aria-pressed={p.value === c.ymd}
                            aria-current={c.ymd === p.today ? "date" : undefined}
                            data-range={inRange(c.ymd) || undefined}
                            data-edge={edgeOf(c.ymd)}
                            data-other={p.other?.ymd === c.ymd || undefined}
                            {...(isOff(c.ymd)
                              ? { "aria-disabled": true, tabIndex: -1, title: "今日より前の日は選べません" }
                              : {})}
                            onClick={() => (isOff(c.ymd) ? undefined : pick(c.ymd))}
                          >
                            <span className="k-datefield-dot">{c.day}</span>
                          </button>
                        ),
                      )}
                  </div>
                </div>
              </div>
              <footer className="k-datefield-foot">
                {p.other ? (
                  <span className="k-datefield-other">
                    {p.other.role === "start" ? "開始日" : "期限"} {mmddWeek(p.other.ymd)}
                  </span>
                ) : (
                  <span />
                )}
                <span className="k-datefield-acts">
                  <button type="button" className="k-datefield-link" onClick={() => setMonth(p.today.slice(0, 7))}>
                    今日の月へ
                  </button>
                  {p.clearable && p.value ? (
                    <button type="button" className="k-datefield-link" onClick={() => pick(null)}>
                      日付をなくす
                    </button>
                  ) : null}
                </span>
              </footer>
            </Popover.Popup>
          </Popover.Positioner>
        </Popover.Portal>
      </Popover.Root>
      {p.error ? <p className="k-err">{p.error}</p> : null}
    </div>
  );
}
