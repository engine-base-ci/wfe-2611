// v1.0.4 の選ぶ欄・日付・検索条件の下絵の見本の値（D2）。全部の状態で同じ人・同じ会社にそろえる。今日は 2026-12-02（水）で止める
import { colorOf, type KOption } from "@/components/k";
import type { CustomFieldDef } from "@/features/F4/ticket-list/custom-fields";
import { SAMPLE_KINDS, SAMPLE_PRIORITIES, SAMPLE_STAGES } from "@/features/F4/ticket-list/sample-masters";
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

/** 作る面の状態（K-1442・D-128.198）：会社の状態のマスタの既定の 7 つの並び（0071 の初めの段。完了は並べ替えで最後に固定）。
 *  作るときに選べるのは未着手と作業中（保留・仕組みの段・完了は押せない形・K-1488） */
export const CREATE_STAGE_OPTIONS: KOption[] = SAMPLE_STAGES.map((s) => ({
  value: s.name,
  label: s.name,
  look: { kind: "stage", name: s.name, color: colorOf(s) },
  ...(s.key === "todo" || s.key === "doing" ? {} : { disabled: true }),
}));
export const KIND_OPTIONS: KOption[] = SAMPLE_KINDS.map((k) => ({
  value: k.name,
  label: k.name,
  look: { kind: "kind", name: k.name, color: colorOf(k) },
}));
export const PRIORITY_OPTIONS: KOption[] = SAMPLE_PRIORITIES.map((p) => ({
  value: p.key,
  label: p.name,
  look: { kind: "priority", name: p.name, color: colorOf(p), dir: p.dir },
}));
export const MILESTONES = [
  { id: "ms-1", name: "12 月の締め", due: "12/25", color_key: "indigo" },
  { id: "ms-2", name: "保守契約の更新", due: "01/15", color_key: "indigo" },
  { id: "ms-3", name: "新年度の準備", due: "03/31", color_key: "indigo" },
] as const;
export const MILESTONE_OPTIONS: KOption[] = MILESTONES.map((m) => ({
  value: m.id,
  label: m.name,
  look: { kind: "milestone", name: m.name, color: colorOf(m), due: m.due },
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
  stages: SAMPLE_STAGES,
  kinds: SAMPLE_KINDS.map((k) => ({ ...k, id: k.name })),
  priorities: SAMPLE_PRIORITIES,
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
