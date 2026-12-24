"use client";
// 静かにする時間の 1 行目「夜と休みの日」（K-1593・D-192.11・下絵 notify-night-holiday の案 A）。値を受け取って描くだけ。
//   時刻で止める（使う・使わない＋始まりと終わりの選ぶ欄・終わりが前なら「翌日」）・一日中止める曜日（月〜日の札）・祝日も・まとめの 1 行。
//   始まりと終わりが同じ時刻は誤りの行を出し、まとめの代わりに「直すまで保存しません」（保存するかは呼び手が quietInvalid で決める）。
//   読み上げ：誤りの行（role="alert"）が 1 回だけ知らせ、2 つの時刻の欄はその行を説明（aria-describedby）に持つ。誤りの間のまとめは読み上げない（aria-live off）。
//   本番（notify-screen.tsx）は value と onChange を渡す。渡さない呼び方（モック）は sample の値を自分で持って押せる
import { useId, useState } from "react";
import { AlertCircle, AlertTriangle, CalendarDays, MailX, Moon } from "lucide-react";
import { Checkbox, KSelect, type KOption } from "@/components/k";
import { Switch } from "@/components/k/switch";
import {
  QUIET_DAYS,
  QUIET_PENDING,
  QUIET_SAME,
  QUIET_SAMPLE,
  QUIET_TIMES,
  ROW_FAIL,
  quietInvalid,
  quietSummary,
  toggleDay,
  type QuietValue,
} from "./notify-shape";
import "./quiet-hours.css";

const TIME_OPTIONS: readonly KOption[] = QUIET_TIMES.map((t) => ({
  value: t.value,
  label: t.label,
  look: { kind: "plain", name: t.label },
}));
const DETAIL = "このあいだはメールを送らない（受け箱にはたまる）";

export interface QuietRowProps {
  /** 今の値（渡せば押した値を持たない形で描く） */
  value?: QuietValue | undefined;
  onChange?: ((next: QuietValue) => void) | undefined;
  /** 保存できなかった（行の補足を失敗の字にする） */
  failed?: boolean | undefined;
  /** モックの初めの値（value を渡さないとき） */
  sample?: QuietValue | undefined;
}

function Summary({ v }: { v: QuietValue }) {
  const s = quietSummary(v);
  if (!s)
    return (
      <div className="k-f10a-qsum" data-tone="off" aria-live="off">
        <AlertCircle size={14} aria-hidden="true" />
        <span>{QUIET_PENDING}</span>
      </div>
    );
  const Icon = s.tone === "warn" ? AlertTriangle : MailX;
  return (
    <div className="k-f10a-qsum" data-tone={s.tone} aria-live="polite">
      <Icon size={14} aria-hidden="true" />
      <span>
        {s.parts.map((p, i) => (p.strong ? <strong key={i}>{p.text}</strong> : <span key={i}>{p.text}</span>))}
      </span>
    </div>
  );
}

export function QuietRow({ value, onChange, failed, sample }: QuietRowProps) {
  const [own, setOwn] = useState<QuietValue>(sample ?? QUIET_SAMPLE);
  const v = value ?? own;
  const set = (next: QuietValue) => (value ? onChange?.(next) : setOwn(next));
  const bad = quietInvalid(v);
  const errId = useId();
  const time = (key: "start" | "end", label: string) => (
    <span className="k-f10a-qsel">
      <KSelect
        label={label}
        labelHidden
        name={`quiet-${key}`}
        options={TIME_OPTIONS}
        value={v[key]}
        disabled={!v.night}
        invalid={bad}
        describedBy={bad ? errId : undefined}
        onChange={(t) => (t ? set({ ...v, [key]: t }) : undefined)}
      />
    </span>
  );
  return (
    <li className="k-set-row">
      <span className="k-set-main">
        <span className="k-set-name">夜と休みの日</span>
        <span className="k-set-detail">{failed ? ROW_FAIL : DETAIL}</span>
      </span>
      <div className="k-f10a-qblock" role="group" aria-label="夜と休みの日を決める">
        <div className="k-f10a-qline">
          <span className="k-f10a-qlabel">
            <Moon size={14} aria-hidden="true" />
            時刻で止める
          </span>
          <span className="k-f10a-qctrl">
            <Switch
              checked={v.night}
              label="時刻で止める"
              text={{ on: "使う", off: "使わない" }}
              onToggle={() => set({ ...v, night: !v.night })}
            />
            <span className="k-f10a-qpair">
              <span className="k-f10a-qseg">
                {time("start", "始まりの時刻")}
                <span className="k-f10a-qword">から</span>
              </span>
              <span className="k-f10a-qseg">
                {v.night && v.end < v.start ? <span className="k-f10a-qword">翌日</span> : null}
                {time("end", "終わりの時刻")}
                <span className="k-f10a-qword">まで</span>
              </span>
            </span>
          </span>
        </div>
        {bad ? (
          <div className="k-f10a-qline">
            <span />
            <span id={errId} className="k-err k-f10a-qerr" role="alert">
              <AlertCircle size={14} aria-hidden="true" />
              {QUIET_SAME}
            </span>
          </div>
        ) : null}
        <div className="k-f10a-qline">
          <span className="k-f10a-qlabel">
            <CalendarDays size={14} aria-hidden="true" />
            一日中止める日
          </span>
          <span className="k-f10a-qstack">
            <span className="k-f10a-qdays" role="group" aria-label="一日中止める曜日">
              {QUIET_DAYS.map((d) => (
                <button
                  key={d.value}
                  type="button"
                  className="k-f10a-day"
                  aria-pressed={v.days.includes(d.value)}
                  onClick={() => set(toggleDay(v, d.value))}
                >
                  {d.label}
                </button>
              ))}
            </span>
            <Checkbox
              size="sm"
              checked={v.holidays}
              onChange={(ev) => set({ ...v, holidays: ev.currentTarget.checked })}
              data-choice="f10-notify"
            >
              祝日も
            </Checkbox>
          </span>
        </div>
        <Summary v={v} />
      </div>
    </li>
  );
}
