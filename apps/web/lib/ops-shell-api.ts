// 運営の外枠の口（getOpsShell・GET /api/v1/ops/shell・形は K-1006）を読む（K-946）。
//   顧客の画面の共通の口（lib/api/client.ts の request・lib/api/call.ts）は通さない：あちらは 401 で顧客のログインへ、
//   403・E-AUTH-010 で顧客の同意し直しの画面へ移す（運営の場所はどちらにも乗らない・D-128.172）。
//   生の fetch は関門 C1 の決まりで apps/web/lib の中だけに置く。印は顧客の画面と同じ Bearer（lib/api/client の getToken）
import { apiBase, getToken } from "@/lib/api/client";
import { clearOpsView, writeOpsView } from "@/lib/shell-view";

export const OPS_SHELL_PATH = "/api/v1/ops/shell";

/** 外枠が使う数だけ（K-1006 の答えの形の一部）。生成した型の版によらず読めるよう、使う欄だけを持つ */
export interface OpsShellCounts {
  /** 問い合わせの未担当の数 */
  support?: number;
  /** 期限を過ぎた請求の数（お金を持たない人は請求の欄が null で、数も無い） */
  billing?: number;
}

/** 外枠の答えのうち、各画面が押せない形を決めるのに使う欄（K-1006 の data.operator.caps・PM の決め 2026-11-27）。
 *  caps が読めなければ operator を持たない（分からない＝各画面は口の 403 で見分ける） */
export interface OpsShellData {
  operator?: { caps: string[]; member_id?: string };
  /** 答えの data のほかの欄（一覧の上の数 workspaces・runs_month・invoices）は頁が答えのまま読む（K-965）。外枠は数だけを読む */
  [key: string]: unknown;
}

/** 外枠の口の結果：読めた／入り直し（401・403 FORBIDDEN）／パスキーを付けるだけのセッション（403 MFA_REQUIRED）／それ以外の失敗 */
export type OpsShellResult =
  | { kind: "ok"; counts: OpsShellCounts; data: OpsShellData }
  | { kind: "login" }
  | { kind: "setup" }
  | { kind: "failed" };

const num = (v: unknown): number | undefined => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : undefined);
const obj = (v: unknown): Record<string, unknown> | null =>
  v !== null && typeof v === "object" ? (v as Record<string, unknown>) : null;

/** 答えの体から数だけを拾う（形が違えば数を出さない） */
export function countsOf(body: unknown): OpsShellCounts {
  const data = obj(obj(body)?.["data"]);
  const support = num(obj(data?.["inbox"])?.["unassigned"]);
  const billing = num(obj(data?.["invoices"])?.["overdue_count"]);
  return { ...(support === undefined ? {} : { support }), ...(billing === undefined ? {} : { billing }) };
}

/** 答えの体から operator.caps（文字の物だけ・配列でなければ operator を持たない）と operator.member_id（文字のときだけ）を拾う。
 *  caps は K-1108・K-971 がお金や問い合わせの権限を見分ける。member_id（members.id）は外枠の運営の丸の人の色を決める（K-1487） */
export function dataOf(body: unknown): OpsShellData {
  const op = obj(obj(obj(body)?.["data"])?.["operator"]);
  const caps = op?.["caps"];
  if (!Array.isArray(caps)) return {};
  const memberId = op?.["member_id"];
  return {
    operator: {
      caps: caps.filter((c): c is string => typeof c === "string"),
      ...(typeof memberId === "string" ? { member_id: memberId } : {}),
    },
  };
}

/** 失敗の答えの code（読めなければ空） */
async function codeOf(res: Response): Promise<string> {
  const b = obj(await res.json().catch(() => null));
  const c = b?.["code"] ?? b?.["error"];
  return typeof c === "string" ? c : "";
}

/** 外枠の口の結果でこの PC の運営の印を書く・消す（K-1409）。同じ鍵を読む useQuery のどれが読み直しても通る 1 か所。
 *  ok は読み始めの印と今の印が同じときだけ書く・入り直し（401・403 FORBIDDEN・MFA_REQUIRED）は消す・failed は触らない */
function keepOpsView(result: OpsShellResult, asked: string | null): OpsShellResult {
  if (result.kind === "ok") writeOpsView(result.data, asked, getToken());
  else if (result.kind === "login" || result.kind === "setup") clearOpsView();
  return result;
}

export async function fetchOpsShell(): Promise<OpsShellResult> {
  const token = getToken();
  return keepOpsView(await askOpsShell(token), token);
}

/** 外枠の口の答えと、顧客の人のセッションか（403 FORBIDDEN＝入れたが運営の人ではない・K-1580）。体を読むのは 1 回だけ */
type Asked = { result: OpsShellResult; customer: boolean };

async function askOpsShellFull(token: string | null): Promise<Asked> {
  let res: Response;
  try {
    res = await fetch(`${apiBase()}${OPS_SHELL_PATH}`, {
      method: "GET",
      headers: { accept: "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
      credentials: "omit",
    });
  } catch {
    return { result: { kind: "failed" }, customer: false }; // 網が切れた
  }
  if (res.ok) {
    const body: unknown = await res.json().catch(() => null);
    // data は頁が使う（一覧の上の数・K-965）。operator.caps は拾い直した物で上書きする（K-1108・K-971）
    // operator は拾い直した caps だけで置き換えず、ほかの欄（member_id＝受信箱の「自分」の見分け・K-976）を残す
    const raw = obj(obj(body)?.["data"]) ?? {};
    const picked = dataOf(body);
    const operator = picked.operator ? { ...obj(raw["operator"]), ...picked.operator } : undefined;
    return {
      result: { kind: "ok", counts: countsOf(body), data: { ...raw, ...(operator ? { operator } : {}) } },
      customer: false,
    };
  }
  if (res.status === 401) return { result: { kind: "login" }, customer: false };
  if (res.status === 403) {
    const code = await codeOf(res);
    if (code === "FORBIDDEN") return { result: { kind: "login" }, customer: true };
    if (code === "MFA_REQUIRED") return { result: { kind: "setup" }, customer: false };
  }
  return { result: { kind: "failed" }, customer: false }; // 503・403 E-AUTH-010 ほか：数だけ出さない
}

async function askOpsShell(token: string | null): Promise<OpsShellResult> {
  return (await askOpsShellFull(token)).result;
}

/** 運営のログインでパスキーで入れた直後に、今の印で外枠の口を 1 回読む（K-1580）。
 *  customer：口が 403 FORBIDDEN（入れたのは顧客の人のセッション）。ログインの画面は中へ進めず、その場で閉じて案内する。
 *  それ以外は result を外枠の入れ物へ渡す（同じ答えを入れ物がもう一度読まない）。この PC の運営の印は外枠の読み直しと同じく書く・消す */
export async function fetchOpsShellAfterSignIn(): Promise<Asked> {
  const token = getToken();
  const a = await askOpsShellFull(token);
  return { result: keepOpsView(a.result, token), customer: a.customer };
}

/** この印が運営のセッションか（K-1575）。顧客のログインの画面が、入れた印を顧客の画面へ送る前に見る。
 *  運営の外枠の口が読めた（ok）・パスキーを付けるだけのセッション（setup）が運営。401・403 FORBIDDEN・網が切れた・ほかの失敗は運営と見ない。
 *  この PC の運営の印（shell-view）は書かない・消さない（外枠の読み直しではないため） */
export async function isOpsSession(token: string): Promise<boolean> {
  const r = await askOpsShell(token);
  return r.kind === "ok" || r.kind === "setup";
}

export const OPS_WORKSPACES_PATH = "/api/v1/ops/workspaces";

/** 一覧の口の結果：読めた（data はそのまま・形は頁が確かめる）／入り直し／それ以外の失敗 */
export type OpsListResult = { kind: "ok"; data: unknown } | { kind: "login" } | { kind: "failed" };

/** 全社の一覧の口（listOpsWorkspaces・K-963／K-965）。search は「?view=…」の形か空（既定の値は書かない） */
export async function fetchOpsWorkspaces(search: string): Promise<OpsListResult> {
  const token = getToken();
  let res: Response;
  try {
    res = await fetch(`${apiBase()}${OPS_WORKSPACES_PATH}${search}`, {
      method: "GET",
      headers: { accept: "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
      credentials: "omit",
    });
  } catch {
    return { kind: "failed" }; // 網が切れた
  }
  if (res.ok) {
    const body: unknown = await res.json().catch(() => null);
    return { kind: "ok", data: obj(body)?.["data"] };
  }
  if (res.status === 401) return { kind: "login" };
  if (res.status === 403 && (await codeOf(res)) === "FORBIDDEN") return { kind: "login" };
  return { kind: "failed" };
}
