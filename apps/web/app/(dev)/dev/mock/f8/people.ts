// 段 9 の下絵（f8）の見本の人（相手を選ぶ小窓の候補）。mocks.tsx から分けた（ファイルの大きさの上限・K-1486）。
//   見本の人の id は置き場全部で 1 人 1 つ（高本 taka・鈴木 suzuki・佐藤 sato・田中 tanaka・木村 kimura）。人の色（personTone）はこの id で決まる
import type { PickMember } from "@/features/F8/handover/views";

export const MEMBERS: PickMember[] = [
  {
    id: "taka",
    name: "高本 聖斗",
    sub: "営業",
    week: 7,
    email: "takamoto@engine-base.example",
    self: true,
    current: true,
  },
  { id: "suzuki", name: "鈴木 一郎", sub: "営業", week: 4, email: "suzuki@engine-base.example" },
  { id: "sato", name: "佐藤 花子", sub: "営業 マネージャー", week: 9, email: "sato@engine-base.example" },
  {
    id: "tanaka",
    name: "田中 美咲",
    sub: "営業",
    week: 0,
    email: "tanaka@engine-base.example",
    unavailable: "選べません（止まっています）",
  },
  {
    id: "kimura",
    name: "木村 誠",
    sub: "営業",
    week: 0,
    email: "kimura@engine-base.example",
    unavailable: "選べません（招待中）",
  },
];
