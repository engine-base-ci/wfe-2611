import type { V2Screen } from "@/features/V2/types";
import { BILLING_SETUP, BILLING_SETUP_DECLINED } from "./sample";
import { BILLING_SETUP_DONE, BILLING_SETUP_INVOICE } from "./sample";
import { BILLING_SETUP_INVOICE_CHOSEN } from "./sample";
import { BillingSetupView } from "./views";

export const SCREEN: V2Screen = {
  id: "billing-setup",
  frame: "outside",
  crumbs: [],
  states: [
    {
      key: "default",
      label: "登録：プランと支払い方法を選ぶ（カードは Stripe の画面へ）",
      render: () => <BillingSetupView {...BILLING_SETUP} />,
    },
    {
      key: "invoice-chosen",
      label: "登録：請求書払いを選んだ（主ボタンが「請求書払いにする」に変わる）",
      render: () => <BillingSetupView {...BILLING_SETUP_INVOICE_CHOSEN} />,
    },
    {
      key: "done",
      label: "登録できた（Stripe から戻ってきた）",
      render: () => <BillingSetupView {...BILLING_SETUP_DONE} />,
    },
    {
      key: "declined",
      label: "カードが拒否された（別のカードか請求書払いへ）",
      render: () => <BillingSetupView {...BILLING_SETUP_DECLINED} />,
    },
    {
      key: "invoice",
      label: "請求書払いにした",
      render: () => <BillingSetupView {...BILLING_SETUP_INVOICE} />,
    },
  ],
};
