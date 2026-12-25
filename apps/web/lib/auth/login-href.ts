// 入っていない人をログインへ案内する道（K-1607・決まりは 1 つ）。部品を読まない小さな置き場（lib/api/query の 401 の手当てからも読む）
import type { Route } from "next";

/** 今いた道と問い（?tab= など）を next に持つ。入った後の戻りはログインの画面が afterLogin（同じ出どころの中の道だけ・K-259）で読む。
 *  2 段階の確かめの間も next を持ったまま */
export const loginHref = (here: string): Route => `/login?next=${encodeURIComponent(here)}` as Route;
