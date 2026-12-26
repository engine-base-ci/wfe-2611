// 外部サービスの連携 /services の仮の値（K-2009）。顧客は ENGINE BASE・本人は 高本 聖斗。
import type { ServicesViewProps } from "./views";

const REPAIR = "/automations/hacchu-navi/repair";

export const SERVICES: ServicesViewProps = {
  aiName: "高本AI",
  services: [
    {
      id: "freee",
      name: "freee",
      rule: "api",
      ruleLabel: "正規連携（API）",
      why: "会計。請求書と入金は API で読み書きします。ブラウザでは触りません。",
      connection: "つながっている · 12/25 06:30 に読んだ",
      href: "?state=detail",
    },
    {
      id: "hacchu-navi",
      name: "発注ナビ",
      rule: "allowed",
      ruleLabel: "ブラウザ操作 OK",
      why: "規約に自動操作の禁止はありません。本人がログインしたままのブラウザで操作します。",
      connection: "覚えた操作 6 手順 · 画面が変わって止まっている",
      attention: true,
      href: "?state=attention",
      repair: { href: REPAIR, label: "覚え直させる" },
    },
    {
      id: "google-workspace",
      name: "Google Workspace",
      rule: "api",
      ruleLabel: "正規連携（API）",
      why: "メールの送信は Gmail の API。送る前に必ず承認が要ります。",
      connection: "つながっている",
    },
    {
      id: "x",
      name: "X（旧 Twitter）",
      rule: "allowed",
      ruleLabel: "ブラウザ操作 OK（投稿は承認必須）",
      why: "規約は自動の投稿を API に限っています。投稿は API、閲覧はブラウザで行います。",
      connection: "未接続",
    },
    {
      id: "bank",
      name: "みなと銀行",
      rule: "bank",
      ruleLabel: "銀行 · 触らない",
      why: "銀行はブラウザで触りません。入金は会計ソフトの正規連携を通してだけ読みます。",
      connection: "freee 経由",
    },
    {
      id: "kintai",
      name: "きんたいクラウド（勤怠）",
      rule: "forbidden",
      ruleLabel: "禁止（規約）",
      why: "規約で自動操作が禁止されています。AI は下書きまで作り、操作は人に渡します。",
      connection: "つながない",
      href: "?state=forbidden",
    },
  ],
  links: [
    { id: "freee", name: "freee", scope: "請求書の作成・入金の参照", since: "10/12", state: "有効" },
    {
      id: "google-workspace",
      name: "Google Workspace",
      scope: "メール送信（承認後）・カレンダー参照",
      since: "10/12",
      state: "有効",
    },
  ],
  connections: [
    { id: "kaname", name: "Kaname", note: "12/26 09:00 に確認", state: "ok", label: "正常" },
    { id: "bridge", name: "あなたの Bridge", note: "MacBook Pro · 12/26 09:12", state: "ok", label: "つながっている" },
    {
      id: "route",
      name: "AI の経路",
      note: "Bridge（あなたの PC）。PC が閉じている間は、開くまで待ちます。",
      state: "ok",
      label: "Bridge",
      link: { href: "/settings/llm", label: "経路を変える" },
    },
    {
      id: "hacchu-navi",
      name: "発注ナビ",
      note: "画面が変わりました（12/25）。",
      state: "warning",
      label: "覚え直しが要る",
      link: { href: REPAIR, label: "覚え直させる" },
    },
    { id: "freee", name: "freee 正規連携", note: "12/25 06:30 に読んだ", state: "ok", label: "正常" },
  ],
  selectedId: "freee",
  mview: "list",
  backHref: "?state=default",
};

/** 狭い幅で行を押した形（右の 1 件だけ）。広い幅は最初の状態と同じ */
export const SERVICES_DETAIL: ServicesViewProps = { ...SERVICES, mview: "detail" };

/** 接続に注意があるサービスを開いた形（覚え直させる） */
export const SERVICES_ATTENTION: ServicesViewProps = { ...SERVICES, selectedId: "hacchu-navi", mview: "detail" };

/** 規約で禁止のサービスを開いた形（つながない） */
export const SERVICES_FORBIDDEN: ServicesViewProps = { ...SERVICES, selectedId: "kintai", mview: "detail" };

export const SERVICES_EMPTY: ServicesViewProps = { ...SERVICES, services: [], links: [], connections: [] };

export const SERVICES_STOPPED: ServicesViewProps = { ...SERVICES, stoppedHref: REPAIR };
