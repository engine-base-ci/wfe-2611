// K-1515 Claude を Kaname につなぐ許可の画面（/oauth/consent）の純粋な関数と字（画面の外・口を呼ばない）。
//   12 のまとまりの鍵と名前は K-1517 の packages/billing/src/mcp-plan.ts（MCP_GROUPS・MCP_GROUP_INFO.label）の写し。
//   web は @kaname/billing に依存しない（依存を足すと pnpm-lock が変わる）ので写しを持ち、同じことを K1515-UN-001 が照らす。
//   説明（detail）は下絵 f1/data-v105.ts の画面の短い字（運営のトグルの説明とは別）
import { isUuid } from "@kaname/contracts";
import { ROLE_KEY } from "@/features/F10/members/members-shape";

export const CAP_KEYS = [
  "view",
  "create",
  "update",
  "talk",
  "record",
  "handover",
  "run",
  "knowledge",
  "conversation",
  "self",
  "settings_read",
  "settings_write",
] as const;
export type CapKey = (typeof CAP_KEYS)[number];

export interface Cap {
  key: CapKey;
  label: string;
  detail: string;
}
export const CAPS: readonly Cap[] = [
  { key: "view", label: "見る", detail: "チケットの一覧・1 本・探す・つながり・決定・依頼・人の一覧" },
  { key: "create", label: "作る", detail: "チケット・下書き・決定・確認項目を作る" },
  { key: "update", label: "更新", detail: "チケットの項目・本文・完了・つながり・成果物を直す" },
  { key: "talk", label: "話す", detail: "スレッドに書く・直す・依頼に返事をする" },
  { key: "record", label: "記録", detail: "操作の記録・本文の版・実行の記録を読む" },
  { key: "handover", label: "渡す", detail: "渡す・受ける・断る・引き取る・ゲストに見せる" },
  { key: "run", label: "実行", detail: "Claude がチケットの仕事をして、結果と記録を書く" },
  { key: "knowledge", label: "知識", detail: "ナレッジを読む・書く・共有する" },
  { key: "conversation", label: "会話", detail: "自分の AI との会話を読む・整理する" },
  { key: "self", label: "自分", detail: "知らせ・お知らせ・保存した見方・自分の設定" },
  { key: "settings_read", label: "設定の読み", detail: "グループ・種別・段・追加項目・会社の設定を読む" },
  { key: "settings_write", label: "設定の変更", detail: "設定を作る・直す・人を招く（役割が許すときだけ）" },
];

/** 先に見せる 3 行のまとめ（中身の 12 は「全部見る」で開く） */
export interface CapGroup {
  label: string;
  detail: string;
  keys: readonly CapKey[];
}
export const CAP_GROUPS: readonly CapGroup[] = [
  {
    label: "見る",
    detail: "チケット・ナレッジ・記録・設定を読む",
    keys: ["view", "record", "settings_read", "conversation", "self"],
  },
  {
    label: "作る・直す・話す・渡す",
    detail: "あなたの役割でできる範囲で、チケット・ナレッジ・設定を変える",
    keys: ["create", "update", "talk", "handover", "knowledge", "settings_write"],
  },
  { label: "仕事をする", detail: "Claude がチケットの仕事をして、結果と記録を書く", keys: ["run"] },
];

/** 押せない訳（役割・プラン）。無い鍵はできる */
export type CapOff = Partial<Record<CapKey, string>>;

export const ROLE_OFF_TEXT = "閲覧のみの役割ではできません";
export const PLAN_OFF_TEXT = "今のプランでは使えません。ワークスペースの管理者に聞いてください";
/** 前にもつないでいる（P21・D-191.21：2 回つないでも 2 つ並ぶ） */
export const AGAIN_TEXT =
  "Claude は前にもこのワークスペースにつないでいます。許すと、つなぎがもう 1 つ増えます。前のつなぎは 自分の設定 › つないだ AI で取り消せます";
/** 名乗りの AI（DCR）の知らせ（answer=6f60569499fe） */
export const DCR_TEXT = "この AI の名前は AI が名乗った物で、Kaname は確かめていません";
export const FAILED_TEXT = "つなげませんでした。少し待って、もう一度「許す」を押してください";
export const DENY_FAILED_TEXT = "断れませんでした。少し待って、もう一度「断る」を押してください";
export const NO_WS_TITLE = "このアカウントには、AI をつなげるワークスペースがありません";
export const NO_WS_BODY = "取引先として入っているワークスペースと、止められたワークスペースにはつなげません";
export const READ_FAILED_TITLE = "つなぐ頼みを読めませんでした";
export const BAD_TITLE = "このつなぐ頼みは使えません";
export const BAD_BODY =
  "頼みの中身が Kaname に登録された AI と合いません。Claude の画面から、もう一度つなぎ直してください";
export const EXPIRED_TITLE = "つなぐ頼みの時間が過ぎました";
export const EXPIRED_BODY = "Claude の画面に戻って、もう一度 Kaname をつないでください";
/** 頁の見出し（見えない h1 にも使う）。AI の名前が分かる時は「〈名前〉 を Kaname につなぐ」 */
export const connectHeading = (clientName: string): string => `${clientName} を Kaname につなぐ`;
/** 使えない頼み・時間が過ぎた の見えない h1（AI の名前を信じない・K-1515） */
export const BAD_HEADING = "AI を Kaname につなぐ";
export const STEP_UP_REASON = "Claude をつなぐ前に、本人か確かめます";

// K-1601 つなぐ時の確かめのしかた（つなぎごと・既定は毎回確かめる）。値は口の体 confirm_mode と同じ 2 つ
export type ConfirmMode = "ask" | "all";
export const DEFAULT_MODE: ConfirmMode = "ask";
export const MODE_LEGEND = "Claude が変える前に";
export const MODE_CHOICES: readonly { value: ConfirmMode; label: string; detail: string }[] = [
  {
    value: "ask",
    label: "毎回確かめる（今まで）",
    detail: "作る・直す・消す・人を招くは、確かめのカードであなたが押してから進みます",
  },
  { value: "all", label: "全部許可", detail: "確かめのカードを出さずに、そのまま進めます" },
];
/** 全部許可を選んだ時だけ出す知らせ（切り替えは無いので「取り消せます」と書く） */
export const MODE_ALL_WARN =
  "消すことと人を招くこと（相手にメールが届く）も、あなたに確かめずに進めます。このつなぎだけに効き、自分の設定 › つないだ AI で取り消せます";
export const isConfirmMode = (v: string): v is ConfirmMode => v === "ask" || v === "all";

export type Role = "admin" | "manager" | "member" | "viewer";
const ROLES: readonly string[] = ["admin", "manager", "member", "viewer"];
/** 閲覧のみの役割で押せない 7 つ（下絵の OFF_VIEWER・道具ごとの本当の断りは口の op.ts・K-1516） */
const VIEWER_CLOSED: readonly CapKey[] = ["create", "update", "talk", "handover", "run", "knowledge", "settings_write"];

const isCapKey = (v: unknown): v is CapKey => typeof v === "string" && (CAP_KEYS as readonly string[]).includes(v);

/** 押せない訳：役割の訳が先、まだ訳の無い鍵にプランの訳。知らない鍵（大文字・数を含む）は落とす */
export function offOf(role: string, closedGroups: readonly unknown[]): CapOff {
  const off: CapOff = {};
  if (role === "viewer") for (const k of VIEWER_CLOSED) off[k] = ROLE_OFF_TEXT;
  for (const k of closedGroups) if (isCapKey(k) && off[k] === undefined) off[k] = PLAN_OFF_TEXT;
  return off;
}

export interface GroupRow {
  label: string;
  detail: string;
  state: "on" | "part" | "off";
}
/** 3 行：全部閉じた＝off（最初の閉じた鍵の訳）／一部＝part（「説明（一部は 訳）」）／無し＝on */
export function groupRows(off: CapOff): GroupRow[] {
  return CAP_GROUPS.map((g) => {
    const closed = g.keys.filter((k) => off[k] !== undefined);
    const why = closed.length > 0 ? off[closed[0]!]! : "";
    if (closed.length === 0) return { label: g.label, detail: g.detail, state: "on" };
    if (closed.length === g.keys.length) return { label: g.label, detail: why, state: "off" };
    return { label: g.label, detail: `${g.detail}（一部は ${why}）`, state: "part" };
  });
}

const ROLE_LABEL: Record<Role, string> = Object.fromEntries(
  Object.entries(ROLE_KEY).map(([label, key]) => [key, label]),
) as Record<Role, string>;

/** 「管理者 ・ チームプラン」（プランが null なら役割だけ） */
export function wsText(role: Role, planName: string | null): string {
  const r = ROLE_LABEL[role];
  return planName ? `${r} ・ ${planName}` : r;
}

/** 既定の選び：current の id・無ければ先頭の id・空なら null */
export function pickDefault(workspaces: readonly { id: string; current: boolean }[]): string | null {
  return (workspaces.find((w) => w.current) ?? workspaces[0])?.id ?? null;
}

const LOCAL_HOSTS = ["localhost", "127.0.0.1"];
/** 戻り先の確かめ：https:、または http: で名前が localhost・127.0.0.1 のときだけその字。ほかは null */
export function safeRedirect(v: unknown): string | null {
  if (typeof v !== "string" || v === "") return null;
  let u: URL;
  try {
    u = new URL(v);
  } catch {
    return null;
  }
  if (u.protocol === "https:") return v;
  if (u.protocol === "http:" && LOCAL_HOSTS.includes(u.hostname)) return v;
  return null;
}

export interface ConsentWorkspace {
  id: string;
  name: string;
  current: boolean;
  role: Role;
  planName: string | null;
  closedGroups: CapKey[];
  connected: boolean;
}
export interface ConsentData {
  requestId: string;
  client: { name: string; kind: "cimd" | "dcr"; redirectHost: string };
  workspaces: ConsentWorkspace[];
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** 1 つのワークスペース：形の外は undefined（全体を null に）・役割が 4 つの外は null（そのワークスペースだけ外す） */
function readWorkspace(v: unknown): ConsentWorkspace | null | undefined {
  if (!isObj(v)) return undefined;
  const { id, name, current, role, plan_name, closed_groups, connected } = v;
  if (typeof id !== "string" || typeof name !== "string" || typeof current !== "boolean") return undefined;
  if (typeof connected !== "boolean" || !Array.isArray(closed_groups)) return undefined;
  if (plan_name !== null && typeof plan_name !== "string") return undefined;
  if (typeof role !== "string" || !ROLES.includes(role)) return null;
  return {
    id,
    name,
    current,
    role: role as Role,
    planName: plan_name,
    closedGroups: closed_groups.filter(isCapKey),
    connected,
  };
}

/** 口 getOAuthConsent の答えを入口で確かめる。形に合わなければ null（使えない頼みの形） */
export function readConsent(data: unknown): ConsentData | null {
  if (!isObj(data) || typeof data["request_id"] !== "string") return null;
  const client = data["client"];
  if (!isObj(client)) return null;
  const { name, kind, redirect_host } = client;
  if (typeof name !== "string" || name.length < 1 || name.length > 100) return null;
  if (kind !== "cimd" && kind !== "dcr") return null;
  if (typeof redirect_host !== "string") return null;
  const list = data["workspaces"];
  if (!Array.isArray(list)) return null;
  const workspaces: ConsentWorkspace[] = [];
  for (const item of list) {
    const w = readWorkspace(item);
    if (w === undefined) return null;
    if (w) workspaces.push(w);
  }
  return { requestId: data["request_id"], client: { name, kind, redirectHost: redirect_host }, workspaces };
}

/** 頼みの印が uuid の形か（入口と同じ isUuid・形の外なら口を呼ばない） */
export const isRequestId = (v: string | null): v is string => v !== null && isUuid(v);
