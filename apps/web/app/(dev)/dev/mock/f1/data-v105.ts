// v1.0.5 で f1 に足した下絵：Claude を Kaname につなぐ許可の画面（T6）の見本の値（前の v105-connect-ai の data.ts から移した）。
//   口はまだ無い（T5 OAuth を出す側・T7 MCP の口・T8 プランごとの可否）。値は下絵のための見本で、本番は口の答えを使う

/** Claude が Kaname でできること（運営のトグルの 12 のまとまり・answer=ce184b1a0f0d）。key は T8 の可否の判定の 1 か所が持つ名前 */
export type CapKey =
  | "view"
  | "create"
  | "update"
  | "talk"
  | "record"
  | "handoff"
  | "run"
  | "knowledge"
  | "chat"
  | "self"
  | "settings_read"
  | "settings_write";
export interface Cap {
  key: CapKey;
  /** 字（できること） */
  label: string;
  /** 補足（何を・どこまで） */
  detail: string;
}
export const CAPS: readonly Cap[] = [
  { key: "view", label: "見る", detail: "チケットの一覧・1 本・探す・つながり・決定・依頼・人の一覧" },
  { key: "create", label: "作る", detail: "チケット・下書き・決定・確認項目を作る" },
  { key: "update", label: "更新", detail: "チケットの項目・本文・完了・つながり・成果物を直す" },
  { key: "talk", label: "話す", detail: "スレッドに書く・直す・依頼に返事をする" },
  { key: "record", label: "記録", detail: "操作の記録・本文の版・実行の記録を読む" },
  { key: "handoff", label: "渡す", detail: "渡す・受ける・断る・引き取る・ゲストに見せる" },
  { key: "run", label: "実行", detail: "Claude がチケットの仕事をして、結果と記録を書く" },
  { key: "knowledge", label: "知識", detail: "ナレッジを読む・書く・共有する" },
  { key: "chat", label: "会話", detail: "自分の AI との会話を読む・整理する" },
  { key: "self", label: "自分", detail: "知らせ・お知らせ・保存した見方・自分の設定" },
  { key: "settings_read", label: "設定の読み", detail: "グループ・種別・段・追加項目・会社の設定を読む" },
  { key: "settings_write", label: "設定の変更", detail: "設定を作る・直す・人を招く（役割が許すときだけ）" },
];

/** 許可の画面で先に見せる 3 行（ほかのサービスの許可の画面と同じく、まとめて短く・中身は「全部見る」で開く） */
export interface CapGroup {
  label: string;
  detail: string;
  keys: readonly CapKey[];
}
export const CAP_GROUPS: readonly CapGroup[] = [
  {
    label: "見る",
    detail: "チケット・ナレッジ・記録・設定を読む",
    keys: ["view", "record", "settings_read", "chat", "self"],
  },
  {
    label: "作る・直す・話す・渡す",
    detail: "あなたの役割でできる範囲で、チケット・ナレッジ・設定を変える",
    keys: ["create", "update", "talk", "handoff", "knowledge", "settings_write"],
  },
  { label: "仕事をする", detail: "Claude がチケットの仕事をして、結果と記録を書く", keys: ["run"] },
];

/** 押せない訳（役割・プラン）。無ければできる */
export type CapOff = Partial<Record<CapKey, string>>;
/** 閲覧のみの役割：見る以外はできない */
export const OFF_VIEWER: CapOff = Object.fromEntries(
  (["create", "update", "talk", "handoff", "run", "knowledge", "settings_write"] as const).map((k) => [
    k,
    "閲覧のみの役割ではできません",
  ]),
) as CapOff;
/** 運営がプランで閉じた見本（既定は全プランで全部可・answer=f2c71ff2f154。仕組みの形だけ見せる） */
export const OFF_PLAN: CapOff = { run: "今のプランでは使えません。ワークスペースの管理者に聞いてください" };

export interface Workspace {
  id: string;
  name: string;
  initial: string;
  role: string;
  plan: string;
}
export const WS_EB: Workspace = { id: "eb", name: "ENGINE BASE", initial: "E", role: "管理者", plan: "チームプラン" };
export const WS_KS: Workspace = {
  id: "ks",
  name: "北星デザイン",
  initial: "北",
  role: "閲覧のみ",
  plan: "チームプラン",
};

export const ME = { id: "taka", name: "高本 聖斗", email: "takamoto@engine-base.example" } as const;
