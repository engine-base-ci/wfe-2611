"use client";
// 検索条件の帯の容れ物（K-1446・D-128.195）。URL の絞りの組（extra）と帯の部品（filter-bar.tsx）をつなぐ。一覧・カレンダー（K-1447）・ガント（K-1448）が置く。
//   読む口：人・種別（useListNames・外枠と同じ鍵）・状態のマスタ（札の並びと色・1 回だけ・K-1623）・/me（外枠と同じ鍵）・優先度のマスタ（useTicketPriorities・作る面と同じ鍵）・マイルストーンのマスタ（useTicketMilestones・K-1495）。どちらも本番の帯だけ。下絵〈onExtra 無し〉は呼ばない＝口 0 回。
//   状態＝すべて→stage_id と done を外す／完了以外→done=false／ほか→段の名前から stage_id。種別・担当者→並びの欄（kind_ids・assignee_ids）。優先度→priority（コンマ）。
//   マスタに無くなった優先度の key は、マスタを読み終えたとき URL から外す（読めなかったときは外さない）。
//   選ぶ物に無い種別・人の id は外さない（口は 0 件で返す・帯は「見つからない」の顔）。名前を読めないときは押せない形と「指定あり」（URL の id は口へ送る）。状態のマスタを読めないときは、その訳と「もう一度読む」も札の並びに出す（K-1623）
//   開け閉め（K-1880）：useBandFold が覚え、閉じている間は効いている条件を conditionsOf（保存の小窓と同じ字）で札に出す
//   useUrlExtra：URL の問い合わせから組を読み（形の外は cleanBand で落とす・落としたら URL も置き換える）、替えるときは history.replaceState
//   マイルストーン（K-1495・D-128.212）：useMilestoneBand がマイルストーンのマスタ（useTicketMilestones・K-1493・鍵 MILESTONES_KEY＝作る面・詳細と同じ鍵で口を増やさない）を読み、
//   FilterBar の choices.milestones・milestonesFailed と value.milestone・onChange のマイルストーンに渡す。選んだ id は URL の milestone_id（1 つ）。
//   マスタを読めたとき、マスタに無い id は URL から外す（読めないときは外さず口へそのまま送る）
//   追加項目（K-1596）：useCustomBand が会社の追加項目のマスタ（useListFields・種別の口と同じ鍵＝口を増やさない）を読み、URL の cf（1 つの欄に全部の項目）と帯の値をつなぐ。
//   マスタを読めたとき、マスタに無い項目・選択肢は URL から外す（口は無い物に何も当てない＝0 件になる。読めないときは外さない）。下絵〈onExtra 無し〉は読まない
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { withParams, without } from "@/features/F7/saved/filter-params";
import { KINDS_KEY, MEMBERS_KEY, useListFields, useListNames, useStageNames } from "@/features/F7/saved/use-list-names";
import { useTicketMilestones } from "@/features/F9/settings/use-milestones";
import { useTicketPriorities } from "@/features/F9/settings/use-priorities";
import { me } from "@/lib/auth/ext";
import { MILESTONE_KEY, cleanBand, keepKnown, keepMilestone, listOf, withList } from "./band-params";
import { CF_KEY, formatCf, keepKnownCf, parseCf, type CfValue, type CustomFieldDef } from "./custom-fields";
import {
  FilterBar,
  STAGE_ALL,
  STAGE_NOT_DONE,
  type FilterChoices,
  type FilterPriority,
  type FilterValue,
} from "./filter-bar";
import { conditionsOf } from "@/features/F7/saved/summary";
import { useBandFold } from "./use-band-fold";
import type { ListExtra } from "./use-ticket-list";

const ONCE = { retry: false, staleTime: Infinity, refetchOnWindowFocus: false, refetchOnReconnect: false } as const;
const sameList = (a: readonly string[], b: readonly string[]): boolean =>
  a.length === b.length && a.every((x, i) => x === b[i]);
const split = (v: string | undefined): string[] => (v ?? "").split(",").filter((s) => s !== "");

/** URL の問い合わせから keys の組を読む（形の外は落とす）。替えるときは URL を replaceState で替える */
export function useUrlExtra(keys: readonly string[]): [ListExtra, (next: ListExtra) => void] {
  const params = useSearchParams();
  const sig = keys.map((k) => `${k}=${encodeURIComponent(params.get(k) ?? "")}`).join("&");
  const raw = useMemo<ListExtra>(() => {
    const now = new URLSearchParams(sig);
    return Object.fromEntries(keys.flatMap((k) => (now.get(k) ? [[k, now.get(k)!]] : [])));
  }, [sig, keys]);
  const extra = useMemo<ListExtra>(() => cleanBand(raw), [raw]);
  const setExtra = useCallback(
    (next: ListExtra) => {
      const u = new URL(window.location.href);
      for (const k of keys) u.searchParams.delete(k);
      for (const k of keys) if (next[k]) u.searchParams.set(k, next[k]);
      window.history.replaceState(null, "", `${u.pathname}${u.search}`);
    },
    [keys],
  );
  // 手で打った形の外を落としたら、URL も落とした形に置き換える（口へは最初から落とした形で送る）
  const dirty =
    Object.keys(raw).length !== Object.keys(extra).length || Object.keys(raw).some((k) => raw[k] !== extra[k]);
  useEffect(() => {
    if (dirty) setExtra(extra);
  }, [dirty, extra, setExtra]);
  return [extra, setExtra];
}

/** 状態の札：押している札の名前（URL の stage_id は段の名前が分かったときだけ押した形。名前を読めないときの「指定あり」は stageChosen が出す） */
function stageOf(extra: ListExtra, stages: readonly { id: string; name: string }[] | null): string {
  const id = extra["stage_id"];
  if (id) return stages?.find((s) => s.id === id)?.name ?? "";
  if (extra["done"] === "false") return STAGE_NOT_DONE;
  return extra["done"] ? "" : STAGE_ALL;
}

/** 状態の札：会社の状態のマスタ（本番の帯だけが読む・下絵は読まない）と、押したとき。すべて・完了以外のほかは名前から id を引く */
function useStagePick(extra: ListExtra, onExtra: (next: ListExtra) => void, live: boolean) {
  const { stages, state, retry } = useStageNames(live);
  const pick = (stage: string) => {
    if (!live) return;
    if (stage === STAGE_ALL) return onExtra(without(extra, ["stage_id", "done"]));
    if (stage === STAGE_NOT_DONE) return onExtra(withParams(extra, { stage_id: null, done: "false" }));
    const hit = stages?.find((s) => s.name === stage);
    if (hit) onExtra(withParams(extra, { stage_id: hit.id, done: null }));
  };
  return { stages, state: live ? state : "ok", retry, pick } as const;
}

interface PriorityAnswerLike {
  key?: unknown;
  name?: unknown;
  color_key?: unknown;
  dir?: unknown;
}
const DIRS = new Set(["up2", "up", "flat", "down"]);
function prioritiesOf(data: unknown): FilterPriority[] {
  if (!Array.isArray(data)) return [];
  return (data as PriorityAnswerLike[]).map((p) => ({
    key: String(p.key ?? ""),
    name: String(p.name ?? ""),
    color_key: typeof p.color_key === "string" ? p.color_key : null,
    ...(typeof p.dir === "string" && DIRS.has(p.dir) ? { dir: p.dir as FilterPriority["dir"] } : {}),
  }));
}

interface PriorityBand {
  master: FilterPriority[];
  failed: boolean;
  chosen: string[];
}

/** 優先度のマスタ（作る面・詳細と同じ鍵）と、マスタに無くなった key を URL から外す。本番の帯（onExtra あり）だけが呼ぶ */
function usePriorityChoices(extra: ListExtra, onExtra: (next: ListExtra) => void): PriorityBand {
  const q = useTicketPriorities("tickets");
  const master = useMemo(() => prioritiesOf(q.data), [q.data]);
  const chosen = split(extra["priority"]);
  const known = q.isSuccess ? keepKnown(chosen, master) : chosen;
  const stale = q.isSuccess && !sameList(known, chosen);
  useEffect(() => {
    if (stale) onExtra(withParams(extra, { priority: known.join(",") || null }));
  }, [stale, known, extra, onExtra]);
  return { master, failed: q.isError, chosen: known };
}

/** 下絵（onExtra 無し）の優先度：マスタの口を呼ばない（下絵の頁は口 0 回）。選んだ key は URL のまま */
const sketchPriorities = (extra: ListExtra): PriorityBand => ({
  master: [],
  failed: false,
  chosen: split(extra["priority"]),
});

export interface MilestoneChoice {
  id: string;
  name: string;
  /** 期日の「MM/DD」 */
  due: string;
  color_key?: string | null;
}

export interface MilestoneBand {
  /** FilterChoices のマイルストーンの所 */
  choices: { milestones: MilestoneChoice[]; milestonesFailed: boolean };
  /** FilterValue.milestone */
  value: string | null;
  /** 選んだマイルストーン（null＝すべて）を URL に置く */
  onChange: (id: string | null) => void;
}

const NOOP = () => undefined;

const mmdd = (ymd: string): string => `${ymd.slice(5, 7)}/${ymd.slice(8, 10)}`;

/** マイルストーンのマスタ（作る面・詳細と同じ鍵）・URL の milestone_id・マスタに無くなった id を URL から外す（K-1495）。本番の帯（onExtra あり）だけが呼ぶ */
export function useMilestoneBand(extra: ListExtra, onExtra: (next: ListExtra) => void): MilestoneBand {
  const q = useTicketMilestones("tickets");
  const rows = q.data;
  const state = q.isSuccess ? "ok" : q.isError ? "error" : "loading";
  const value = extra[MILESTONE_KEY] ?? null;
  const kept = keepMilestone(value, rows ?? [], state);
  // マスタを読み終えて、選んだ id がマスタに無ければ URL から外す（優先度の無い key を外す所と同じ時点）
  useEffect(() => {
    if (value !== null && kept === null) onExtra(without(extra, [MILESTONE_KEY]));
  }, [value, kept, extra, onExtra]);
  return {
    choices: {
      // 答えの並び（position・id の順）のまま
      milestones: (rows ?? []).map((m) => ({ id: m.id, name: m.name, due: mmdd(m.due_on), color_key: m.color_key })),
      // 読めた答えが無い（読む前と失敗の両方）
      milestonesFailed: !q.isSuccess,
    },
    value,
    onChange: (id) => onExtra(withParams(extra, { [MILESTONE_KEY]: id })),
  };
}

/** 下絵（onExtra 無し）のマイルストーン：マスタの口を呼ばない（下絵の頁は口 0 回）。選ぶ物は無し＝読めない形・選んだ id は URL のまま（K-1495） */
const sketchMilestones = (extra: ListExtra): MilestoneBand => ({
  choices: { milestones: [], milestonesFailed: true },
  value: extra[MILESTONE_KEY] ?? null,
  onChange: NOOP,
});

export interface CustomBand {
  /** FilterChoices.customFields */
  fields: readonly CustomFieldDef[];
  /** FilterValue.custom */
  value: CfValue;
}

/** 会社の追加項目のマスタと URL の cf。マスタを読めたら、マスタに無い項目・選択肢を URL から外す（K-1596）。本番の帯（live）だけがマスタを読む */
export function useCustomBand(extra: ListExtra, onExtra: (next: ListExtra) => void, live: boolean): CustomBand {
  const { fields, state } = useListFields(live);
  const raw = extra[CF_KEY];
  const kept = live && state === "ok" && raw !== undefined ? keepKnownCf(raw, fields) : (raw ?? null);
  const stale = raw !== undefined && kept !== raw;
  useEffect(() => {
    if (stale) onExtra(withParams(extra, { [CF_KEY]: kept }));
  }, [stale, kept, extra, onExtra]);
  const value = useMemo(() => parseCf(kept ?? undefined), [kept]);
  return { fields, value };
}

const sameCustom = (a: CfValue, b: CfValue): boolean => {
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length && keys.every((k) => b[k] !== undefined && sameList(a[k]!, b[k]!));
};

export interface FilterBandProps {
  where: "一覧" | "カレンダー" | "ガント";
  extra: ListExtra;
  /** 渡さないとき（下絵）は押しても何も起きない */
  onExtra?: (next: ListExtra) => void;
  /** 言葉の欄の初めの字（URL に載せない） */
  query?: string;
  onQuery: (q: string) => void;
  head?: (fold: ReactNode, word: ReactNode) => ReactNode;
  groups?: ReactNode;
  /** 帯のすぐ下に続ける物（一覧の「条件を組む」）。帯を閉じている間は隠す（組みかけの条件は残す） */
  below?: ReactNode;
  /** 下絵の状態のマスタの見本（本番の帯はマスタの口を読む） */
  sampleStages?: FilterChoices["stages"];
}

/** 本番の帯（onExtra あり）は優先度・マイルストーンのマスタを読む。下絵は読まない（口 0 回） */
export function FilterBand(props: FilterBandProps) {
  const { onExtra, extra } = props;
  return onExtra ? (
    <LiveBand {...props} onExtra={onExtra} />
  ) : (
    <BandBody {...props} prio={sketchPriorities(extra)} ms={sketchMilestones(extra)} />
  );
}

function LiveBand(props: FilterBandProps & { onExtra: (next: ListExtra) => void }) {
  const prio = usePriorityChoices(props.extra, props.onExtra);
  const ms = useMilestoneBand(props.extra, props.onExtra);
  return <BandBody {...props} prio={prio} ms={ms} />;
}

function BandBody({
  where,
  extra,
  onExtra,
  query = "",
  onQuery,
  head,
  groups,
  below,
  sampleStages = [],
  prio,
  ms,
}: FilterBandProps & { prio: PriorityBand; ms: MilestoneBand }) {
  const live = onExtra !== undefined;
  const set = onExtra ?? NOOP;
  const { folded, setFolded } = useBandFold(live);
  const [q, setQ] = useState(query);
  const qc = useQueryClient();
  const { people, kinds } = useListNames(live);
  const who = useQuery({ queryKey: ["me"], queryFn: me, enabled: live, ...ONCE, retryOnMount: false });
  const stage = useStagePick(extra, set, live);
  const custom = useCustomBand(extra, set, live);
  const value: FilterValue = {
    stage: stageOf(extra, stage.stages),
    kinds: listOf(extra, "kind_ids", "kind_id"),
    priorities: prio.chosen,
    milestone: ms.value,
    assignees: listOf(extra, "assignee_ids", "assignee_id"),
    delegated: extra["delegated"] ?? null,
    q,
    custom: custom.value,
  };
  // 名前の口は useListNames が読む（同じ鍵）。読めた答えが無い間（読み中・失敗）は押せない形
  const choices: FilterChoices = {
    me: { id: who.data?.member_id ?? "", name: who.data?.display_name ?? "" },
    people,
    stages: live ? (stage.stages ?? []) : sampleStages,
    stagesState: stage.state,
    stageChosen: extra["stage_id"] !== undefined,
    onStagesRetry: stage.retry,
    kinds,
    priorities: prio.master,
    prioritiesFailed: prio.failed,
    peopleFailed: live && qc.getQueryData(MEMBERS_KEY) === undefined,
    kindsFailed: live && qc.getQueryData(KINDS_KEY) === undefined,
    milestones: ms.choices.milestones,
    milestonesFailed: ms.choices.milestonesFailed,
    customFields: custom.fields,
  };
  const onChange = (next: FilterValue) => {
    if (next.q !== value.q) {
      setQ(next.q);
      onQuery(next.q);
      return;
    }
    if (next.stage !== value.stage) return stage.pick(next.stage);
    if (!live) return;
    const assignees = next.assignees.filter((id) => id !== "");
    if (!sameList(next.kinds, value.kinds)) return set(withList(extra, "kind_ids", "kind_id", next.kinds));
    if (!sameList(assignees, value.assignees)) return set(withList(extra, "assignee_ids", "assignee_id", assignees));
    if (!sameList(next.priorities, value.priorities))
      return set(withParams(extra, { priority: next.priorities.join(",") || null }));
    if (next.delegated !== value.delegated) return set(withParams(extra, { delegated: next.delegated }));
    if (next.milestone !== value.milestone) return ms.onChange(next.milestone);
    const nextCustom = next.custom ?? {};
    if (!sameCustom(nextCustom, custom.value)) return set(withParams(extra, { [CF_KEY]: formatCf(nextCustom) }));
  };
  const chips = folded
    ? conditionsOf({
        extra,
        people,
        kinds,
        stages: choices.stages,
        priorities: prio.master,
        milestones: ms.choices.milestones,
        customFields: custom.fields,
      }).map((c) => ({ id: c.id, text: c.text, onRemove: () => set(c.drop(extra)) }))
    : [];
  return (
    <>
      <FilterBar
        where={where}
        value={value}
        choices={choices}
        onChange={onChange}
        {...(head ? { head } : {})}
        groups={groups}
        folded={folded}
        onFold={setFolded}
        chips={chips}
      />
      {below ? <div hidden={folded}>{below}</div> : null}
    </>
  );
}
