// 会社モデルの仮の値（K-2003）。顧客 ENGINE BASE・第 4 版
import type { CompanyModelViewProps } from "./views";

export const MODEL: CompanyModelViewProps = {
  goalsHref: "/goals",
  repairHref: "/ai-staff",
  core: {
    version: "会社モデル · 第 4 版 · 12/10",
    title: "ENGINE BASE の定義",
    note: "目標・台帳・担当業務・AI社員・組織・ルール・記憶を、1 つの定義として持っています。画面も AI も自動実行も、この定義を読んで動きます。",
  },
  recent: {
    aiName: "高本AI",
    text: "第 4 版で変わったのは 2 か所です。担当業務「発注ナビの案件を探す」の条件と、記憶 2 件（京蟻は税込を先に・請求書は内訳の行を付ける）。",
  },
  readers: [
    { id: "screen", icon: "screen", title: "画面", note: "どの画面も、この定義どおりに描く" },
    { id: "staff", icon: "staff", title: "AI社員 3 体", note: "担当業務・ルール・記憶を読んで動く" },
    { id: "auto", icon: "auto", title: "自動実行", note: "毎朝 6:00 ／ 6:30 ／ 納品のとき" },
  ],
  parts: [
    {
      id: "goal",
      icon: "goal",
      title: "目標",
      count: "5 層",
      href: "/goals",
      viz: {
        kind: "meters",
        rows: [
          { label: "受注 10 件", value: 40, max: 100, text: "40%" },
          { label: "売上 1,200 万円", value: 69, max: 100, text: "69%" },
          { label: "納期遵守 95%", value: 100, max: 100, text: "100%" },
        ],
      },
      changed: "第 3 版で改訂",
      foot: "未配分 0",
    },
    {
      id: "ledger",
      icon: "ledger",
      title: "台帳の形",
      count: "3 台帳",
      href: "/settings/ledgers",
      viz: {
        kind: "pairs",
        rows: [
          { k: "案件", v: "7 段階 · 21 件（引合 4・提案 3・受注 2・制作 3・納品 1・請求 2・入金 6）" },
          { k: "請求", v: "4 段階" },
          { k: "問い合わせ", v: "4 段階" },
        ],
      },
      foot: "段階・項目・集計は会社ごとに決める",
    },
    {
      id: "duty",
      icon: "duty",
      title: "担当業務",
      count: "7 業務",
      href: "/duties",
      viz: {
        kind: "pairs",
        rows: [
          { k: "営業 3", v: "発注ナビの案件を探す · 提案の一次返信" },
          { k: "受託開発 2", v: "納品前の確かめ · 進みの報告" },
          { k: "経理 2", v: "請求書を当日に出す · 入金の消し込み" },
        ],
      },
      changed: "第 4 版で変更",
      foot: "発注ナビの条件",
    },
    {
      id: "staff",
      icon: "staff",
      title: "AI社員",
      count: "3 体",
      href: "/ai-staff",
      viz: {
        kind: "items",
        rows: [
          { title: "営業社員", note: "運営が配った", badge: { label: "止まっている", tone: "warning" } },
          { title: "経理社員", note: "運営が配った", badge: { label: "動いている", tone: "success" } },
          { title: "CS社員", note: "会社で作った", badge: { label: "動いている", tone: "success" } },
        ],
      },
      foot: "プランの上限 5 体",
    },
    {
      id: "org",
      icon: "org",
      title: "組織",
      count: "4 人と 3 体",
      href: "/members",
      viz: {
        kind: "pairs",
        rows: [
          { k: "代表", v: "高本 聖斗" },
          { k: "メンバー", v: "田中 美咲 · 佐藤 花子 · 鈴木 一郎（招待中）" },
          { k: "AI社員", v: "営業社員 · 経理社員 · CS社員" },
        ],
      },
      foot: "層：会社 › グループ › 個人（この会社の呼び方）",
    },
    {
      id: "rule",
      icon: "rule",
      title: "ルール",
      count: "8 件",
      href: "/policies",
      viz: {
        kind: "items",
        rows: [
          { title: "銀行はブラウザで触らない", badge: { label: "運営", tone: "danger" } },
          { title: "外に出るものは承認が要る", badge: { label: "会社", tone: "warning" } },
          { title: "初回は値引きしない", badge: { label: "個人", tone: "neutral" } },
        ],
      },
      foot: "運営 4（変えられない）· 会社 3 · 個人 1",
    },
    {
      id: "memory",
      icon: "memory",
      title: "記憶とナレッジ",
      count: "14 件",
      href: "/ai/talk",
      viz: {
        kind: "pairs",
        rows: [
          { k: "会社", v: "4 件" },
          { k: "グループ", v: "3 件" },
          { k: "個人", v: "3 件" },
          { k: "AI社員", v: "2 件" },
          { k: "確認待ち", v: "2 件" },
        ],
      },
      changed: "第 4 版で ＋2",
      foot: "京蟻は税込を先に · 請求書は内訳の行を付ける",
    },
  ],
  versions: [
    { id: "v4", version: "第 4 版", at: "12/10", what: "担当業務の条件 · 記憶 2 件", by: "高本AI（承認済み）" },
    { id: "v3", version: "第 3 版", at: "12/8", what: "目標「今期の売上」を改訂", by: "高本 聖斗" },
    { id: "v2", version: "第 2 版", at: "12/5", what: "AI社員 3 体を確定", by: "高本 聖斗" },
    { id: "v1", version: "第 1 版", at: "12/4", what: "はじめの形（高本AIのたたき台）", by: "高本AI → 高本 聖斗" },
  ],
  templates: [
    {
      id: "t1",
      name: "受託開発（一人社長）",
      source: "運営が配った",
      body: "目標 2 階層 · 台帳 3 · AI社員 3",
      act: "base",
    },
    { id: "t2", name: "自社のいまの定義", source: "会社で作った", body: "第 4 版の写し", act: "save" },
  ],
  templateNote:
    "テンプレは勝手には共有されません。運営が配ったもの・会社で作ったもの・自分で公開したものだけです。業種ごとの別の製品は作りません。定義の写しが違うだけです。",
};

/** 層が無い会社（会社 → あなた → AI社員 の 3 段だけ） */
export const MODEL_SOLO: CompanyModelViewProps = {
  ...MODEL,
  core: { ...MODEL.core, version: "会社モデル · 第 4 版 · 層が無い会社（会社 → あなた → AI社員 の 3 段）" },
  solo: {
    top: { id: "company", title: "会社（あなた）", note: "受注 10 件／四半期 · 売上 3,000 万円" },
    nodes: [
      { id: "me", title: "あなた", note: "受注 6 件 · 提案 · 制作" },
      { id: "sales", title: "営業社員", note: "新規リード 40 件 · 発注ナビ" },
      { id: "acct", title: "経理社員", note: "請求の当日発行 100%" },
      { id: "cs", title: "CS社員", note: "一次返信 24 時間以内" },
    ],
    note: "人を招くと「層」が増え、目標は層ごとに配れるようになります。",
    editHref: "/goals/g-orders/edit",
  },
};
