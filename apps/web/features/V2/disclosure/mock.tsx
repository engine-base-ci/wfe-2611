import type { V2Screen } from "@/features/V2/types";
import { DISCLOSURE, DISCLOSURE_PDF_ERROR } from "./sample";
import { DisclosureView } from "./views";

export const SCREEN: V2Screen = {
  id: "disclosure",
  frame: "work",
  crumbs: [{ label: "できること・できないこと", href: "/security" }, { label: "開示資料" }],
  states: [
    {
      key: "default",
      label: "資料：第 7 版の 6 つ（サブプロセッサに変更あり）",
      render: () => <DisclosureView {...DISCLOSURE} />,
    },
    {
      key: "history",
      label: "版の履歴：何が変わったか（3 版）",
      render: () => <DisclosureView {...DISCLOSURE} tab="history" />,
    },
    {
      key: "pdf-error",
      label: "PDF が作れない（中身は最新のまま）",
      render: () => <DisclosureView {...DISCLOSURE} pdfError={DISCLOSURE_PDF_ERROR} />,
    },
    {
      key: "stopped",
      label: "AI が止まっている（資料は同じ・上に知らせ）",
      render: () => <DisclosureView {...DISCLOSURE} stopped />,
    },
  ],
};
