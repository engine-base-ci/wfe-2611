// v1.0.4 の選ぶ欄・日付・検索条件の下絵の見本の値（D2）。全部の状態で同じ人・同じ会社にそろえる。今日は 2026-12-02（水）で止める
import type { KOption } from "@/components/k";
import type { CustomFieldDef } from "@/features/F4/ticket-list/custom-fields";
import type { FilterChoices, FilterValue } from "@/features/F4/ticket-list/filter-bar";

export const TODAY = "2026-12-02";
export const ME = { id: "taka", name: "高本 聖斗" } as const;

export const PEOPLE = [
  ME,
  { id: "sato", name: "佐藤 美咲" },
  { id: "suzuki", name: "鈴木 一郎" },
  { id: "yamada-h", name: "山田 花子" },
  { id: "tanaka", name: "田中 健" },
  { id: "ito2", name: "伊藤 亮" },
  { id: "watanabe", name: "渡辺 さくら" },
] as const;

export const STAGE_NAMES = ["未着手", "作業中", "確認中", "承認待ち", "実行中", "渡し中", "完了", "保留"] as const;
export const KIND_NAMES = ["タスク", "課題", "QA", "会議"] as const;

export const STAGE_OPTIONS: KOption[] = STAGE_NAMES.map((n) => ({
  value: n,
  label: n,
  look: { kind: "stage", name: n },
}));
/** 作る面の状態（K-1442・D-128.198）：会社の状態のマスタの既定の 7 つの並び（0071 の初めの段：未着手・作業中・保留・確認中・承認待ち・実行中・完了。
 *  完了は並べ替えで最後に固定）。作るときに選べるのは未着手と作業中（保留・仕組みの段・完了は押せない形・K-1488）。鍵 key は本物の ticket_stages.key */
const CREATE_STAGES = [
  ["未着手", "todo"],
  ["作業中", "doing"],
  ["保留", "hold"],
  ["確認中", "checking"],
  ["承認待ち", "awaiting_approval"],
  ["実行中", "running"],
  ["完了", "done"],
] as const;
export const CREATE_STAGE_OPTIONS: KOption[] = CREATE_STAGES.map(([name, key]) => ({
  value: name,
  label: name,
  look: { kind: "stage", name, key },
  ...(key === "todo" || key === "doing" ? {} : { disabled: true }),
}));
export const KIND_OPTIONS: KOption[] = KIND_NAMES.map((n) => ({ value: n, label: n, look: { kind: "kind", name: n } }));
export const PRIORITY_OPTIONS: KOption[] = [
  { value: "high", label: "高", look: { kind: "priority", key: "high", name: "高" } },
  { value: "mid", label: "中", look: { kind: "priority", key: "mid", name: "中" } },
  { value: "low", label: "低", look: { kind: "priority", key: "low", name: "低" } },
];
export const MILESTONES = [
  { id: "ms-1", name: "12 月の締め", due: "12/25" },
  { id: "ms-2", name: "保守契約の更新", due: "01/15" },
  { id: "ms-3", name: "新年度の準備", due: "03/31" },
] as const;
export const MILESTONE_OPTIONS: KOption[] = MILESTONES.map((m) => ({
  value: m.id,
  label: m.name,
  look: { kind: "milestone", name: m.name, due: m.due },
}));
export const PEOPLE_OPTIONS: KOption[] = PEOPLE.map((p) => ({
  value: p.id,
  label: p.name,
  look: { kind: "person", id: p.id, name: p.name, ...(p.id === ME.id ? { sub: "自分" } : {}) },
}));
export const GROUP_OPTIONS: KOption[] = [
  { value: "eg", label: "営業（EG）", look: { kind: "plain", name: "営業", sub: "EG" } },
  { value: "jd", label: "受託開発（JD）", look: { kind: "plain", name: "受託開発", sub: "JD" } },
];

// 帯の選ぶ物（K-1446）。優先度は会社のマスタの既定の 3 段（K-1422）。マイルストーンはマイルストーンのマスタの見本の 3 つ（K-1495・D-128.212・K-1442 が運ぶ・PM の決め）
export const FILTER_CHOICES: FilterChoices = {
  me: ME,
  people: PEOPLE,
  kinds: KIND_NAMES.map((n) => ({ id: n, name: n })),
  priorities: PRIORITY_OPTIONS.map((o) => ({ key: o.value, name: o.label })),
  milestones: MILESTONES,
};
export const FILTER_EMPTY: FilterValue = {
  stage: "すべて",
  kinds: [],
  priorities: [],
  milestone: null,
  assignees: [],
  delegated: null,
  q: "",
};

// 会社の追加項目の見本（K-1596・持ち主の STG の T-23 の形）。帯に出るのは選ぶ形（1 つ選ぶ・いくつも選ぶ）だけ
export const CF_WORK = "c0000000-0000-4000-8000-000000000001";
export const CF_WORK_FIX = "c1000000-0000-4000-8000-000000000001";
export const CF_WORK_SKILL = "c1000000-0000-4000-8000-000000000002";
export const CUSTOM_FIELDS: readonly CustomFieldDef[] = [
  {
    id: CF_WORK,
    name: "作業の区分",
    type: "select",
    options: [
      { id: CF_WORK_FIX, name: "バグ・改修・更新" },
      { id: CF_WORK_SKILL, name: "スキルの更新" },
    ],
  },
];
