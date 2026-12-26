import type { V2Screen } from "@/features/V2/types";
import { OPS_REVIEW, OPS_REVIEW_APPROVED, OPS_REVIEW_CHECK, OPS_REVIEW_EMPTY } from "./sample";
import { OPS_REVIEW_READY, OPS_REVIEW_REJECTED, RETURN_MESSAGE } from "./sample";
import { OpsReviewView } from "./views";

export const SCREEN: V2Screen = {
  id: "ops-review",
  frame: "ops",
  crumbs: [{ label: "公開の審査" }],
  states: [
    {
      key: "default",
      label: "審査待ち：2 件（左に一覧・右に選んだ 1 件。匿名化の残りが札で分かる）",
      render: () => <OpsReviewView {...OPS_REVIEW} />,
    },
    {
      key: "check",
      label: "匿名化の確かめ：4 つの観点のうち 1 つが残っている（承認は押せない・狭い幅は中身だけ）",
      render: () => <OpsReviewView {...OPS_REVIEW_CHECK} />,
    },
    {
      key: "check-ready",
      label: "匿名化の確かめ：4 つとも印が付いた（承認して公開できる）",
      render: () => <OpsReviewView {...OPS_REVIEW_READY} />,
    },
    {
      key: "approve",
      label: "承認して公開する確かめの小窓",
      render: () => <OpsReviewView {...OPS_REVIEW_READY} dialog="approve" />,
    },
    {
      key: "return",
      label: "置き換えを頼んで差し戻す小窓（頼むことを書いた）",
      render: () => <OpsReviewView {...OPS_REVIEW_CHECK} dialog="return" message={RETURN_MESSAGE} />,
    },
    {
      key: "reject",
      label: "却下する小窓（理由がまだ空）",
      render: () => <OpsReviewView {...OPS_REVIEW_CHECK} dialog="reject" />,
    },
    {
      key: "approved",
      label: "承認した：公開済み 2 件（出どころは匿名）",
      render: () => <OpsReviewView {...OPS_REVIEW_APPROVED} />,
    },
    {
      key: "rejected",
      label: "却下した：1 件（理由つき）",
      render: () => <OpsReviewView {...OPS_REVIEW_REJECTED} />,
    },
    {
      key: "empty",
      label: "審査に出たものがまだ無い",
      render: () => <OpsReviewView {...OPS_REVIEW_EMPTY} />,
    },
  ],
};
