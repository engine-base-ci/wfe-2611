// 開示資料（K-2010）の仮の値。顧客は ENGINE BASE・見ている人は 高本 聖斗（R2）。
//   版と日付は「できること・できないこと」（features/V2/security-brief/sample.ts）と合わせる：第 7 版・2026/12/16
import type { DisclosureViewProps } from "./views";

export const DISCLOSURE: DisclosureViewProps = {
  lead: "第 7 版 ・ 2026/12/16 に作成 ・ 製品の定義から自動で作っています（人が書いたのは DPA の雛形だけ）",
  docs: [
    {
      kind: "operations",
      title: "できる操作の完全な列挙",
      note: "操作 87 件を 8 つの出口ごとに。ここに無いことはできません",
      badge: { tone: "neutral", label: "第 7 版" },
      screen: { href: "/security", label: "画面で見る" },
    },
    {
      kind: "data",
      title: "送るもの／送らないもの",
      note: "外に出るデータの決まりから。資格情報の値・ブラウザの画面は送らない",
      badge: { tone: "neutral", label: "第 7 版" },
      screen: { href: "/security", label: "画面で見る" },
    },
    {
      kind: "subprocessors",
      title: "サブプロセッサ一覧",
      note: "Supabase（東京）・Railway・Vercel・Anthropic／OpenAI／Google（経路を選んだとき）・Stripe・Resend",
      badge: { tone: "warning", label: "変更あり 12/16" },
    },
    {
      kind: "dpa",
      title: "DPA（データ処理契約）",
      note: "雛形 第 2 版（法務確認 11/30）。締結は問い合わせから",
      badge: { tone: "neutral", label: "雛形" },
      screen: { href: "/inquiry", label: "問い合わせる" },
    },
    {
      kind: "uninstall",
      title: "アンインストールの検証結果",
      note: "Bridge 第 5 版 ・ 残留物ゼロ（macOS 14／Windows 11）・ 2026/11/18",
      badge: { tone: "success", label: "通った" },
    },
    {
      kind: "audit-log",
      title: "監査ログの保持と出し方",
      note: "7 年保持。持ち出しから自分で出せる",
      badge: { tone: "neutral", label: "第 7 版" },
      screen: { href: "/export", label: "持ち出しを開く" },
    },
  ],
  versions: [
    {
      version: "第 7 版",
      at: "12/16",
      change: "サブプロセッサに Stripe を追加（カードでの支払い）",
      notice: "12/16 送付",
    },
    { version: "第 6 版", at: "12/10", change: "できる操作に「覚えた操作の再生」を追加", notice: "12/10 送付" },
    {
      version: "第 5 版",
      at: "11/20",
      change: "アンインストールの検証を Bridge 第 5 版で更新",
      notice: "11/20 送付",
    },
  ],
  noticesHref: "/notices",
};

export const DISCLOSURE_PDF_ERROR: NonNullable<DisclosureViewProps["pdfError"]> = {
  title: "PDF を作れませんでした",
  body: "保存先が応答しません。もう一度押すか、しばらくしてから試してください。画面の内容は最新の版です。",
};
