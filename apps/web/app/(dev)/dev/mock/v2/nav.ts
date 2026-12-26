// 下見（/dev/mock/v2）の左のメニューの並び（K-2000）。本番の左のメニュー（lib/nav.ts ← flow.json の navigation）には
//   まだ無い画面 36 個の入口が 1 本も無いので、下見の中だけ、設計の並びで入口を出す。
//   並びの出どころ：05_flow/data.py の NAV_SECTIONS（主ナビは 6 本まで・中は第 2 ナビ）＋今の本番の並び（D-127.10・D-128.48）。
//   ・「今日」の入口は置かない（決める人 2026-12-26 の通話「今日やることはなしにしてタスクだけに」）。今日の下絵は索引からだけ開ける
//   ・まだ無い画面の入口は下絵の道 /dev/mock/v2/v2-<画面>、もう在る画面（チケット・承認待ち など）の入口は本物の道
//   本番の並びを変えるときは flow.json の navigation を直す（ここは下見だけの写しで、本番には効かない）
import { isBuilt } from "@/lib/built-routes";
import { NAV, type ScreenId } from "@/lib/nav";

export type V2NavIcon = "tasks" | "work" | "ai" | "goal" | "knowledge" | "model" | "admin";

export interface V2NavLeaf {
  /** 画面の id（flow.json の screens） */
  screen: string;
  label: string;
  href: string;
  /** 本物の道がまだ無い（押せない形で出す） */
  pending: boolean;
  /** 下絵の道へ行く入口か（偽なら本物の画面へ出る） */
  mock: boolean;
}
export interface V2NavGroup {
  key: string;
  label: string;
  icon: V2NavIcon;
  items: readonly V2NavLeaf[];
}

/** 下絵の索引 */
export const V2_INDEX = "/dev/mock/v2";

/** まだ無い画面：下絵の道へ */
const mock = (screen: string, label: string): V2NavLeaf => ({
  screen,
  label,
  href: `${V2_INDEX}/v2-${screen}`,
  pending: false,
  mock: true,
});
/** もう在る画面：本物の道へ（道は flow.json の生成物から読む） */
const real = (screen: ScreenId, label: string): V2NavLeaf => {
  const route = NAV.screens[screen].route;
  return { screen, label, href: route, pending: !isBuilt(route), mock: false };
};

/** 左のバーの上：主ナビ 6 本（名前は自分の名前を入れて出す：「（名前）」を置き換える） */
export const V2_NAV_MAIN: readonly V2NavGroup[] = [
  { key: "tasks", label: "タスク", icon: "tasks", items: [mock("tasks", "タスク")] },
  {
    key: "work",
    label: "仕事",
    icon: "work",
    items: [
      real("tickets", "チケット"),
      real("approvals", "承認待ち"),
      mock("records", "台帳"),
      mock("record-detail", "台帳の1件"),
      mock("my-progress", "自分の目標"),
      real("requests", "届いた依頼"),
    ],
  },
  {
    key: "ai",
    label: "（名前）のAI",
    icon: "ai",
    items: [
      real("clone-chat", "会話"),
      real("ai-activity", "やったこと"),
      mock("clone-thread", "AI社員とのやりとり"),
      mock("rules", "ルール"),
      mock("work-types", "業務の型"),
    ],
  },
  {
    key: "goal",
    label: "目標",
    icon: "goal",
    items: [
      // 「仮説と施策」を一番上に（決める人 2026-12-26 の声）。ほかの順は前のまま
      mock("hypotheses", "仮説と施策"),
      mock("goals", "目標"),
      mock("goal-allocation", "目標の配分"),
      mock("goal-edit", "目標を改訂する"),
      mock("review", "ふりかえり"),
    ],
  },
  { key: "knowledge", label: "ナレッジ", icon: "knowledge", items: [real("knowledge", "ナレッジ")] },
  {
    key: "model",
    label: "会社モデル",
    icon: "model",
    items: [
      mock("company-model", "会社モデル"),
      mock("duties", "担当業務"),
      mock("ai-staff", "AI社員"),
      mock("ai-staff-detail", "AI社員の1体"),
      mock("ledger-def", "台帳の形"),
      mock("policies", "ルール"),
      mock("automation-repair", "覚え直させる"),
    ],
  },
];

/** 左のバーの下：ワークスペースの管理（主ナビの 6 本には数えない・今の本番と同じ置き場） */
export const V2_NAV_BOTTOM: V2NavGroup = {
  key: "company",
  label: "ワークスペースの管理",
  icon: "admin",
  items: [
    real("members", "メンバー"),
    mock("layers", "グループ"),
    real("masters", "チケットの設定"),
    real("audit", "記録"),
    real("company-settings", "ワークスペースの設定"),
    real("billing", "請求書"),
    mock("billing-setup", "支払い方法を登録する"),
    mock("import", "取り込み"),
    mock("services", "外部サービスの連携"),
    mock("llm-routes", "AI の経路"),
    mock("app-setup", "アプリと通知"),
    mock("security-brief", "できること・できないこと"),
    mock("disclosure", "開示資料"),
    mock("export", "持ち出す"),
    mock("account-close", "退会する"),
  ],
};

/** 運営の場所のまだ無い画面（運営の外枠の左のバーには足す口が無いので、帯の上の段に並べる） */
export const V2_NAV_OPS: readonly V2NavLeaf[] = [
  mock("ops-catalog", "配るもの"),
  mock("ops-services", "サービス台帳"),
  mock("ops-review", "公開の審査"),
  mock("ops-audit", "運営の証跡"),
  mock("ops-llm", "AI の経路と使用量"),
  mock("ops-disclosure", "開示資料"),
];
