// いまの場所（上の帯のパンくず）の親（K-1910）。設定の 2 つのまとまりの親は、ここの 2 つだけを使う。
//   押すと、そのまとまりの最初の画面へ移る（自分の設定 → プロフィール・ワークスペースの管理 → メンバー）。
//   押せない形（disabled）の親は作らない：Crumb の型から disabled を外したので、足すと型の検査で止まる
import type { Crumb } from "./shell";

/** 自分の設定の親。行き先はプロフィール（/account） */
export const ME_CRUMB: Crumb = { label: "自分の設定", href: "/account" };
/** ワークスペースの管理の親。行き先はメンバー（/members） */
export const WS_CRUMB: Crumb = { label: "ワークスペースの管理", href: "/members" };
