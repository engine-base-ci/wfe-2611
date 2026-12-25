// 運営：運営の記録 の仮の値（K-2011）。運営の人は 高本 聖斗／佐藤 花子／鈴木 一郎。
//   ワークスペースは運営のほかの画面の見本（features/F12/ops/ops-sample.ts）と同じ名前。日付は 2026 年 12 月
import type { AuditLogRow, OpsAuditViewProps, OpsPersonRow, SecurityRow } from "./views";

const logOf = (id: string) => `/ops/tenants/${id}?tab=log`;
const ALL = { name: "全部のワークスペース" };

const LOGS: readonly AuditLogRow[] = [
  {
    id: "a6",
    at: "12/26 09:10",
    who: "佐藤 花子",
    place: { name: "合同会社ミナト企画", href: logOf("minato") },
    what: "中を見た（止まった実行の手順 3）",
    reason: "問い合わせ「発注ナビの取り込みが止まっている」の調べ。本人確認を取り直した",
  },
  {
    id: "a5",
    at: "12/25 18:45",
    who: "佐藤 花子",
    place: { name: "合同会社ミナト企画", href: logOf("minato") },
    what: "問い合わせに返した（覚え直しの案内）",
    reason: "問い合わせへの返事",
  },
  {
    id: "a4",
    at: "12/22 11:00",
    who: "高本 聖斗",
    place: ALL,
    what: "運営のルール v2 を出した（サービス台帳に 3 サービスを足した）",
    reason: "規約が変わったサービスが 3 つあった",
  },
  {
    id: "a3",
    at: "12/20 15:20",
    who: "佐藤 花子",
    place: { name: "株式会社サクラ会計", href: logOf("sakura") },
    what: "公開の申し込みを差し戻した（問い合わせの一次返信）",
    reason: "固有の名前が 2 か所に残っていた",
  },
  {
    id: "a2",
    at: "12/10 09:00",
    who: "高本 聖斗",
    place: ALL,
    what: "経理社員 v4 を配った（全部のプラン）",
    reason: "入金の照合の手順を直した",
  },
  {
    id: "a1",
    at: "12/09 10:00",
    who: "自動",
    place: { name: "佐々木 恵", href: logOf("sasaki") },
    what: "やめてから 30 日が過ぎたので全部を消し、消した証明を送った",
    reason: "やめる手続き",
  },
];

const SECURITY: readonly SecurityRow[] = [
  {
    id: "s3",
    at: "12/26 08:02",
    what: "ログインに 5 回続けて失敗",
    place: { name: "山田工務店", href: logOf("yamada") },
    person: "山田 健二",
    handled: "ログインを 15 分止めた（自動）",
    state: "done",
  },
  {
    id: "s2",
    at: "12/24 22:40",
    what: "いつもと違う場所からの接続",
    place: { name: "株式会社オオタ物流", href: logOf("oota") },
    person: "太田 誠",
    handled: "本人に確かめのメールを送った（自動）",
    state: "waiting",
  },
  {
    id: "s1",
    at: "12/21 13:15",
    what: "PC をつなぐ鍵を失効させた",
    place: { name: "北村デザイン事務所", href: logOf("kitamura") },
    person: "北村 透",
    handled: "本人が失効させた。新しい鍵でつなぎ直した",
    state: "done",
  },
];

const PEOPLE: readonly OpsPersonRow[] = [
  { id: "takamoto", name: "高本 聖斗", role: "運営の管理者", can: "全部", self: true },
  { id: "sato", name: "佐藤 花子", role: "サポート", can: "問い合わせ・中を見る・お金・お知らせ・値段の案" },
  { id: "suzuki", name: "鈴木 一郎", role: "お金", can: "お金・値段の案" },
];

export const OPS_AUDIT: OpsAuditViewProps = {
  tab: "log",
  logs: LOGS,
  security: SECURITY,
  people: PEOPLE,
  teamHref: "/ops/team",
};

/** 運営を始めたばかり：記録も出来事もまだ無く、運営の人は自分だけ */
export const OPS_AUDIT_EMPTY: OpsAuditViewProps = {
  ...OPS_AUDIT,
  logs: [],
  security: [],
  people: PEOPLE.filter((m) => m.self === true),
};
