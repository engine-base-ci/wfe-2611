// 口の答え（やり取りの 1 行）を、部品 views.tsx が描く値に直す（K-392）。純粋な関数。時刻は日本時間に直す（ブラウザの時間帯に依らない）。
//   答えの形の正は口の葉 K-383（listTicketTimeline）。名前は、書き込みの頭だけ正式な名前、ほかは呼ばれ方（無ければ正式な名前）。
import { createElement as h, Fragment, type ReactNode } from "react";
import { stage5ChangeText, type ChangeCtx } from "@/features/F4/thread-lines/change-text";
import { knowledgeRowOf } from "@/features/F9/knowledge/ticket-rows";
import { isExpanded } from "@/features/F9/knowledge/ticket-rows-shape";
import { actorKind, actorView, whoOf, type Actor } from "./actor";
import { Mention, type PostView, type ThreadItem } from "./views";

export interface Who {
  member_id: string;
  display_name: string;
  call_name: string | null;
}
export interface PersonRow extends Who {
  /** 候補の右の小さな字（担当者・承認する人・グループの名前） */
  label: string;
  is_assignee: boolean;
  is_approver: boolean;
}
export interface MessageView {
  body: string;
  mentions: Who[];
  notified: Who[];
  quote: { id: string; excerpt: string } | null;
  edited_at: string | null;
  stars: number;
  starred: boolean;
  is_new: boolean;
  decided: boolean;
  can_edit: boolean;
  can_delete: boolean;
  /** 依頼から作ったチケットの、依頼のやり取りの書き込み（K-882 の鍵・true の行にだけ付く。K-905 の頭の札と区切り） */
  from_request?: true;
}
export interface ChangeView {
  field: string;
  from: string | null;
  to: string | null;
  note?: string | null;
}
export interface RunView {
  id: string;
  summary: string;
  started_at: string;
  finished_at: string | null;
  minutes: number | null;
  result: string;
}
export type TimelineKind = "post" | "change" | "system" | "run" | "deleted";
export interface TimelineItem {
  id: string;
  kind: TimelineKind;
  at: string;
  /** 誰が（K-1462：人・持ち主つきの AI・自動の処理・持ち主の無い AI は null） */
  actor: Actor;
  message: MessageView | null;
  changes: ChangeView[] | null;
  run: RunView | null;
  deleted: { by: Who; author: Who; by_manager: boolean } | null;
}
/** 引用する書き込み（書く欄の上に出す） */
export interface QuoteRef {
  id: string;
  excerpt: string;
}

// ---------------------------------------------------------------- 日本時間
const PARTS = new Intl.DateTimeFormat("ja-JP", {
  timeZone: "Asia/Tokyo",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  weekday: "short",
  hourCycle: "h23",
});
function partsOf(at: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const p of PARTS.formatToParts(new Date(at))) out[p.type] = p.value;
  return out;
}
/** 日付が替わる所を見分ける鍵（日本時間の年月日） */
const dayKey = (at: string): string => {
  const p = partsOf(at);
  return `${p["year"]}-${p["month"]}-${p["day"]}`;
};
/** 「HH:MM」 */
export const hhmm = (at: string): string => {
  const p = partsOf(at);
  return `${p["hour"]}:${p["minute"]}`;
};
/** 「MM/DD」 */
const mmdd = (at: string): string => {
  const p = partsOf(at);
  return `${p["month"]}/${p["day"]}`;
};
/** 日付の区切り「MM/DD（曜）」（年は出さない） */
export const dayLabel = (at: string): string => `${mmdd(at)}（${partsOf(at)["weekday"]}）`;

// ---------------------------------------------------------------- 人
const callOf = (w: Who): string => w.call_name ?? w.display_name;
/** 名前と顔は actor.ts の 1 つ（人・〈名前〉のAI・自動の処理・知らない形は AI・K-1468） */
const personOf = actorView;
const joinNames = (ws: readonly Who[]): string => ws.map(callOf).join("・");

// ---------------------------------------------------------------- 本文
const escapeRe = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** 本文を字のまま出し、@ の札は答えの mentions に在る人の呼ばれ方だけにする（字の「@」を全部札にしない） */
function bodyOf(m: MessageView): ReactNode {
  const names = [...new Set(m.mentions.map(callOf))].sort((a, b) => b.length - a.length);
  if (!names.length) return m.body;
  const re = new RegExp(`(${names.map((n) => escapeRe(`@${n}`)).join("|")})`);
  return m.body
    .split(re)
    .map((seg, i) => (i % 2 === 1 ? h(Mention, { key: i, children: seg }) : h(Fragment, { key: i }, seg)));
}

// ---------------------------------------------------------------- 変更
const STAGE_FIELD = "stage";
/** 書き込みと一緒に残った変更の小さな 1 行（「状態：作業中 → 保留」） */
function changeNote(c: ChangeView): string {
  switch (c.field) {
    case STAGE_FIELD:
      return `状態：${c.from ?? ""} → ${c.to ?? ""}`;
    case "hold_reason":
      return `保留の理由：${c.to ?? ""}`;
    case "resume_condition":
      return `再開の条件：${c.to ?? ""}`;
    case "actual_minutes":
      return c.to === null ? "実績：空" : `実績：${c.to}`;
    default:
      return `${c.field}：${c.from ?? ""} → ${c.to ?? ""}`;
  }
}
const DECISION_NOTE: Record<string, string> = {
  add: "決定を足した",
  revise: "決定を改めた",
  cancel: "決定を取り消した",
};

/** どの規則にも当たらない欄の見せる名前が無いときの字（欄の鍵は出さない・K-574） */
const UNKNOWN_FIELD = "項目";

/** 段 5 の欄の名前の引き先が無いとき（追加項目は「追加項目」の字になる） */
const NO_CTX: ChangeCtx = { fieldName: () => null };

/** 変更だけの行の文（名前は頭に 1 回・欄ごとの字を「・」でつなぐ。口の葉 K-387・K-388・K-390・K-391 が書く changes の形）。
 *  段 5 の欄（確認項目・本文・追加項目・固定の欄・項目を戻した）は K-574 の表が先に字を作り、当たらない欄だけ段 7 の字にする */
function changeParts(changes: readonly ChangeView[], ctx: ChangeCtx): ReactNode[] {
  const by = new Map(changes.map((c) => [c.field, c]));
  const reason = by.get("hold_reason");
  const resume = by.get("resume_condition");
  const detail = [reason ? `理由：${reason.to ?? ""}` : null, resume ? `再開の条件：${resume.to ?? ""}` : null]
    .filter((s): s is string => s !== null)
    .join("・");
  // 保留への段の変更と一緒なら、理由と再開の条件は「保留にした（…）」に入れる
  const holdAbsorbed = by.get(STAGE_FIELD)?.to === "保留" && detail !== "";
  const parts: ReactNode[] = [];
  let holdDone = false;
  for (const c of changes) {
    const stage5 = stage5ChangeText(c, ctx);
    if (stage5 !== null) {
      parts.push(stage5);
      continue;
    }
    if (c.field === STAGE_FIELD) {
      if (c.note === "開き直した") parts.push("開き直した");
      else if (holdAbsorbed) parts.push(`保留にした（${detail}）`);
      else parts.push(h(Fragment, null, "状態を ", h("b", null, `${c.from ?? ""} → ${c.to ?? ""}`), " に変えた"));
    } else if (c.field === "hold_reason" || c.field === "resume_condition") {
      if (holdAbsorbed || holdDone) continue;
      parts.push(`保留の理由を直した（${detail}）`);
      holdDone = true;
    } else if (c.field === "actual_minutes") {
      parts.push(c.to === null ? "実績を空にした" : `実績を ${c.to} に変えた`);
    } else if (c.field === "decision") {
      parts.push(DECISION_NOTE[c.note ?? ""] ?? "決定を変えた");
    } else parts.push(`${ctx.fieldName(c.field) ?? UNKNOWN_FIELD}を変更しました`); // 欄の鍵は画面に出さない（answer=b810843ec17b・K-574）
  }
  return parts;
}
function joinParts(parts: readonly ReactNode[]): ReactNode {
  return parts.map((p, i) => h(Fragment, { key: i }, i ? "・" : null, p));
}

// ---------------------------------------------------------------- 実行の 1 枚
const RUN_RESULT: Record<string, string> = {
  done: "通った",
  running: "動いている",
  asking: "動いている",
  stopped: "止まった",
  failed: "止まった",
  cancelled: "取り消した",
};
function runMeta(r: RunView): string {
  const span = r.finished_at ? `${hhmm(r.started_at)} → ${hhmm(r.finished_at)}` : `${hhmm(r.started_at)} →`;
  return r.minutes === null ? span : `${span} ・ ${r.minutes} 分`;
}

// ---------------------------------------------------------------- 1 行
function postOf(it: TimelineItem, m: MessageView): PostView {
  const who = it.actor;
  return {
    id: it.id,
    who: personOf(who, (w) => w.display_name),
    time: hhmm(it.at),
    body: bodyOf(m),
    ...(m.quote ? { quote: m.quote.excerpt } : {}),
    ...(it.changes?.length ? { changes: it.changes.map(changeNote) } : {}),
    ...(m.notified.length ? { notified: joinNames(m.notified) } : {}),
    ...(m.edited_at ? { edited: `${mmdd(m.edited_at)} ${hhmm(m.edited_at)}` } : {}),
    ...(m.is_new ? { isNew: true } : {}),
    stars: m.stars,
    starred: m.starred,
    decided: m.decided,
    menu: m.can_edit && m.can_delete ? "own" : m.can_delete ? "manager" : "none",
  };
}

/** 答えの並びの中の位置（ナレッジの守る物の行を広げるか畳むかを決める・K-702） */
interface At {
  index: number;
  length: number;
}

/** 実行の 1 枚の持ち主の呼ばれ方（人の行の形のときだけ・ほかは空。出し方は K-392 のまま） */
const runOwner = (a: Actor): string => {
  const w = whoOf(a);
  return w ? callOf(w) : "";
};

/** 見ている人がした更新か（自分の AI がした更新は、自分の分に数えない・K-1690） */
const isMine = (a: Actor, me: string | null): boolean =>
  me !== null && actorKind(a) === "member" && whoOf(a)?.member_id === me;

function itemOf(
  it: TimelineItem,
  ctx: ChangeCtx,
  at: At,
  me: string | null,
  openRun?: (runId: string) => void,
): ThreadItem | null {
  const time = hhmm(it.at);
  const own = isMine(it.actor, me) ? { own: true } : {};
  switch (it.kind) {
    case "post":
      return it.message ? { kind: "post", post: postOf(it, it.message) } : null;
    case "change": {
      // ナレッジの 3 つの行（守る物・開いたページ・守れていなかった決まり）は段 10 の部品が作る（K-702）
      const knowledge = knowledgeRowOf(it.changes, { time, expanded: isExpanded(at.index, at.length) });
      if (knowledge) return knowledge;
      const who = personOf(it.actor, callOf);
      return {
        kind: "line",
        who,
        text: h(Fragment, null, h("b", null, who.name), " が", joinParts(changeParts(it.changes ?? [], ctx))),
        time,
        ...own,
      };
    }
    case "system":
      return { kind: "line", who: personOf(it.actor, callOf), text: it.message?.body ?? "", time, ...own };
    case "run": {
      const r = it.run;
      if (!r) return null;
      return {
        kind: "run",
        title: h(Fragment, null, h("b", null, `${runOwner(it.actor)}のAI`), ` が${r.summary}`),
        meta: runMeta(r),
        result: RUN_RESULT[r.result] ?? r.result,
        ...(openRun ? { onOpen: () => openRun(r.id) } : {}),
      };
    }
    case "deleted": {
      const d = it.deleted;
      if (!d) return null;
      return {
        kind: "line",
        who: personOf(d.by, callOf),
        text: d.by_manager
          ? h(
              Fragment,
              null,
              "マネージャーの ",
              h("b", null, callOf(d.by)),
              " が ",
              h("b", null, callOf(d.author)),
              " の書き込みを消しました",
            )
          : h(Fragment, null, h("b", null, callOf(d.by)), " が書き込みを消しました"),
        time,
        ...(me !== null && d.by.member_id === me ? { own: true } : {}),
      };
    }
  }
}

/** 答え（古い順）を、日付の区切りを入れた並びに直す（古い順のまま。並びの逆は部品が持つ）。
 *  ctx は追加項目の名前の引き先（詳細の答えの fields から makeChangeCtx で作る・K-574）。me は見ている人の id（自分がした更新を右に寄せる） */
export function toItems(
  items: readonly TimelineItem[],
  openRun?: (runId: string) => void,
  ctx: ChangeCtx = NO_CTX,
  me: string | null = null,
): ThreadItem[] {
  const out: ThreadItem[] = [];
  let lastDay = "";
  for (const [index, it] of items.entries()) {
    const row = itemOf(it, ctx, { index, length: items.length }, me, openRun);
    if (!row) continue;
    const day = dayKey(it.at);
    if (day !== lastDay) {
      out.push({ kind: "day", label: dayLabel(it.at) });
      lastDay = day;
    }
    out.push(row);
  }
  return out;
}

/** 引用する書き込みの頭の 1〜2 行 */
export function quoteOf(it: TimelineItem): QuoteRef | null {
  if (!it.message) return null;
  const excerpt = it.message.body.split("\n").slice(0, 2).join("\n").slice(0, 80);
  return { id: it.id, excerpt };
}
