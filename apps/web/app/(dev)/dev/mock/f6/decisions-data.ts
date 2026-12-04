// 段 7 の下絵（mocks.tsx）の決定ログの見本の値。mocks.tsx が上限の 800 行を超えたので、値だけをここに分けた（v1.0.4 K-1439・R-161）
import type { DecisionView } from "@/features/F6/decisions/views";

/** 決定の小窓の「決めた人」の見本（本番は口が返す今のメンバー） */
export const DECISION_PEOPLE = [
  { value: "me", label: "高本 聖斗" },
  { value: "suzuki", label: "鈴木 一郎" },
  { value: "sato", label: "佐藤 花子" },
];

export const DECISIONS: DecisionView[] = [
  {
    id: "d3",
    text: "10/19 の追加対応は無償。11 月分の請求から外す",
    by: "11/01 鈴木 一郎（先方と合意）",
    reason: "先方の都合による作業のため",
    source: "やり取り 11/01 10:20",
    status: "live",
  },
  {
    id: "d2",
    text: "支払期日は月末締め翌月末",
    by: "10/28 高本 聖斗",
    reason: "山田様から了承",
    source: "やり取り 10/28 14:02",
    status: "live",
    revises: true,
    note: "10/20 の決定を改めた",
  },
  {
    id: "d1",
    text: "支払期日は月末締め翌々月 10 日",
    by: "10/20 高本 聖斗",
    status: "revised",
    note: "新しい決定：支払期日は月末締め翌月末 ↑",
  },
  {
    id: "d0",
    text: "請求書は郵送もする",
    by: "10/21 佐藤 花子",
    status: "cancelled",
    note: "取り消し 10/22 佐藤：先方がメールだけでよいと言ったため",
  },
];
