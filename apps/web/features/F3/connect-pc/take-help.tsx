"use client";
// 「PC をつなぐ」の小窓の受け取る段に差す物の置き場（K-349）。
//   K-374 → K-1512：受け取りに成功した OS を覚え、受け取りの知らせとその OS の警告の越え方を開いた形で返す
//   （Mac は OsWarning・Windows は WinGuide。Mac もまだ署名なし・D-191.22・下絵 v105-web-taken-*）。
//   受け取る前は null（受け取るボタンのまま）。失敗では onTaken が呼ばれないので、前に覚えた OS はそのまま。
//   覚えるのは画面の中だけ（小窓を閉じて開き直しても残り、画面を読み込み直すと受け取る前に戻る）
import { useState, type ReactNode } from "react";
import type { Os } from "./connect-dialog";
import { WinGuide } from "./installer-pick";
import { OsWarning, RowNote } from "./pc-row-parts";
import { TAKEN_MAC, TAKEN_WIN } from "./usable";

export function useTakeHelp(): { onTaken: (os: Os) => void; node: ReactNode } {
  const [takenOs, setTakenOs] = useState<Os | null>(null);
  const node =
    takenOs === "mac" ? (
      <>
        <RowNote tone="ok">{TAKEN_MAC}</RowNote>
        <OsWarning os="mac" defaultOpen />
      </>
    ) : takenOs === "win" ? (
      <>
        <RowNote tone="ok">{TAKEN_WIN}</RowNote>
        <WinGuide />
      </>
    ) : null;
  return { onTaken: setTakenOs, node };
}
