// まだ無い画面 36 個の下絵の型（K-2000）。画面ごとの features/V2/<画面>/mock.tsx が SCREEN を書き出す。
import type { ReactNode } from "react";
import type { Crumb } from "@/components/k";

/** 載せる外枠：work＝社内の外枠（左のメニュー・上の帯）／ops＝運営の外枠／outside＝外枠なし（ログインの外・画面が自分で全部描く） */
export type V2Frame = "work" | "ops" | "outside";

export interface V2State {
  /** URL の ?state= に書く字（半角の英小文字・数字・-）。最初の状態は "default" */
  key: string;
  /** 索引に出す、状態の説明（日本語） */
  label: string;
  /** 本文（外枠の中身）。見た目だけの部品 views.tsx に仮の値 sample.ts を渡す */
  render: () => ReactNode;
}

export interface V2Screen {
  /** 画面の id（05_flow/flow.json の screens） */
  id: string;
  frame: V2Frame;
  /** いまの場所（上の帯のパンくず）。outside は使わない */
  crumbs: readonly Crumb[];
  /** 状態の並び。1 つ目が最初の状態（key は "default"） */
  states: readonly V2State[];
}
