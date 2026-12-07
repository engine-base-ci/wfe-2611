// K-1512 の画面の試験：モックとの突き合わせ（K1512-UI-001）の比べる役（pairs）と、状態ごとの動かし方（DRIVE）。
//   k1512-connect-pc-v105-look.spec.ts が matchMock に渡す。テストはチケットを切る人が書き、実装する人は変えない（D-128.125）
import { expect, type Page } from "@playwright/test";
import type { FidelityPair } from "../../../../scripts/ci/fidelity_compare.mjs";
import {
  BODY,
  D1,
  CODE,
  WAIT,
  MAC_UA,
  WIN_UA,
  LINUX_UA,
  IPHONE_UA,
  BRIDGE_WIN_UA,
  TAKEN_MAC,
  TAKEN_WIN,
  LOGIN_NG,
  checking,
  failed,
  lost,
  mac,
  mini,
  gate,
  ping,
  release,
  open,
  dialog,
  step,
  row,
  card,
  steps,
  stateOf,
  again,
  UPDATING,
  type Dev,
  type Res,
  type Mock,
} from "./k1512-connect-pc-kit";

// ---------------------------------------------------------------- モックとの突き合わせ（共通の道具 matchMock・置き場は /dev/mock/f3-pc）
//   本文の中は本文の箱の上端から、小窓の中は手順の並びの上端から y を比べる（外枠・見出しの行は K-220・K-230 の受け持ち）。
//   進みの段の字は比べない：下絵は段ごとの秒（meta）を添えるが、口は段ごとの時刻を返さないので本番は秒を出さない（チケットの前提）。
//   接続コードは作り物の口が下絵と同じ K7Q2MX を返す

export const BOX = ["width", "height", "x", "background-color", "border-top-color", "border-top-left-radius"];
export const TXT = ["font-size", "font-weight", "color", "line-height", "texts"];
export const NOTXT = ["font-size", "font-weight", "color", "line-height"];
export const CTRL = [
  "width",
  "height",
  "x",
  "font-size",
  "color",
  "background-color",
  "border-top-color",
  "opacity",
  "texts",
];
export function pairs(): FidelityPair[] {
  const yBody = {
    max_width: 1440,
    canvas: BODY,
    app: BODY,
    why: "外枠の帯の有無で本文の箱の上端が幅ごとに違う。本文の中の並びだけを本文の箱の上端から比べる（K-1512）",
  };
  const S = ".k-dialog .k-steps";
  const yDlg = {
    max_width: 1440,
    canvas: S,
    app: S,
    why: "小窓の上端は外枠の帯の有無で幅ごとに違う。小窓の段の中の並びだけを手順の並びの上端から比べる（K-1512）",
  };
  const p = (name: string, sel: string, props: string[], y = yBody): FidelityPair =>
    ({ name, role: name, canvas: sel, app: sel, props: [...props, "y"], y_from: y }) as FidelityPair;
  const R = (n: number) => `${BODY} .k-pc-row:nth-child(${n})`;
  return [
    p("pill-1", `${R(1)} .k-pc-name > .k-pc-pill:not(.k-pc-pill-off)`, ["x", "background-color", ...TXT]),
    p("pill-2", `${R(2)} .k-pc-name > .k-pc-pill:not(.k-pc-pill-off)`, ["x", "background-color", ...TXT]),
    p("detail-1", `${R(1)} .k-pc-detail`, ["x", ...TXT]),
    p("detail-2", `${R(2)} .k-pc-detail`, ["x", ...TXT]),
    p("row-steps", `${BODY} .k-pc-row ol[aria-label="1 往復の確かめ"]`, ["x", "width", "height"]),
    // 進みの段は state 全部を比べる（P27）：段ごとの色（li の nth-child）と印の並び（✓・!・空）
    p("row-step-1", `${BODY} .k-pc-row ol[aria-label="1 往復の確かめ"] > li:nth-child(1)`, ["x", ...NOTXT]),
    p("row-step-2", `${BODY} .k-pc-row ol[aria-label="1 往復の確かめ"] > li:nth-child(2)`, ["x", ...NOTXT]),
    p("row-step-3", `${BODY} .k-pc-row ol[aria-label="1 往復の確かめ"] > li:nth-child(3)`, ["x", ...NOTXT]),
    p("row-marks", `${BODY} .k-pc-row ol[aria-label="1 往復の確かめ"] .k-v105-mark`, ["texts"]),
    p("row-note", `${BODY} .k-pc-row .k-pc-part-note`, ["x", "width", ...TXT]),
    p("row-again", `${BODY} .k-pc-row .k-pc-part-acts .k-pc-btn`, CTRL),
    p("claude-fix", `${BODY} .k-pc-row [data-part="claude-fix"]`, ["x", "width"]),
    p("reconnect", `${BODY} [data-act="reconnect"]`, CTRL),
    p("wake", `${BODY} [data-act="wake"]`, CTRL),
    p("callout", `${BODY} .k-callout`, BOX),
    p("callout-title", `${BODY} .k-callout-title`, ["x", ...TXT]),
    p("app-note", `${BODY} p.k-pc-note[role="status"]`, ["x", ...TXT]),
    p("add", `${BODY} .k-pc-card-head .k-btn`, CTRL),
    p("usage", `${BODY} .k-pc-usage`, ["x", "width"]),
    p("this", `${BODY} .k-pc-this`, BOX),
    p("this-title", `${BODY} #pc-this-title`, ["x", ...TXT]),
    p("this-tag", `${BODY} .k-pc-this .k-v105-tag`, ["x", ...TXT]),
    p("this-text", `${BODY} .k-pc-this .k-pc-this-text`, ["x", ...TXT]),
    p("this-meta", `${BODY} .k-pc-this .k-v105-meta`, ["x", ...TXT]),
    p("this-note", `${BODY} .k-pc-this .k-pc-part-note`, ["x", ...TXT]),
    p("this-howto", `${BODY} .k-pc-this .k-v105-howto > li:first-child`, ["x", ...TXT]),
    p("this-btn-1", `${BODY} .k-pc-this-acts .k-pc-btn:nth-child(1)`, CTRL),
    p("this-btn-2", `${BODY} .k-pc-this-acts .k-pc-btn:nth-child(2)`, CTRL),
    p("this-steps", `${BODY} .k-pc-this ol[aria-label="置き換えの進み"]`, ["x", "width", "height"]),
    p("this-step-1", `${BODY} .k-pc-this ol[aria-label="置き換えの進み"] > li:nth-child(1)`, ["x", ...NOTXT]),
    p("this-step-2", `${BODY} .k-pc-this ol[aria-label="置き換えの進み"] > li:nth-child(2)`, ["x", ...NOTXT]),
    p("this-step-3", `${BODY} .k-pc-this ol[aria-label="置き換えの進み"] > li:nth-child(3)`, ["x", ...NOTXT]),
    p("this-step-4", `${BODY} .k-pc-this ol[aria-label="置き換えの進み"] > li:nth-child(4)`, ["x", ...NOTXT]),
    p("this-marks", `${BODY} .k-pc-this ol[aria-label="置き換えの進み"] .k-v105-mark`, ["texts"]),
    p("error", `${BODY} .k-state[data-state="error"]`, ["x", "width"]),
    p("loading", `${BODY} [data-state="loading"]`, ["x", "width"]),
    p("dot-1", `${S} > li:nth-child(1) .k-step-dot`, ["x", "background-color", "texts"], yDlg),
    p("dot-2", `${S} > li:nth-child(2) .k-step-dot`, ["x", "background-color", "texts"], yDlg),
    p("dot-3", `${S} > li:nth-child(3) .k-step-dot`, ["x", "background-color", "texts"], yDlg),
    p("take", `${S} .k-v105-take .k-pc-btn`, CTRL, yDlg),
    p("take-meta", `${S} .k-v105-take-meta`, ["x", ...TXT], yDlg),
    p("s1-note", `${S} > li:nth-child(1) .k-pc-part-note`, ["x", ...TXT], yDlg),
    p("os-warning", `${S} [data-os-warning]`, ["x", "width"], yDlg),
    p("os-summary", `${S} [data-os-warning] > summary`, ["x", ...TXT], yDlg),
    p("s2-note", `${S} > li:nth-child(2) .k-pc-part-note`, ["x", ...TXT], yDlg),
    p("s3-title", `${S} > li:nth-child(3) .k-step-title`, ["x", ...TXT], yDlg),
    p("dlg-steps", `${S} ol[aria-label="1 往復の確かめ"]`, ["x", "width", "height"], yDlg),
    p("dlg-step-1", `${S} ol[aria-label="1 往復の確かめ"] > li:nth-child(1)`, ["x", ...NOTXT], yDlg),
    p("dlg-step-2", `${S} ol[aria-label="1 往復の確かめ"] > li:nth-child(2)`, ["x", ...NOTXT], yDlg),
    p("dlg-step-3", `${S} ol[aria-label="1 往復の確かめ"] > li:nth-child(3)`, ["x", ...NOTXT], yDlg),
    p("dlg-marks", `${S} ol[aria-label="1 往復の確かめ"] .k-v105-mark`, ["texts"], yDlg),
    p("dlg-fix", `${S} [data-part="claude-fix"]`, ["x", "width"], yDlg),
    p("dlg-again", `${S} .k-pc-part-acts .k-pc-btn`, CTRL, yDlg),
  ];
}
export const skipPart = (part: string, props: string[]) => [
  `${part}:当たった数`,
  ...[...props, "y"].map((x) => `${part}:${x}`),
];

export interface Drive {
  ua?: string;
  touch?: number;
  seen?: boolean;
  device?: string;
  skip?: string[];
  act: (p: Page, m: Mock) => Promise<void>;
}
export const firstDlg = async (p: Page) => {
  await expect(dialog(p)).toBeVisible();
  await expect(dialog(p).getByTestId("pairing-code")).toHaveText(CODE);
};
export const openFirst = async (p: Page) => {
  await open(p, p.viewportSize()!.width, p.viewportSize()!.height);
  await firstDlg(p);
};
export const takeMac = async (p: Page) => {
  await step(p, 0).locator('[data-take="mac"]').click();
  await expect(step(p, 0).getByRole("status").filter({ hasText: TAKEN_MAC })).toBeVisible();
};
export const thisPc =
  (o: {
    ping: Record<string, unknown>;
    latest: Res | null;
    then?: (p: Page, m: Mock) => Promise<void>;
    kind: string;
  }) =>
  async (p: Page, m: Mock) => {
    m.local.ping = o.ping;
    m.latest = o.latest;
    await open(p, p.viewportSize()!.width, p.viewportSize()!.height);
    await expect(card(p)).toBeVisible();
    if (o.then) await o.then(p, m);
    await expect(card(p)).toHaveAttribute("data-this-pc", o.kind, WAIT);
  };
export const rows = (devices: Dev[], then?: (p: Page, m: Mock) => Promise<void>) => async (p: Page, m: Mock) => {
  m.devices = devices;
  await open(p, p.viewportSize()!.width, p.viewportSize()!.height);
  await expect(page1(p)).toBeVisible();
  if (then) await then(p, m);
};
export const page1 = (p: Page) => p.locator(`${BODY} .k-pc-row`).first();

export const DRIVE: Record<string, Drive> = {
  "v105-web-first-mac": { ua: MAC_UA, act: openFirst },
  "v105-web-first-unknown": { ua: LINUX_UA, act: openFirst },
  "v105-web-first-win": { ua: WIN_UA, act: openFirst },
  "v105-web-taken-mac": {
    ua: MAC_UA,
    act: async (p) => {
      await open(p, p.viewportSize()!.width, p.viewportSize()!.height);
      await firstDlg(p);
      await takeMac(p);
    },
  },
  "v105-web-taken-win": {
    ua: WIN_UA,
    act: async (p) => {
      await open(p, p.viewportSize()!.width, p.viewportSize()!.height);
      await firstDlg(p);
      await step(p, 0).locator('[data-take="win"]').click();
      await expect(step(p, 0).getByRole("status").filter({ hasText: TAKEN_WIN })).toBeVisible();
    },
  },
  "v105-web-take-error": {
    ua: MAC_UA,
    act: async (p, m) => {
      m.download = { status: 404, code: "E-CONN-014" };
      await open(p, p.viewportSize()!.width, p.viewportSize()!.height);
      await firstDlg(p);
      await step(p, 0).locator('[data-take="mac"]').click();
      await expect(step(p, 0).getByRole("alert")).toBeVisible();
    },
  },
  "v105-web-verifying": {
    ua: MAC_UA,
    act: async (p, m) => {
      await open(p, p.viewportSize()!.width, p.viewportSize()!.height);
      await firstDlg(p);
      await takeMac(p);
      m.devices = [mac({ ...checking(), verified_at: null })];
      await expect(steps(step(p, 2))).toBeVisible(WAIT);
    },
  },
  "v105-web-verify-failed": {
    ua: MAC_UA,
    act: async (p, m) => {
      await open(p, p.viewportSize()!.width, p.viewportSize()!.height);
      await firstDlg(p);
      await takeMac(p);
      m.devices = [mac({ ...failed(), health: [LOGIN_NG] })];
      await expect(again(step(p, 2))).toBeVisible(WAIT);
    },
  },
  "v105-installed-same": { act: thisPc({ ping: ping(), latest: release("same"), kind: "same" }) },
  "v105-installed-old": { act: thisPc({ ping: ping({ version: "0.9.4" }), latest: release("old"), kind: "old" }) },
  "v105-installed-updating": {
    act: thisPc({
      ping: ping({ version: "0.9.4" }),
      latest: release("old"),
      kind: "updating",
      then: async (p, m) => {
        m.local.progress = UPDATING("done", "now");
        await card(p).getByRole("button", { name: "最新に置き換えてつなぐ" }).click();
      },
    }),
  },
  "v105-installed-update-failed": {
    // 受け取るボタンの字は端末で決まる（下絵の os の既定 mac）。端末を Mac にそろえて比べる
    ua: MAC_UA,
    act: thisPc({
      ping: ping({ version: "0.9.4" }),
      latest: release("old"),
      kind: "update-failed",
      then: async (p, m) => {
        m.local.progress = {
          running: false,
          version: "1.0.5",
          steps: [
            { text: "最新（v1.0.5）を受け取る", state: "failed" },
            { text: "置き換えて開き直す", state: "todo" },
          ],
          message: "受け取りが途中で切れました。もう一度押すか、手で入れ直してください",
        };
        await card(p).getByRole("button", { name: "最新に置き換えてつなぐ" }).click();
      },
    }),
  },
  "v105-installed-broken": { ua: MAC_UA, act: thisPc({ ping: ping({ version: "" }), latest: null, kind: "broken" }) },
  "v105-installed-broken-win": {
    ua: WIN_UA,
    act: thisPc({ ping: ping({ version: "" }), latest: null, kind: "broken" }),
  },
  "v105-installed-closed": {
    seen: true,
    // PM の決め P27：閉じている Bridge では「＋ PC をつなぐ」を出さない（下絵 add={null}）。役を外さずに比べる
    act: async (p) => {
      await open(p, p.viewportSize()!.width, p.viewportSize()!.height);
      await expect(card(p)).toHaveAttribute("data-this-pc", "closed");
    },
  },
  "v105-installed-other-account": {
    act: thisPc({
      ping: ping(),
      latest: release("same"),
      kind: "other-account",
      then: async (p, m) => {
        m.local.pair = () => ({ status: 409, body: { reason: "other_account", message: "別のアカウントです" } });
        await card(p).getByRole("button", { name: "この PC の Bridge につなぐ" }).click();
      },
    }),
  },
  "v105-app-checking": {
    ua: BRIDGE_WIN_UA,
    act: async (p, m) => {
      // Bridge が確かめの AI を動かし始めた（/ping の verify checking）→ 進みは [済み・済み・いま]（下絵 roundTrip(2)・P27）
      m.local.ping = ping({ device_id: D1, verify: "checking" });
      m.devices = [mac({ ...checking(), verified_at: null })];
      await open(p, p.viewportSize()!.width, p.viewportSize()!.height);
      await expect(p.locator(`${BODY} p.k-pc-note[role="status"]`)).toBeVisible(WAIT);
      await expect.poll(() => stateOf(steps(row(p))), WAIT).toEqual(["done", "done", "now"]);
    },
  },
  "v105-ready": { act: rows([mac(), mini()]) },
  "v105-lost": {
    seen: true,
    device: D1,
    act: rows([mac(), mini()], async (p, m) => {
      m.devices = [mac(lost()), mini()];
      await expect(p.locator(`${BODY} .k-callout`)).toBeVisible(WAIT);
    }),
  },
  "v105-reconnecting": { act: rows([mac(checking()), mini()]) },
  "v105-lost-other": {
    seen: true,
    device: D1,
    act: rows([mac(), mini()], async (p, m) => {
      m.devices = [mac(), mini(lost())];
      await expect(p.locator(`${BODY} .k-callout`)).toBeVisible(WAIT);
    }),
  },
  "v105-failed-row": {
    act: async (p, m) => {
      m.local.ping = ping({ connected: true, device_id: D1 });
      await rows([mac({ ...failed(), health: [LOGIN_NG] })])(p, m);
      await expect(again(row(p))).toBeVisible();
    },
  },
  "v105-loading": {
    act: async (p, m) => {
      m.listHold = gate();
      await open(p, p.viewportSize()!.width, p.viewportSize()!.height);
      await expect(p.locator(`${BODY} [data-state="loading"]`).first()).toBeAttached();
    },
  },
  "v105-error": {
    act: async (p, m) => {
      m.listStatus = 503;
      await open(p, p.viewportSize()!.width, p.viewportSize()!.height);
      await expect(p.locator(`${BODY} .k-state[data-state="error"]`)).toBeVisible(WAIT);
    },
  },
  "v105-phone": { ua: IPHONE_UA, touch: 5, act: rows([mac(), mini()]) },
};
