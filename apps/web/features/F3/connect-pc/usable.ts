// 「PC と使った量」の決まりの関数（K-1512・D-191.1〜D-191.4）。React を読まない（単体の試験が DOM なしで読む）。
//   一覧の usable（K-1510）の読み・札・補足・1 往復の進み・見続けて切れた行・この PC の Bridge のカードの決め・端末の見分け・置き換えの進み。
//   usable が無い・知らない値の答え（K-1510 が入る前の口）は前の出し方のまま（札・補足は state で決める）
import type { LocalUpdate } from "@/lib/bridge-presence";
import type { Device } from "./devices";
import type { PairDeviceHints } from "./pair-device";

/* ---------------- 日時（日本時間） ---------------- */

const JST: Intl.DateTimeFormatOptions = { timeZone: "Asia/Tokyo", month: "2-digit", day: "2-digit" };

/** 日本時間の MM/DD（time＝true なら MM/DD HH:MM）。読めない日時は null（嘘の日時を出さない） */
export function jstStamp(iso: string | null | undefined, time = false): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  const parts = new Intl.DateTimeFormat("ja-JP", {
    ...JST,
    ...(time ? { hour: "2-digit", minute: "2-digit", hourCycle: "h23" } : {}),
  }).formatToParts(d);
  const v = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return time ? `${v("month")}/${v("day")} ${v("hour")}:${v("minute")}` : `${v("month")}/${v("day")}`;
}
/** 日本時間の HH:MM（読めなければ null） */
const jstTime = (iso: string | null | undefined): string | null => jstStamp(iso, true)?.split(" ")[1] ?? null;

const nameOf = (d: Device): string => d.device_label ?? "この PC";

/* ---------------- 進みの行（verify-steps.tsx が描く） ---------------- */

export type StepState = "done" | "now" | "todo" | "fail";
export interface CheckStep {
  text: string;
  state: StepState;
  /** 右に添える小さな字（下絵の秒・版）。口が段ごとの時刻を返さないので本番は出さない */
  meta?: string;
}

const ROUND_TRIP = ["Bridge が返事をした", "この PC で自分の AI が動く", "確かめの仕事が 1 往復した"] as const;

/** 1 往復の確かめの 3 段。at＝どこまで済んだか（0〜3）・fail＝その段で通らなかった */
export function roundTrip(at: 0 | 1 | 2 | 3, fail = false, metas: readonly (string | undefined)[] = []): CheckStep[] {
  return ROUND_TRIP.map((text, i) => {
    const state: StepState = i < at ? "done" : i === at ? (fail ? "fail" : "now") : "todo";
    const meta = metas[i];
    return meta ? { text, state, meta } : { text, state };
  });
}

/* ---------------- 一覧の usable ---------------- */

export type Usable = "waiting" | "checking" | "ready" | "failed" | "lost" | "old";
const USABLE: readonly string[] = ["waiting", "checking", "ready", "failed", "lost", "old"];

/** 一覧の usable。6 つのどれでもなければ null（古い答え・前の出し方） */
export function usableOf(d: Device): Usable | null {
  return typeof d.usable === "string" && USABLE.includes(d.usable) ? (d.usable as Usable) : null;
}

export interface Probe {
  state: "checking" | "ready" | "failed";
  asked_at: string;
  done_at: string | null;
  code: string | null;
  detail: string | null;
}
const PROBE_STATES: readonly string[] = ["checking", "ready", "failed"];
const strOrNull = (v: unknown): string | null => (typeof v === "string" ? v : null);

/** 一覧の probe。入れ物で state が 3 つのどれかの時だけ */
export function probeOf(d: Device): Probe | null {
  const p = d.probe;
  if (typeof p !== "object" || p === null) return null;
  const o = p as Record<string, unknown>;
  if (typeof o["state"] !== "string" || !PROBE_STATES.includes(o["state"])) return null;
  return {
    state: o["state"] as Probe["state"],
    asked_at: strOrNull(o["asked_at"]) ?? "",
    done_at: strOrNull(o["done_at"]),
    code: strOrNull(o["code"]),
    detail: strOrNull(o["detail"]),
  };
}

/* ---------------- 札と補足 ---------------- */

export type Tone = "neutral" | "progress" | "success" | "danger" | "warning";
export interface Pill {
  tone: Tone;
  text: string;
}
const PILL: Record<Usable, Pill> = {
  waiting: { tone: "neutral", text: "返事を待っています" },
  checking: { tone: "progress", text: "確かめています" },
  ready: { tone: "success", text: "使える" },
  failed: { tone: "danger", text: "使えない" },
  lost: { tone: "warning", text: "切れている" },
  old: { tone: "danger", text: "使えない" },
};
/** usable の無い古い答えの札（前の出し方） */
const LEGACY_PILL: Record<Device["state"], Pill> = {
  live: { tone: "success", text: "つながっている" },
  asleep: { tone: "warning", text: "切れている" },
  waiting: { tone: "neutral", text: "返事を待っています" },
};

export function pillOf(d: Device): Pill {
  const u = usableOf(d);
  return u ? PILL[u] : LEGACY_PILL[d.state];
}

/** 行の補足の頭（usable ごと）。null なら版だけ */
function detailHead(d: Device, u: Usable, thisPc: boolean): string | null {
  const joined = jstStamp(d.connected_at);
  const joinedText = joined ? `${joined} につないだ` : null;
  switch (u) {
    case "ready": {
      const at = jstStamp(d.verified_at, true);
      return at ? `${at} に確かめた` : null;
    }
    case "checking":
      // 前に通った確かめが在れば「つなぎ直し」（仕事を渡す前の 1 往復・A7 も同じ出し方・P39）
      if (d.verified_at) return "つなぎ直しています";
      return thisPc ? "この PC" : joinedText;
    case "lost": {
      const verified = jstStamp(d.verified_at, true);
      if (verified) return `最後に確かめた ${verified}`;
      const seen = jstStamp(d.last_seen_at, true);
      return seen ? `最後に見えた ${seen}` : "最後に見えた時刻はまだありません";
    }
    case "failed": {
      const p = probeOf(d);
      const at = jstStamp(p?.done_at ?? p?.asked_at, true);
      return at ? `${at} の確かめが通らなかった` : "確かめが通らなかった";
    }
    case "old":
      return joinedText;
    case "waiting":
      return null;
  }
}

/** 前の出し方の補足（usable が無い答え） */
function legacyDetail(d: Device): string {
  if (d.state === "waiting")
    return `${nameOf(d)} はつながりました。最初の知らせが届くと「つながっています」に変わります`;
  if (d.state === "asleep") {
    const seen = jstStamp(d.last_seen_at, true);
    return seen ? `最後に見えた ${seen}` : "最後に見えた時刻はまだありません";
  }
  const joined = jstStamp(d.connected_at);
  const app = d.version ? `Kaname の常駐アプリ v${d.version}` : null;
  return [joined ? `${joined} につないだ` : null, app].filter(Boolean).join(" ・ ");
}

/** 行の補足（日時は日本時間・版は「Bridge v<版>」・版が無ければ付けない） */
export function detailOf(d: Device, o: { thisPc: boolean }): string {
  const u = usableOf(d);
  if (!u) return legacyDetail(d);
  if (u === "waiting") return `${nameOf(d)} はつながりました。最初の知らせが届くと「確かめています」に変わります`;
  const version = d.version ? `Bridge v${d.version}` : null;
  return [detailHead(d, u, o.thisPc), version].filter(Boolean).join(" ・ ");
}

/* ---------------- 1 往復の進み ---------------- */

/** 通らなかった段：時間の内に返らない（E-CONN-022）は 3 段目、ほかは 2 段目 */
export function failStepOf(code: string | null): 1 | 2 {
  return code === "E-CONN-022" ? 2 : 1;
}

/** 行と小窓の進み。checking と failed だけ（ほかは null）。verify はこの PC の /ping の verify（この PC の行にだけ渡す・P27） */
export function stepsOf(d: Device, o?: { verify?: unknown }): CheckStep[] | null {
  const u = usableOf(d);
  if (u === "checking") return o?.verify === "checking" || o?.verify === "ready" ? roundTrip(2) : roundTrip(1);
  if (u === "failed") return roundTrip(failStepOf(probeOf(d)?.code ?? null), true);
  return null;
}

/* ---------------- 見続けて切れた ---------------- */

/** 切れる前に見ていた usable（これから lost になった行だけ知らせる） */
const WATCHED: readonly (Usable | null)[] = ["ready", "checking", "failed", "old"];

/** 前の読みで lost でなかった行が、次の読みで lost になった行。開いた最初の読み・前から lost・前の読みに無い行は出さない */
export function lostNow(prev: readonly Device[] | null, next: readonly Device[]): Device[] {
  if (!prev) return [];
  const before = new Map(prev.map((d) => [d.id, usableOf(d)]));
  return next.filter((d) => usableOf(d) === "lost" && before.has(d.id) && WATCHED.includes(before.get(d.id) ?? null));
}

/** 切れた知らせの本文の続き */
export const LOST_BODY = "PC が眠ったか、Bridge が閉じたかもしれません。";

export function lostText(d: Device): { title: string; body: string } {
  const at = jstTime(d.last_seen_at);
  return {
    title: `${nameOf(d)} と切れました`,
    body: at ? `${at} から返事がありません。${LOST_BODY}` : `返事がありません。${LOST_BODY}`,
  };
}

/** ほかの PC の切れた行の 1 行（この画面からは起こせない・開く場所だけ） */
export const OTHER_PC_LOST = (name: string): string =>
  `この画面からはつなぎ直せません。${name} を起こして Bridge を開くと、自分でつなぎ直します`;

/** この PC の id：/ping の device_id を先に、無ければ前に覚えた id */
export function thisPcIdOf(ping: { device_id?: string | null } | null, remembered: string | null): string | null {
  return ping?.device_id || remembered || null;
}

/* ---------------- この PC の Bridge のカード ---------------- */

export type Compare = "same" | "old" | "newer" | "broken" | "unknown";
const COMPARES: readonly string[] = ["same", "old", "newer", "broken"];

/** 版の比べの口（getLatestBridgeRelease の ?version=）の答えの compare。配っていない・無い・知らない値は unknown */
export function compareOf(data: unknown): Compare {
  if (typeof data !== "object" || data === null) return "unknown";
  const c = (data as { compare?: unknown }).compare;
  return typeof c === "string" && COMPARES.includes(c) ? (c as Compare) : "unknown";
}

export type ThisPcKind =
  "same" | "same-unknown" | "old" | "updating" | "update-failed" | "broken" | "closed" | "other-account" | "dev";

/** 置き換えの流れ（use-this-pc.ts が持つ）。steps は Bridge の進みの段 */
export interface UpdateView {
  phase: "updating" | "failed";
  steps: { text: string; state: string }[];
  message: string | null;
}

export interface ThisPcInput {
  where: "loading" | "app" | "installed" | "web";
  ping: { version?: string | null; connected?: boolean; device_id?: string | null } | null;
  compare: Compare;
  devices: readonly Device[];
  otherAccount: boolean;
  update: UpdateView | null;
  channel: "prod" | "dev";
  seen: boolean;
  thisId: string | null;
}

/** この PC の Bridge のカードの形（上から先に当たった物）。null はカードなし */
export function thisPcKindOf(x: ThisPcInput): ThisPcKind | null {
  if (x.where === "app") return null; // ⓪ Bridge の窓の中は自分でつなぐ
  if (x.update) return x.update.phase === "updating" ? "updating" : "update-failed"; // ① where を問わない
  if (x.where === "installed" && x.ping) {
    if (x.otherAccount) return "other-account"; // ②
    const id = x.ping.device_id;
    const linked = x.ping.connected === true && !!id && x.devices.some((d) => d.id === id);
    const noVersion = !x.ping.version;
    // ③ つないでいて、比べが古い・壊れたでなければカードなし（版が空＝比べられない も同じ・P42）
    if (linked && (noVersion || x.compare === "same" || x.compare === "unknown" || x.compare === "newer")) return null;
    if (noVersion || x.compare === "broken") return "broken"; // ④
    if (x.compare === "old") return "old"; // ⑤
    if (x.channel === "dev") return "dev"; // ⑥
    return x.compare === "same" ? "same" : "same-unknown"; // ⑦ ⑧
  }
  if (x.where === "web" && x.seen) {
    // 覚えたこの PC の id が一覧に在れば、切れた行が受け持つ
    if (x.thisId && x.devices.some((d) => d.id === x.thisId)) return null;
    return "closed";
  }
  return null;
}

/* ---------------- 端末の見分け ---------------- */

export type Device3 = "mac" | "win" | "unknown";
/** iPad は「Macintosh」を名乗り、触れる点を 2 つ以上持つ（pair-device.ts と同じ考え） */
const TOUCH_AS_MAC = 2;

/** 受け取る物を選ぶための端末（Mac は Universal 1 本なのでチップは見ない・D-191.4）。分からなければ unknown */
export function deviceOf(h: PairDeviceHints): Device3 {
  const touch = (h.maxTouchPoints ?? 0) >= TOUCH_AS_MAC;
  if (h.platform && /^macOS$/i.test(h.platform)) return touch ? "unknown" : "mac";
  if (h.platform && /^Windows$/i.test(h.platform)) return "win";
  if (/\bMacintosh\b/.test(h.userAgent)) return touch ? "unknown" : "mac";
  if (/\bWindows NT\b/.test(h.userAgent)) return "win";
  return "unknown";
}

/* ---------------- 置き換え ---------------- */

export const UPDATE_FAILED_PREFIX = "置き換えられませんでした。";
export const UPDATE_NO_ENDPOINT = "この PC の Bridge は古いので、画面から置き換えられません。手で入れ直してください";
export const TAKEN_MAC = "受け取りました。ダウンロードの中の Kaname Bridge を開き、アプリケーションに入れてください";
export const TAKEN_WIN = "受け取りました。ダウンロードの中の Kaname-Bridge-Setup を開いてください";
export const PAIRED_TEXT = "アプリがコードを受け取りました";
export const APP_CHECKING = "この PC の Bridge とつなぎました。使えるかを確かめています…";

/** Bridge の進みの段の state を画面の段に（failed は fail・知らない値は todo） */
const stepState = (s: string): StepState =>
  s === "failed" || s === "fail" ? "fail" : s === "done" || s === "now" ? s : "todo";
/** Bridge がまだ進みを返していない間の 2 段 */
const BRIDGE_STEPS = [
  { text: "最新を受け取る", state: "now" },
  { text: "置き換えて開き直す", state: "todo" },
];

/** 置き換えの進み：Bridge の 2 段（受け取る・置き換えて開き直す）に画面の「つなぐ」「1 往復を確かめる」を足した 4 段 */
export function updateStepsOf(u: UpdateView, mine: Device | null): CheckStep[] {
  const bridge = (u.steps.length >= 2 ? u.steps.slice(0, 2) : BRIDGE_STEPS).map((s) => ({
    text: s.text,
    state: stepState(s.state),
  }));
  const bridgeDone = bridge.every((s) => s.state === "done");
  const mu = mine ? usableOf(mine) : null;
  const linked = mu === "checking" || mu === "failed" || mu === "ready";
  const connect: StepState = !bridgeDone ? "todo" : linked ? "done" : "now";
  const verify: StepState = !bridgeDone || !linked ? "todo" : mu === "ready" ? "done" : "now";
  return [...bridge, { text: "つなぐ", state: connect }, { text: "1 往復を確かめる", state: verify }];
}

export interface UpdateResult {
  kind: "updating" | "latest" | "other-account" | "failed";
  message: string | null;
}

/** この PC の口 POST /update の答えを画面の形に */
export function updateResultOf(r: LocalUpdate): UpdateResult {
  if (r.status === 202) return { kind: "updating", message: null };
  if (r.status === 200) return { kind: "latest", message: null };
  if (r.status === 409 && r.reason === "other_account") return { kind: "other-account", message: r.message ?? null };
  if (r.status === 404) return { kind: "failed", message: UPDATE_NO_ENDPOINT };
  return { kind: "failed", message: r.message ?? `うまくいきませんでした（${r.status}）` };
}

/* ---------------- 開発用のカード ---------------- */

/** 開発用の Bridge の口の既定（lib/bridge-presence.ts の DEV_PORT と同じ番号。ここは React を読まないので写す） */
const DEV_PORT_DEFAULT = 38618;
/** 本番の Bridge の口（lib/bridge-presence.ts の PROD_PORT と同じ番号） */
const PROD_PORT_TEXT = 38617;

export interface DevTarget {
  host: string | null;
  port: number;
}

/** 開発用の Bridge のつなぎ先（api_base の host:port）と口（無ければ 38618） */
export function devTargetOf(ping: { api_base?: unknown; port?: unknown } | null): DevTarget {
  let host: string | null = null;
  if (typeof ping?.api_base === "string") {
    try {
      host = new URL(ping.api_base).host || null;
    } catch {
      host = null;
    }
  }
  const port = Number.isInteger(ping?.port) ? (ping?.port as number) : DEV_PORT_DEFAULT;
  return { host, port };
}

export function devMetaText(t: DevTarget): string {
  return `つなぎ先 ${t.host ?? "分かりません"} ・ 口 ${t.port} ・ 本番の Bridge（口 ${PROD_PORT_TEXT}）には触りません`;
}
