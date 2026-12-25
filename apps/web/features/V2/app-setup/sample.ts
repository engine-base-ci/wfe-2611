// アプリと通知 /settings/app の仮の値（K-2009）。顧客は ENGINE BASE・本人は 高本 聖斗。
import type { AppSetupViewProps, DeviceView } from "./views";

const NOT_INSTALLED: DeviceView = {
  id: "new",
  name: "まだ入れていない端末",
  note: "ストアで「Kaname」を検索します。同じアカウントでログインすると、通知の端末に加わります。",
  state: "まだ入れていない",
};

export const APP_SETUP: AppSetupViewProps = {
  pc: [
    { k: "Bridge", v: "入っている（第 5 版 · MacBook Pro）" },
    { k: "画面", v: "Bridge のメニュー「Kaname を開く」で、この画面が窓で開きます" },
    { k: "通知", v: "承認待ち・AI が止まった・お知らせ を PC の通知に出します" },
  ],
  devices: [
    {
      id: "iphone",
      name: "iPhone · Kaname 1.2",
      note: "ログイン中 · 最終 12/26 08:10",
      state: "許可あり",
    },
    NOT_INSTALLED,
  ],
  phoneName: "iPhone",
  notify: [
    { id: "approval", event: "承認待ちが来た", phone: true, pc: true, mail: false },
    { id: "stopped", event: "AI が止まった", phone: true, pc: true, mail: true },
    { id: "notice", event: "お知らせ（障害・メンテ）", phone: true, pc: false, mail: true },
    { id: "inquiry", event: "問い合わせに返答が来た", phone: true, pc: false, mail: true },
  ],
};

export const APP_SETUP_PENDING: AppSetupViewProps = {
  ...APP_SETUP,
  devices: [
    { id: "iphone", name: "iPhone · Kaname 1.2", note: "ログイン中 · 通知の許可を待っています", state: "許可待ち" },
    NOT_INSTALLED,
  ],
  permission: {
    kind: "pending",
    title: "通知の許可を待っています",
    body: "iPhone で「通知を許可」を押すと、ここに端末が加わります。押さないと承認待ちの通知は iPhone に届きません（メールには届きます）。",
    act: "もう一度たずねる",
  },
};

export const APP_SETUP_DENIED: AppSetupViewProps = {
  ...APP_SETUP,
  devices: [
    { id: "iphone", name: "iPhone · Kaname 1.2", note: "ログイン中 · 通知は届きません", state: "許可なし" },
    NOT_INSTALLED,
  ],
  permission: {
    kind: "denied",
    title: "通知が許可されていません",
    body: "iPhone の通知が許可されていません。承認待ちはメールと PC にだけ届きます。iPhone の 設定 › 通知 › Kaname で許可すると、ここに戻ります。",
    act: "設定の開き方を見る",
  },
  offline: true,
};
