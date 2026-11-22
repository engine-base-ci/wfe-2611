"use client";
// 段 12 の下絵（会社の側）の描き手。関数の名前と引数は変えない。id の頭で 3 つの描き手に振り分ける
//   mb-＝先方の人をメンバーに足す（render-cu-mb.tsx）／rq-＝届いた依頼（render-cu-rq.tsx）／ac-＝検収を頼む（render-cu-ac.tsx）
import type { ReactNode } from "react";
import type { Theme } from "@/lib/theme";
import { renderAc } from "./render-cu-ac";
import { renderMb } from "./render-cu-mb";
import { renderRq } from "./render-cu-rq";

export function renderCu(id: string, theme: Theme): ReactNode | null {
  if (id.startsWith("mb-")) return renderMb(id, theme);
  if (id.startsWith("rq-")) return renderRq(id, theme);
  if (id.startsWith("ac-")) return renderAc(id, theme);
  return null;
}
