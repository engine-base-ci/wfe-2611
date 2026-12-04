// 外枠の表示の値をこの PC に残す（K-1402・R13）。開き直し・再読み込み・別のタブから来ても、外枠の口 getShell の答えを待たずに外枠を描く。
//   置くのは表示の値だけ（会社名・自分の名前・役・グループの名前と頭）。印（トークン）・メール・数・PC・帯・書けるかは置かない（答えを待つ）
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
}
export interface ShellView {
  v: 1;
  workspace: { id: string; name: string | null };
  member: { id: string | null; name: string | null; role_id: string | null };
  groups: ShellViewGroup[];
}

/** 書く元（getShell の答えのうち、ここが読む所だけ） */
export interface ShellViewSource {
  workspace: { id?: string; name: string | null };
  member: { id?: string; name: string | null; role_id: string | null };
  groups: { id: string; name: string; ticket_prefix: string | null }[];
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
  isObj(g) && typeof g["id"] === "string" && typeof g["name"] === "string" && isStrOrNull(g["ticket_prefix"]);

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

/** 前に読んだ字と物（置き場の字が替わらない間は同じ物を返す：useSyncExternalStore の getSnapshot にそのまま渡すため） */
let last: { raw: string; view: ShellView } | null = null;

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
    if (last?.raw === both) return last.view;
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      s.removeItem(valueKey(id));
      return null;
    }
    if (!isView(parsed, id)) return null;
    last = { raw: both, view: parsed };
    return parsed;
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
    workspace: { id, name: answer.workspace.name },
    member: { id: answer.member.id ?? null, name: answer.member.name, role_id: answer.member.role_id },
    groups: answer.groups.map((g) => ({ id: g.id, name: g.name, ticket_prefix: g.ticket_prefix })),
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

/** kaname.shell-view で始まる鍵を全部消す */
export function clearShellView(): void {
  last = null;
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
