"use client";
// 段 12 の下絵（会社の側）の描き手。描き手 B が書く。関数の名前と引数は変えない。id の頭で 3 つの描き手に振り分ける
//   cl-＝取引先（render-cu-cl.tsx）／rq-＝届いた依頼（render-cu-rq.tsx）／ac-＝検収を頼む（render-cu-ac.tsx）
import type { ReactNode } from "react";
import type { Theme } from "@/lib/theme";
import { renderAc } from "./render-cu-ac";
import { renderCl } from "./render-cu-cl";
import { renderRq } from "./render-cu-rq";

export function renderCu(id: string, theme: Theme): ReactNode | null {
  if (id.startsWith("cl-")) return renderCl(id, theme);
  if (id.startsWith("rq-")) return renderRq(id, theme);
  if (id.startsWith("ac-")) return renderAc(id, theme);
  return null;
}
