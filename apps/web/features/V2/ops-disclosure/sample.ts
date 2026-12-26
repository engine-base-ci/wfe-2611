// 運営：開示資料の仮の値（K-2012）。つじつま：版 3 つ（下書き 1・公開中 1・前の版 1）・サブプロセッサ 6 行・DPA の締結 3 社
import type { DisclosureVersionRow, OpsDisclosureViewProps } from "./views";

const LIVE: DisclosureVersionRow = {
  version: "第 7 版",
  generatedAt: "12/16",
  changed: "サブプロセッサに Stripe を追加",
  noticedAt: "12/16 送付",
  status: "live",
};
const OLD: DisclosureVersionRow = {
  version: "第 6 版",
  generatedAt: "12/10",
  changed: "覚えた操作の再生を追加",
  noticedAt: "12/10 送付",
  status: "old",
};

export const OPS_DISCLOSURE: OpsDisclosureViewProps = {
  hasDiff: true,
  flow: [
    { at: "12/26 11:40", who: "自動", what: "設計から第 8 版を作った" },
    { at: "いま", who: "運営", what: "中身を見て出す", mark: "now" },
    { at: "出した時", who: "自動", what: "全社にお知らせを送る", mark: "wait" },
  ],
  versions: [
    {
      version: "第 8 版",
      generatedAt: "12/26 11:40",
      changed: "できる操作に決済 2 件を追加",
      noticedAt: null,
      status: "draft",
    },
    LIVE,
    OLD,
  ],
  dpa: { version: "第 2 版", checked: "2026/11/30 法務確認・個人情報保護法の委託の位置づけを整理", signed: 3 },
  subprocessors: [
    {
      id: "supabase",
      name: "Supabase",
      purpose: "DB・認証・ストレージ",
      place: "東京",
      data: "会社モデル・台帳・証跡（暗号化）",
      since: "2026/7/1",
      noticed: "済",
    },
    {
      id: "railway",
      name: "Railway",
      purpose: "サーバーでの実行",
      place: "東京",
      data: "実行中の一時データ",
      since: "2026/7/1",
      noticed: "済",
    },
    {
      id: "vercel",
      name: "Vercel",
      purpose: "画面の配信",
      place: "東京",
      data: "画面の静的ファイル",
      since: "2026/7/1",
      noticed: "済",
    },
    {
      id: "llm",
      name: "Anthropic／OpenAI／Google",
      purpose: "運営のキーで動かす AI",
      place: "米国",
      data: "会話の断片（名前や番号は送らない）",
      since: "2027/1/15",
      noticed: "12/16 通知",
    },
    {
      id: "stripe",
      name: "Stripe",
      purpose: "カード決済",
      place: "米国",
      data: "請求先・カードの参照（番号は Stripe）",
      since: "2027/1/15",
      noticed: "12/16 通知",
    },
    {
      id: "resend",
      name: "Resend",
      purpose: "メールの送出",
      place: "米国",
      data: "メールアドレス・件名",
      since: "2026/7/1",
      noticed: "済",
    },
  ],
};

/** 差分が無い（下書きが無い・新しい版を出せない） */
export const OPS_DISCLOSURE_NO_DIFF: OpsDisclosureViewProps = {
  ...OPS_DISCLOSURE,
  hasDiff: false,
  flow: [
    { at: "12/16", who: "自動", what: "設計から第 7 版を作った" },
    { at: "12/16", who: "運営", what: "第 7 版を出した" },
    { at: "12/16", who: "自動", what: "全社にお知らせを送った" },
  ],
  versions: [LIVE, OLD],
};

/** まだ何も無い（最初の版を出す前） */
export const OPS_DISCLOSURE_EMPTY: OpsDisclosureViewProps = {
  hasDiff: true,
  versions: [],
  dpa: null,
  subprocessors: [],
};
