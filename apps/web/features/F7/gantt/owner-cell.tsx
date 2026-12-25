"use client";
// ガントの左の表の担当（K-1677）：丸いアイコン（頭文字・人の色）＋普通の字の名前。共通の部品 Face の person。
//   人の色は担当の id で決める（ほかの画面と同じ色）。丸は読み上げない（名前だけを 1 回読む）。担当の無い行は空
import { Face } from "@/components/k/chip";

export function OwnerCell({ row }: { row: Record<string, unknown> }) {
  const name = typeof row["owner"] === "string" ? row["owner"] : "";
  if (!name) return null;
  // id が無いのは下絵の見本の行だけ（名前で色を決める）
  const id = typeof row["ownerId"] === "string" && row["ownerId"] ? row["ownerId"] : name;
  return <Face look={{ kind: "person", id, name }} />;
}
