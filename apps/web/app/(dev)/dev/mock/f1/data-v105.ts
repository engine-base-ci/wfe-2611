// v1.0.5 で f1 に足した下絵：Claude を Kaname につなぐ許可の画面（T6）の見本の値（前の v105-connect-ai の data.ts から移した）。
//   口はまだ無い（T5 OAuth を出す側・T7 MCP の口・T8 プランごとの可否）。値は下絵のための見本で、本番は口の答えを使う

/** Claude が Kaname でできること（T7 の道具のまとまり）。key は T8 の可否の判定の 1 か所が持つ名前の候補 */
export type CapKey = "read" | "write" | "handover" | "run";
export interface Cap {
  key: CapKey;
  /** 字（できること） */
  label: string;
  /** 補足（何を・どこまで） */
  detail: string;
}
export const CAPS: readonly Cap[] = [
  { key: "read", label: "見る", detail: "チケットの全体と 1 本・記録（ログ・操作した物）" },
  { key: "write", label: "作る・直す", detail: "チケットを作る・中身や状態を直す" },
  { key: "handover", label: "渡す", detail: "チケットをメンバーに渡す" },
  { key: "run", label: "仕事をする", detail: "Claude がチケットの仕事をして、結果と記録を書く" },
];

/** 押せない訳（役割・プラン）。無ければできる */
export type CapOff = Partial<Record<CapKey, string>>;
/** 閲覧のみの役割：見る以外はできない */
export const OFF_VIEWER: CapOff = {
  write: "閲覧のみの役割ではできません",
  handover: "閲覧のみの役割ではできません",
  run: "閲覧のみの役割ではできません",
};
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
export const WS_KS: Workspace = { id: "ks", name: "北星デザイン", initial: "北", role: "閲覧のみ", plan: "チームプラン" };

export const ME = { id: "taka", name: "高本 聖斗", email: "takamoto@engine-base.example" } as const;
