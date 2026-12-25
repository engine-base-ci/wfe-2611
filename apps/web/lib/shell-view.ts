// 外枠の表示の値をこの PC に残す（K-1402・R13）。開き直し・再読み込み・別のタブから来ても、外枠の口 getShell の答えを待たずに外枠を描く。
//   置くのは表示の値だけ（会社名・自分の名前・役・グループの名前と頭と色の鍵）。印（トークン）・メール・数・PC・帯・書けるかは置かない（答えを待つ）
//   鍵：kaname.shell-view に今のワークスペースの id、kaname.shell-view.<id> に値（答えの前は id が分からないので、指す鍵を 1 つ持つ）。2 社分は残さない
//   消す：ログアウト・ログイン切れ・別の人のログイン（setToken が印を替えるとき）とワークスペースの切り替え（成功の道）
//   読み込みの輪を作らないため、ここは lib/api/client を読まない（印は呼び手が渡す）
//   どれも呼ぶたびに window.localStorage を読み、使えない置き場（非公開の窓など）では投げずに何もしない

export const SHELL_VIEW_KEY = "kaname.shell-view";
const VERSION = 1;

export interface ShellViewGroup {
  id: string;
  name: string;
  ticket_prefix: string | null;
  /** 色の鍵（K-1626）。前に残した値には無い（答えが来るまで灰で描く） */
  color_key?: string | null;
}
export interface ShellView {
  v: 1;
  /** logo＝ロゴの画像がある会社（url は期限つきなので置かない）。答えを待つ間、印に字を出して画像に替わるちらつきを防ぐ（K-1690） */
  workspace: { id: string; name: string | null; logo?: true };
  member: { id: string | null; name: string | null; role_id: string | null };
  groups: ShellViewGroup[];
}

/** 書く元（getShell の答えのうち、ここが読む所だけ） */
export interface ShellViewSource {
  workspace: { id?: string; name: string | null; logo_url?: string };
  member: { id?: string; name: string | null; role_id: string | null };
  groups: { id: string; name: string; ticket_prefix: string | null; color_key?: string | null }[];
}

const valueKey = (id: string): string => `${SHELL_VIEW_KEY}.${id}`;

function store(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const isStrOrNull = (v: unknown): v is string | null => v === null || typeof v === "string";
const isViewGroup = (g: unknown): g is ShellViewGroup =>
  isObj(g) &&
  typeof g["id"] === "string" &&
  typeof g["name"] === "string" &&
  isStrOrNull(g["ticket_prefix"]) &&
  (g["color_key"] === undefined || isStrOrNull(g["color_key"]));

function isView(v: unknown, id: string): v is ShellView {
  if (!isObj(v) || v["v"] !== VERSION) return false;
  const ws = v["workspace"];
  const m = v["member"];
  const groups = v["groups"];
  return (
    isObj(ws) &&
    ws["id"] === id &&
    isStrOrNull(ws["name"]) &&
    isObj(m) &&
    isStrOrNull(m["id"]) &&
    isStrOrNull(m["name"]) &&
    isStrOrNull(m["role_id"]) &&
    Array.isArray(groups) &&
    groups.every(isViewGroup)
  );
}

/** 前に読んだ字と物を鍵ごとに持つ（置き場の字が替わらない間は同じ物を返す：useSyncExternalStore の getSnapshot にそのまま渡すため）。
 *  利用者の外枠（kaname.shell-view）と運営の外枠（kaname.shell-view-ops・K-1409）が同じ仕組みを使う */
const lastByKey = new Map<string, { raw: string; view: unknown }>();
function remembered<T>(key: string, raw: string): T | undefined {
  const hit = lastByKey.get(key);
  return hit?.raw === raw ? (hit.view as T) : undefined;
}
function remember<T>(key: string, raw: string, view: T): T {
  lastByKey.set(key, { raw, view });
  return view;
}

/** この PC に残した表示の値を読む。無い・壊れた（消す）・形が違う・指す id と値の id が違う → null */
export function readShellView(): ShellView | null {
  const s = store();
  if (!s) return null;
  try {
    const id = s.getItem(SHELL_VIEW_KEY);
    if (!id) return null;
    const raw = s.getItem(valueKey(id));
    if (raw === null) return null;
    const both = `${id}\n${raw}`;
    const hit = remembered<ShellView>(SHELL_VIEW_KEY, both);
    if (hit) return hit;
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      s.removeItem(valueKey(id));
      return null;
    }
    if (!isView(parsed, id)) return null;
    return remember(SHELL_VIEW_KEY, both, parsed);
  } catch {
    return null;
  }
}

/** 外枠の答えから表示の値だけを置く。読み始めの印（asked）と書く時の印（now）が同じで null でないときだけ（遅れて届いた答えで書き戻さない） */
export function writeShellView(answer: ShellViewSource, asked: string | null, now: string | null): void {
  if (!asked || asked !== now) return;
  const id = answer.workspace.id;
  if (typeof id !== "string" || id === "") return;
  const s = store();
  if (!s) return;
  const view: ShellView = {
    v: VERSION,
    workspace: { id, name: answer.workspace.name, ...(answer.workspace.logo_url ? { logo: true as const } : {}) },
    member: { id: answer.member.id ?? null, name: answer.member.name, role_id: answer.member.role_id },
    groups: answer.groups.map((g) => ({
      id: g.id,
      name: g.name,
      ticket_prefix: g.ticket_prefix,
      ...(g.color_key ? { color_key: g.color_key } : {}),
    })),
  };
  try {
    const prev = s.getItem(SHELL_VIEW_KEY);
    if (prev && prev !== id) s.removeItem(valueKey(prev));
    s.setItem(valueKey(id), JSON.stringify(view));
    s.setItem(SHELL_VIEW_KEY, id);
  } catch {
    /* 置けない置き場：次の開き方は答えを待つ（棒） */
  }
}

/** kaname.shell-view で始まる鍵を全部消す（運営の鍵 kaname.shell-view-ops も入る） */
export function clearShellView(): void {
  lastByKey.clear();
  const s = store();
  if (!s) return;
  try {
    const keys: string[] = [];
    for (let i = 0; i < s.length; i++) {
      const k = s.key(i);
      if (k?.startsWith(SHELL_VIEW_KEY)) keys.push(k);
    }
    for (const k of keys) s.removeItem(k);
  } catch {
    /* 読めない置き場には値も無い */
  }
}

// ── 運営の外枠（K-1409・D-144.9）。運営のメニューの項目はできることで替わる（D-192.1）ので、
//   「この PC のこの印で運営の外枠の口が通った」こと（member_id）と前回のできること caps を置く（D-192.3・K-1563）。数・ほかの欄は置かない（答えを待つ）。
//   caps を持たない古い値（v1.0.6.1 より前）は捨てずに caps なしで読む（入り直しを求めない・v は 1 のまま・鍵も同じ）。
//   鍵は kaname.shell-view で始まる名前にして、clearShellView（setToken が印を替えるとき）で一緒に消える

export const OPS_VIEW_KEY = "kaname.shell-view-ops";

export interface OpsView {
  v: 1;
  member_id: string;
  /** 前回の外枠の答えの operator.caps（並びのまま・D-192.3）。古い値・形が違う値では無い */
  caps?: string[];
}

/** 並びで、全部が字のとき */
const isStrList = (v: unknown): v is string[] => Array.isArray(v) && v.every((c) => typeof c === "string");

const isOpsView = (v: unknown): v is OpsView =>
  isObj(v) && v["v"] === VERSION && typeof v["member_id"] === "string" && v["member_id"] !== "";

/** この PC に残した運営の印を読む。無い・壊れた（消す）・v が 1 でない・member_id が字でない → null。
 *  caps は字の並びのときだけ写して返す（無い・形が違う caps は捨てずに caps なしで返す） */
export function readOpsView(): OpsView | null {
  const s = store();
  if (!s) return null;
  try {
    const raw = s.getItem(OPS_VIEW_KEY);
    if (raw === null) return null;
    const hit = remembered<OpsView>(OPS_VIEW_KEY, raw);
    if (hit) return hit;
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      s.removeItem(OPS_VIEW_KEY);
      return null;
    }
    if (!isOpsView(parsed)) return null;
    const caps: unknown = (parsed as unknown as Record<string, unknown>)["caps"];
    const view: OpsView = isStrList(caps)
      ? { v: VERSION, member_id: parsed.member_id, caps: [...caps] }
      : { v: VERSION, member_id: parsed.member_id };
    return remember(OPS_VIEW_KEY, raw, view);
  } catch {
    return null;
  }
}

/** 運営の外枠の答えの data から member_id と caps（D-192.3）だけを置く。読み始めの印（asked）と書く時の印（now）が同じで null でないときだけ。
 *  caps が字の並びでなければ何も書かない（前の印を残す） */
export function writeOpsView(data: unknown, asked: string | null, now: string | null): void {
  if (!asked || asked !== now) return;
  const operator = isObj(data) ? data["operator"] : undefined;
  const memberId = isObj(operator) ? operator["member_id"] : undefined;
  if (typeof memberId !== "string" || memberId === "") return;
  const caps = isObj(operator) ? operator["caps"] : undefined;
  if (!isStrList(caps)) return;
  const s = store();
  if (!s) return;
  const view: OpsView = { v: VERSION, member_id: memberId, caps: [...caps] };
  try {
    s.setItem(OPS_VIEW_KEY, JSON.stringify(view));
  } catch {
    /* 置けない置き場：次の開き方は答えを待つ（棒） */
  }
}

/** 運営の鍵だけを消す（利用者の鍵 kaname.shell-view は残す） */
export function clearOpsView(): void {
  lastByKey.delete(OPS_VIEW_KEY);
  const s = store();
  if (!s) return;
  try {
    s.removeItem(OPS_VIEW_KEY);
  } catch {
    /* 読めない置き場には値も無い */
  }
}
