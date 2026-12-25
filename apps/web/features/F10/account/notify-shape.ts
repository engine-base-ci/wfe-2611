// 自分の設定 › 知らせ（K-843）：口 getNotificationSettings の答え（K-837 の「画面が使う答えの形」）→ 部品 NotifyBody の値。
//   出来事の字と並び・静かにする時間（夜と休みの日・K-1593）・いま止める・止めていても知らせるの字、止めている「いつまで」の字。
//   純粋な関数だけ（@/ を読まない・部品 notify.tsx も字をここから読む）

/** 出来事の 1 つ（口の答え） */
export interface NotifyEvent {
  key: string;
  bell: boolean;
  mail: boolean;
  /** 止められない（安全のため） */
  fixed: boolean;
}
/** getNotificationSettings・updateNotificationSettings の答え（data） */
export interface NotifyAnswer {
  workspace_id: string;
  email_digest: boolean;
  quiet_hours: QuietWire;
  paused_until: string | null;
  urgent_override: string[];
  events: NotifyEvent[];
}
/** updateNotificationSettings へ送る体（押した項目だけ） */
export type NotifyPatch =
  | { events: { key: string; bell: boolean; mail: boolean }[] }
  | { quiet_hours: QuietWire }
  | { pause: string | null }
  | { urgent_override: string[] };

export type Channel = "bell" | "mail";

/** 出来事の字と補足（下絵の字・この順に並べる。答えの順に依らない） */
export const EVENT_ROWS: readonly { key: string; name: string; detail: string }[] = [
  { key: "approval_waiting", name: "承認を待っている", detail: "自分が承認する人のとき" },
  { key: "mentioned", name: "@ で呼ばれた・担当か承認するチケットに書き込みがあった", detail: "" },
  { key: "handed_over", name: "渡された・配られた", detail: "返事の期限つき" },
  { key: "clone_stopped", name: "分身が止まった・落ちて直せない", detail: "PC が切れた・ログイン情報が切れた など" },
  { key: "clone_finished", name: "分身が実行を終えた", detail: "やったことは分身の部屋でも見られる" },
  { key: "ticket_changed", name: "自分が担当・承認するチケットが動いた", detail: "状態・期限の変化" },
  { key: "new_device", name: "新しい端末で入った", detail: "安全のため止められない" },
];

/** 静かにする時間（口の形・K-1593・D-192.11）：毎日の夜の枠（null で使わない）・一日中止める曜日・祝日も */
export interface QuietWire {
  night: { start: string; end: string } | null;
  off_days: string[];
  holidays: boolean;
}
/** 静かにする時間（画面の値）：時刻で止めないときも、選んでいた時刻は欄に残す（押せない形で見せる） */
export interface QuietValue {
  night: boolean;
  start: string;
  end: string;
  days: readonly string[];
  holidays: boolean;
}
/** 曜日の札（週の順） */
export const QUIET_DAYS: readonly { value: string; label: string }[] = [
  { value: "mon", label: "月" },
  { value: "tue", label: "火" },
  { value: "wed", label: "水" },
  { value: "thu", label: "木" },
  { value: "fri", label: "金" },
  { value: "sat", label: "土" },
  { value: "sun", label: "日" },
];
/** 時刻の選び（00:00〜23:30 の 30 分きざみ。字は頭の 0 を落とす） */
export const QUIET_TIMES: readonly { value: string; label: string }[] = Array.from({ length: 48 }, (_, i) => {
  const value = `${String(Math.floor(i / 2)).padStart(2, "0")}:${i % 2 ? "30" : "00"}`;
  return { value, label: hm(value) };
});
/** 時刻で止めない値を読んだときに欄へ入れる時刻（前の既定と同じ） */
export const QUIET_START = "20:00";
export const QUIET_END = "08:00";
export const QUIET_SAME = "始まりと終わりが同じ時刻です。違う時刻を選んでください";
export const QUIET_PENDING = "直すまで保存しません。今は前の設定のままです";

/** "08:00" → "8:00" */
export function hm(t: string): string {
  return t.startsWith("0") ? t.slice(1) : t;
}

/** 口の値 → 画面の値（keep は時刻で止めないときに欄へ残す時刻）。形の違う答え（前の { preset } など）は既定の値で描く */
export function quietValue(q: QuietWire | null | undefined, keep?: { start: string; end: string }): QuietValue {
  const order = QUIET_DAYS.map((d) => d.value);
  if (!q || !Array.isArray(q.off_days) || typeof q.holidays !== "boolean" || q.night === undefined) return QUIET_SAMPLE;
  return {
    night: q.night !== null,
    start: q.night?.start ?? keep?.start ?? QUIET_START,
    end: q.night?.end ?? keep?.end ?? QUIET_END,
    days: order.filter((d) => q.off_days.includes(d)),
    holidays: q.holidays,
  };
}

/** 画面の値 → 送る形 */
export function quietWire(v: QuietValue): QuietWire {
  return {
    night: v.night ? { start: v.start, end: v.end } : null,
    off_days: QUIET_DAYS.map((d) => d.value).filter((d) => v.days.includes(d)),
    holidays: v.holidays,
  };
}

/** 保存できない（時刻で止めるのに始まりと終わりが同じ） */
export function quietInvalid(v: QuietValue): boolean {
  return v.night && v.start === v.end;
}

/** 曜日を 1 つ押した後の値 */
export function toggleDay(v: QuietValue, day: string): QuietValue {
  const days = v.days.includes(day) ? v.days.filter((d) => d !== day) : [...v.days, day];
  return { ...v, days: QUIET_DAYS.map((d) => d.value).filter((d) => days.includes(d)) };
}

/** 夜の枠の字（「22:00〜翌 7:00」） */
export function quietRange(v: Pick<QuietValue, "start" | "end">): string {
  return `${hm(v.start)}〜${v.end < v.start ? "翌 " : ""}${hm(v.end)}`;
}

/** 一日中止める日の字（7 つは「毎日」・月〜金だけは「平日」・祝日は後ろ） */
export function quietDays(v: Pick<QuietValue, "days" | "holidays">): string {
  const all = QUIET_DAYS.filter((d) => v.days.includes(d.value)).map((d) => d.label);
  const weekdays = v.days.length === 5 && !v.days.includes("sat") && !v.days.includes("sun");
  const names = all.length === 7 ? ["毎日"] : weekdays ? ["平日"] : all;
  return [...names, ...(v.holidays ? ["祝日"] : [])].join("・");
}

/** まとめの 1 行（太字にする所は strong）。保存できない値は null */
export interface QuietSummary {
  tone: "on" | "off" | "warn";
  parts: readonly { text: string; strong?: boolean }[];
}
export function quietSummary(v: QuietValue): QuietSummary | null {
  if (quietInvalid(v)) return null;
  const d = quietDays(v);
  if (v.days.length === 7)
    return {
      tone: "warn",
      parts: [{ text: "毎日一日中", strong: true }, { text: "、メールを送りません。届くのは受け箱だけになります" }],
    };
  if (v.night && d)
    return {
      tone: "on",
      parts: [
        { text: "毎日 " },
        { text: quietRange(v), strong: true },
        { text: " と、" },
        { text: d, strong: true },
        { text: " は一日中、メールを送りません" },
      ],
    };
  if (v.night)
    return {
      tone: "on",
      parts: [{ text: "毎日 " }, { text: quietRange(v), strong: true }, { text: " は、メールを送りません" }],
    };
  if (d) return { tone: "on", parts: [{ text: d, strong: true }, { text: " は一日中、メールを送りません" }] };
  return { tone: "off", parts: [{ text: "いつでもメールを送ります（静かにする時間を使わない）" }] };
}

/** 見本（モック）と既定の値：毎日 20:00〜翌 8:00 と、土・日 */
export const QUIET_SAMPLE: QuietValue = {
  night: true,
  start: QUIET_START,
  end: QUIET_END,
  days: ["sat", "sun"],
  holidays: false,
};

/** いま止める（3 つのボタン） */
export const PAUSE_ITEMS: readonly { value: string; label: string }[] = [
  { value: "1h", label: "1 時間" },
  { value: "today", label: "今日いっぱい" },
  { value: "tomorrow_morning", label: "明日の朝まで" },
];

/** 止めていても知らせる（急ぎの 2 つ） */
export const URGENT_ITEMS: readonly { value: string; label: string }[] = [
  { value: "approval_due_today", label: "承認を待っている（期限が今日）" },
  { value: "clone_stopped", label: "分身が止まった" },
];

export const ROW_FAIL = "保存できませんでした。もう一度、押してください";
export const TOP_FAIL = "保存できませんでした。通信を確かめて、もう一度押してください";
/** 仮（K-843 の申し送り） */
export const COPY_NONE = "写す先のワークスペースがありません";
/** 仮（K-843 の申し送り） */
export const copiedText = (n: number): string => `${n} つのワークスペースに写しました`;

/** 部品の 1 行の値 */
export interface EventRowValue {
  key: string;
  name: string;
  detail: string;
  bell: boolean;
  mail: boolean;
  fixed: boolean;
}

/** 答えの出来事 → 決まった順の行（答えに無い出来事は出さない） */
export function toRows(events: readonly NotifyEvent[]): EventRowValue[] {
  return EVENT_ROWS.flatMap((r) => {
    const e = events.find((x) => x.key === r.key);
    return e ? [{ ...r, bell: e.bell, mail: e.mail, fixed: e.fixed }] : [];
  });
}

/** 時間帯ごとの時差（時間）。知らない時間帯は日本時間 */
const OFFSET_HOURS: Record<string, number> = { "Asia/Tokyo": 9, UTC: 0 };
const HOUR_MS = 60 * 60 * 1000;
/** 「次の 0:00」「明日の 8:00」と同じとみなす幅 */
const SAME_MS = 60 * 1000;
const MORNING_HOUR = 8;

/** 止めている「いつまで」の字（過ぎていれば null）。
 *  その人の時間帯で次の 0:00 なら「今日いっぱい」・明日の 8:00 なら「明日の朝まで」・ほかは「HH:mm まで」（仮・D-154.80） */
export function pausedText(until: string | null, timezone: string, now: number): string | null {
  if (!until) return null;
  const at = Date.parse(until);
  if (Number.isNaN(at) || at <= now) return null;
  const off = (OFFSET_HOURS[timezone] ?? OFFSET_HOURS["Asia/Tokyo"]!) * HOUR_MS;
  const local = new Date(now + off);
  const midnight = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate() + 1) - off;
  if (Math.abs(at - midnight) < SAME_MS) return "今日いっぱい";
  if (Math.abs(at - (midnight + MORNING_HOUR * HOUR_MS)) < SAME_MS) return "明日の朝まで";
  const t = new Date(at + off);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(t.getUTCHours())}:${p(t.getUTCMinutes())} まで`;
}

/** 部品のパネルの値 */
export interface PanelValue {
  rows: EventRowValue[];
  quiet: QuietValue;
  paused: { title: string } | null;
  urgent: string[];
}

/** 答え → パネルの値 */
export function toPanel(a: NotifyAnswer, timezone: string, now: number): PanelValue {
  const until = pausedText(a.paused_until, timezone, now);
  return {
    rows: toRows(a.events),
    quiet: quietValue(a.quiet_hours),
    paused: until ? { title: `いま止めています ・ ${until}` } : null,
    urgent: [...a.urgent_override],
  };
}

/** 押した 1 行の送る値（押した後の 2 つの値） */
export function eventPatch(
  row: Pick<EventRowValue, "key" | "bell" | "mail">,
  channel: Channel,
  value: boolean,
): { key: string; bell: boolean; mail: boolean } {
  return { key: row.key, bell: channel === "bell" ? value : row.bell, mail: channel === "mail" ? value : row.mail };
}
