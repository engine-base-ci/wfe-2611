// アプリと通知 /settings/app の下絵（K-2009）。状態は元の下絵 06_mockup/v2/v2-app-setup.html と同じ 3 つ。
import type { V2Screen } from "@/features/V2/types";
import { APP_SETUP, APP_SETUP_DENIED, APP_SETUP_PENDING } from "./sample";
import { AppSetupView } from "./views";

export const SCREEN: V2Screen = {
  id: "app-setup",
  frame: "work",
  crumbs: [{ label: "設定", href: "/settings" }, { label: "アプリと通知" }],
  states: [
    {
      key: "default",
      label: "PC は Bridge の窓・iPhone は許可あり・通知の届け先",
      render: () => <AppSetupView {...APP_SETUP} />,
    },
    {
      key: "pending",
      label: "通知の許可待ち（端末で許可を押すまで）",
      render: () => <AppSetupView {...APP_SETUP_PENDING} />,
    },
    {
      key: "denied",
      label: "通知の許可が無い・つながっていない",
      render: () => <AppSetupView {...APP_SETUP_DENIED} />,
    },
  ],
};
