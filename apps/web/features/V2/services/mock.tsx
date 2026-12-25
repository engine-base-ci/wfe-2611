// 外部サービスの連携 /services の下絵（K-2009）。状態は元の下絵 06_mockup/v1/v1-services.html と同じ 3 つ。
import type { V2Screen } from "@/features/V2/types";
import { SERVICES, SERVICES_EMPTY, SERVICES_STOPPED } from "./sample";
import { ServicesView } from "./views";

export const SCREEN: V2Screen = {
  id: "services",
  frame: "work",
  crumbs: [{ label: "設定", href: "/settings" }, { label: "外部サービスの連携" }],
  states: [
    {
      key: "default",
      label: "使っているサービス 6・正規連携 2・今の接続",
      render: () => <ServicesView {...SERVICES} />,
    },
    { key: "empty", label: "外部サービスが 0 件", render: () => <ServicesView {...SERVICES_EMPTY} /> },
    {
      key: "stopped",
      label: "AI が止まっている（上に注意）",
      render: () => <ServicesView {...SERVICES_STOPPED} />,
    },
  ],
};
