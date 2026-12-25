// 知らせの出来事の名前の一覧（K-837・D-154.24・D-154.60・静かにする時間は K-1593・D-192.11）。知らせの設定の口（features/F10/me/notify.ts）と、
//   保存した受け方を読んで受け箱・メールを出す側（F7・K-67）が同じ一覧を読む（1 か所に置く）。画面の字は画面の葉が key から出す。
//   既定のベル・メールは下絵 me-notify のとおり。new_device（新しい端末で入った）は安全のため止められない（fixed）

export type NotifyChannel = "bell" | "mail";

export interface NotifyEvent {
  key: string;
  bell: boolean;
  mail: boolean;
  fixed: boolean;
}

/** 出来事 7 つ（画面に並べる順） */
export const NOTIFY_EVENTS: readonly NotifyEvent[] = [
  { key: "approval_waiting", bell: true, mail: true, fixed: false }, // 承認を待っている
  { key: "mentioned", bell: true, mail: true, fixed: false }, // @ で呼ばれた・担当か承認するチケットに書き込みがあった
  { key: "handed_over", bell: true, mail: true, fixed: false }, // 渡された・配られた
  { key: "clone_stopped", bell: true, mail: true, fixed: false }, // 分身が止まった・落ちて直せない
  { key: "clone_finished", bell: true, mail: false, fixed: false }, // 分身が実行を終えた
  { key: "ticket_changed", bell: true, mail: false, fixed: false }, // 自分が担当・承認するチケットが動いた
  { key: "new_device", bell: true, mail: true, fixed: true }, // 新しい端末で入った（止められない）
];

export const NOTIFY_EVENT_KEYS: readonly string[] = NOTIFY_EVENTS.map((e) => e.key);

/** 静かにする時間（K-1593・D-192.11）：夜の枠（毎日・30 分きざみ・終わりが始まりより前は翌日まで）と、一日中止める曜日と祝日。
 *  { night: { start: "HH:MM", end: "HH:MM" } | null, off_days: ["mon".."sun"]（重なり無し）, holidays: boolean }。
 *  祝日の暦の出どころと、読んでメールを止める側（F7・K-67）はまだ決めていない・作っていない */
export interface QuietHours {
  night: { start: string; end: string } | null;
  off_days: string[];
  holidays: boolean;
}
/** 曜日の鍵（週の順・画面の並びも同じ） */
export const QUIET_DAYS: readonly string[] = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];
/** 時刻の形（00:00〜23:30 の 30 分きざみ） */
export const QUIET_TIME = /^(?:[01]\d|2[0-3]):(?:00|30)$/;
/** 既定（前の既定の型「平日 20:00〜8:00 ・ 土日」と同じ値） */
export const QUIET_DEFAULT: QuietHours = {
  night: { start: "20:00", end: "08:00" },
  off_days: ["sat", "sun"],
  holidays: false,
};
/** 前の 4 つの型 → 新しい形（DB の移し 20261224121000_notify_quiet_free.sql の app.quiet_hours_from_preset と同じ表） */
export const QUIET_FROM_PRESET: Readonly<Record<string, QuietHours>> = {
  weekdays_night_weekend: QUIET_DEFAULT,
  every_night: { night: { start: "20:00", end: "08:00" }, off_days: [], holidays: false },
  weekend_only: { night: null, off_days: ["sat", "sun"], holidays: false },
  off: { night: null, off_days: [], holidays: false },
};

/** 止めていても知らせる急ぎの出来事 */
export const URGENT_OVERRIDES: readonly string[] = ["approval_due_today", "clone_stopped"];

/** メールのまとめの既定（読んでいないものを 30 分ごとにまとめて送る） */
export const EMAIL_DIGEST_DEFAULT = true;
