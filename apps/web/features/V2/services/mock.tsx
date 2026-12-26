// 外部サービスの連携 /services の下絵（K-2009）。状態は元の下絵 06_mockup/v1/v1-services.html と同じ 3 つ＋右の 1 件を開いた形 3 つ。
import type { V2Screen } from "@/features/V2/types";
import { SERVICES, SERVICES_ATTENTION, SERVICES_DETAIL } from "./sample";
import { SERVICES_EMPTY, SERVICES_FORBIDDEN, SERVICES_STOPPED } from "./sample";
import { ServicesView } from "./views";

export const SCREEN: V2Screen = {
  id: "services",
  frame: "work",
  crumbs: [{ label: "設定", href: "/settings" }, { label: "外部サービスの連携" }],
  states: [
    {
      key: "default",
      label: "左に使っているサービス 6 と今の接続・右に選んだ 1 件（freee：正規連携）",
      render: () => <ServicesView {...SERVICES} />,
    },
    {
      key: "detail",
      label: "狭い幅で行を押した：選んだ 1 件だけ（「一覧へ」で戻る）",
      render: () => <ServicesView {...SERVICES_DETAIL} />,
    },
    {
      key: "attention",
      label: "接続に注意があるサービスを開いた（発注ナビ：覚え直させる）",
      render: () => <ServicesView {...SERVICES_ATTENTION} />,
    },
    {
      key: "forbidden",
      label: "規約で禁止のサービスを開いた（つながない）",
      render: () => <ServicesView {...SERVICES_FORBIDDEN} />,
    },
    { key: "empty", label: "外部サービスが 0 件", render: () => <ServicesView {...SERVICES_EMPTY} /> },
    {
      key: "stopped",
      label: "AI が止まっている（上に注意）",
      render: () => <ServicesView {...SERVICES_STOPPED} />,
    },
  ],
};
