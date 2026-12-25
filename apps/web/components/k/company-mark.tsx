"use client";
// 会社の印の中身（K-1690）：ロゴの画像があれば画像、無ければ会社名の最初の 1 字。
//   字は入力された名前の最初の 1 字をそのまま出す（initialOf・tone.ts）。「株式会社」などを見分けて飛ばさない（決める人 2026-12-25）。
//   画像を読めなかったとき（url の期限切れなど）は字に戻す。四角（大きさ・地の色）は置く側が持つ
import { useState } from "react";
import "./company-mark.css";

export function CompanyMark({ initial, logoUrl }: { initial: string; logoUrl?: string | null | undefined }) {
  const [broken, setBroken] = useState<string | null>(null);
  if (!logoUrl || broken === logoUrl) return <>{initial}</>;
  return <img className="k-company-logo" src={logoUrl} alt="" onError={() => setBroken(logoUrl)} />;
}
