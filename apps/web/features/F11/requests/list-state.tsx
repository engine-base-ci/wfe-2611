// 届いた依頼の頁の、一覧を出せないときの置き方（K-1578）：空・読めない・見られないを、外枠の本文へ直に返さず、
//   ほかの頁と同じ頁の枠（PageBody＝左右と上の余白）と見出しの中に置く。枠が無いと箱が本文の端にくっつく。
import type { ReactNode } from "react";
import { PageBody, PageHeader } from "@/components/k";

const TITLE_ID = "k-f11q-state-title";

export function ListState({ children }: { children: ReactNode }) {
  return (
    <PageBody labelledBy={TITLE_ID}>
      <PageHeader id={TITLE_ID} title="届いた依頼" />
      {children}
    </PageBody>
  );
}
