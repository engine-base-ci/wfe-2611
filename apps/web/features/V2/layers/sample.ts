// グループ（メンバーの中）の仮の値（K-2008）。顧客 ENGINE BASE・グループは 営業 EG／受託開発 JD／経理 KR。
import type { GroupFormValues, LayerRow, OrderRow } from "@/features/F10/members/group-dialogs";
import type { MemberRowData } from "@/features/F10/members/person-row";
import type { GroupData } from "@/features/F10/members/views";
import type { LayersViewProps } from "./views";

const person = (
  id: string,
  name: string,
  role: MemberRowData["role"],
  lastUsed: string,
  more: Partial<MemberRowData> = {},
): MemberRowData => ({
  id,
  name,
  role,
  lastUsed,
  email: `${id}@engine-base.example`,
  state: "分身 動いている",
  stateTone: "ok",
  ...more,
});

const SATO = person("sato", "佐藤 花子", "マネージャー", "今日", { note: "受託開発も兼ねる" });
const TAKA = person("taka", "高本 聖斗", "管理者", "今日", { note: "自分", self: true });
const SUZUKI = person("suzuki", "鈴木 一郎", "メンバー", "3 日前");
const TANAKA = person("tanaka", "田中 美咲", "メンバー", "12 日前から使っていない", {
  lastUsedAway: true,
  state: "PC 3 日つながっていない",
  stateTone: "warn",
  note: "経理も兼ねる",
});

export const GROUPS: readonly GroupData[] = [
  { code: "EG", name: "営業", tone: "teal", manager: "佐藤 花子", rows: [SATO, TAKA, SUZUKI, TANAKA] },
  {
    code: "JD",
    name: "受託開発",
    tone: "plum",
    manager: "佐藤 花子",
    rows: [{ ...SATO, note: "兼ねている" }, person("yamada", "山田 太郎", "メンバー", "昨日")],
  },
  {
    code: "KR",
    name: "経理",
    tone: "amber",
    manager: "田中 美咲",
    rows: [{ ...TANAKA, role: "マネージャー", note: "兼ねている" }],
  },
];

/** 足す小窓に入れてある値（カスタマーサポートを営業の層に足す） */
export const NEW_GROUP: GroupFormValues = {
  name: "カスタマーサポート",
  code: "CS",
  layer: "営業",
  manager: "佐藤 花子",
  members: ["鈴木 一郎", "田中 美咲"],
  query: "",
  tone: "teal",
};

export const ORDER: readonly OrderRow[] = GROUPS.map((g) => ({
  code: g.code,
  name: g.name,
  tone: g.tone,
  count: g.rows.length,
}));

export const LAYER_ROWS: readonly LayerRow[] = GROUPS.map((g) => ({ name: g.name, groups: 1 }));

export const LAYERS: LayersViewProps = {
  company: { name: "ENGINE BASE", initial: "E" },
  memberCount: 5,
  groups: GROUPS,
  open: GROUPS.map((g) => g.code),
};
