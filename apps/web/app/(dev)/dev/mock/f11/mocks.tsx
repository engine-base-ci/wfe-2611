"use client";
// 段 12（F11 取引先と回す）の下絵の状態の一覧（切る段の最初の区切り・2026-11-22・枝 c/段12）。
//   1 つの id ＝ 1 つの状態。このファイルは一覧をつなぐだけ。会社の側は mocks-cu.tsx、取引先の人の側（クライアントの場所）は mocks-cp.tsx に書く。
//   描くのは render.tsx（id の頭で render-cu.tsx・render-cp.tsx に振り分ける）。持ち主の葉（ticket・leaf）は詳細を切るときに決める（今は仮の K-0）。
//   状態の並びは { id, no, screen, ps, label, ticket, leaf } の順と引用符を崩さない（機械が読む）。no は下絵の頁の番号（まとまり-枝）
import { MOCKS_CP } from "./mocks-cp";
import { MOCKS_CU } from "./mocks-cu";
import type { MockEntry } from "./types";

export type { MockEntry, ProductState } from "./types";
export const MOCKS: readonly MockEntry[] = [...MOCKS_CU, ...MOCKS_CP];
