// 運営：サービス台帳の仮の値（K-2012）。つじつま：台帳 7 行（うち台帳に無いサービスの扱い 1 行）・版 2 つ・申請 2 件（未判定 1）
import type { OpsServicesViewProps } from "./views";

export const OPS_SERVICES: OpsServicesViewProps = {
  current: "第 2 版・12/12",
  services: [
    {
      id: "freee",
      name: "freee",
      verdict: "api",
      reason: "会計。ブラウザでは触らない",
      version: "第 1 版",
    },
    {
      id: "mf",
      name: "マネーフォワード",
      verdict: "api",
      reason: "会計。ブラウザでは触らない",
      version: "第 1 版",
    },
    {
      id: "hnavi",
      name: "発注ナビ",
      verdict: "allowed",
      reason: "規約に自動操作の禁止なし（12/1 確認）",
      version: "第 1 版",
    },
    {
      id: "x",
      name: "X（旧 Twitter）",
      verdict: "api",
      verdictNote: "投稿",
      reason: "規約：自動投稿は正規の連携に限る。閲覧はブラウザ可",
      version: "第 2 版",
    },
    {
      id: "kintai",
      name: "きんたいクラウド（勤怠）",
      verdict: "forbidden",
      reason: "規約で自動操作を禁止（12/12 追加）",
      version: "第 2 版",
    },
    {
      id: "bank",
      name: "すべての銀行",
      verdict: "bank",
      reason: "運営のルール。必ず正規の連携を通す",
      version: "第 1 版",
      locked: true,
    },
    {
      id: "none",
      name: "台帳に無いサービス",
      verdict: "unspecified",
      reason: "自動で動かし、承認カードに「規約未確認」と出す。会社から申請が来たら判定",
      version: "—",
      fallback: true,
    },
  ],
  versions: [
    {
      version: "第 2 版",
      at: "12/12",
      what: "きんたいクラウド（勤怠）を禁止に・X（旧 Twitter）の投稿を正規の連携だけに（規約の改定）",
      who: "高本 聖斗",
    },
    {
      version: "第 1 版",
      at: "10/1",
      what: "初版 4 サービス（freee・マネーフォワード・発注ナビ・すべての銀行）",
      who: "高本 聖斗",
    },
  ],
  requests: [
    { id: "r1", company: "スミレ食品", service: "丸栄食材卸の発注サイト", at: "12/24", verdict: null },
    { id: "r2", company: "合同会社ミナト企画", service: "建設業の見積サイト", at: "12/18", verdict: "allowed" },
  ],
};

export const OPS_SERVICES_EMPTY: OpsServicesViewProps = { current: null, services: [], versions: [], requests: [] };
