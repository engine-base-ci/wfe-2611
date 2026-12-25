// AI の経路 /settings/llm の下絵（K-2009）。状態は元の下絵 06_mockup/v2/v2-llm-routes.html と同じ 4 つ。
import type { V2Screen } from "@/features/V2/types";
import { LLM_ROUTES, LLM_ROUTES_ALERT, LLM_ROUTES_KEY, LLM_ROUTES_STOPPED } from "./sample";
import { LlmRoutesView } from "./views";

export const SCREEN: V2Screen = {
  id: "llm-routes",
  frame: "work",
  crumbs: [{ label: "設定", href: "/settings" }, { label: "AI の経路" }],
  states: [
    {
      key: "default",
      label: "既定は Bridge・PC が閉じているときは待つ・キー 1 つ・使用量 62%",
      render: () => <LlmRoutesView {...LLM_ROUTES} />,
    },
    {
      key: "key",
      label: "「キーを預ける」の小窓を開いた形",
      render: () => <LlmRoutesView {...LLM_ROUTES_KEY} />,
    },
    {
      key: "alert",
      label: "キーが無効・運営マネージドが上限に届いた",
      render: () => <LlmRoutesView {...LLM_ROUTES_ALERT} />,
    },
    {
      key: "stopped",
      label: "AI が止まっている（上に注意）",
      render: () => <LlmRoutesView {...LLM_ROUTES_STOPPED} />,
    },
  ],
};
