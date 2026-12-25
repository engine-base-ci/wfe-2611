// 今日 /today の仮の値（K-2001）。顧客は ENGINE BASE・見ている人は 高本 聖斗（営業）・今日は 9月9日（水）。
//   タスクの行はタスクの画面の仮の値をそのまま使う（数のつじつま：今日やる分 3 件・見込み 1h35・会議 2h00・使える 4h00）
import { AI_NAME, DETAIL_TASK, DONE_ROWS, G_AI, REPAIR_HREF, TODAY_ROWS } from "@/features/V2/tasks/sample";
import type { ActData, TaskDetailData, TaskRowData } from "@/features/V2/tasks/views";
import type {
  HandoverNoteData,
  TodayDigestViewProps,
  TodayMemberViewProps,
  TodayStoppedViewProps,
  TodayViewProps,
} from "./views";

const DATE = "9月9日（水）";

const HANDOVER: HandoverNoteData = {
  at: "9/9（水）7:30",
  text: "おはようございます。夜のうちに AI社員 3 体が動きました。まずセイコー様です。山田様への追いメールが承認待ちで、先方の検討期限が明後日なので、今日中に押してもらえると間に合います。京蟻の請求書は税込の表示になっていなかったので、私が差し戻して直させました。今は問題ありません。今週の成約はあと 1 件で目標です。今日やる分は 3 件・見込み 1 時間 35 分。会議が 2 時間あるので、13 時から 15 時が空きます。",
  links: [{ label: "AI社員の動きを見る", href: "/ai" }],
};

/** 押してほしいもの（承認待ち 3 件）。1 件目を右に開いている */
const APPROVAL_ROWS: readonly TaskRowData[] = [
  {
    id: "w1",
    title: "セイコー 山田様へ 追いメール",
    level: "single",
    owner: "AI営業社員",
    tag: { label: "高本AI確認済み", tone: "ai" },
    due: "先方の期限 明後日",
    selected: true,
  },
  {
    id: "w2",
    title: "京蟻 請求書 1,826,000円（税込）",
    level: "single",
    owner: "AI経理社員",
    tag: { label: "高本AI確認済み", tone: "ai" },
    due: "待ち 14 時間",
  },
  {
    id: "w3",
    title: "X 週次の実績投稿",
    level: "single",
    owner: "AI営業社員",
    tag: { label: "高本AI確認済み", tone: "ai" },
    due: "待ち 1 日",
  },
];

const DETAIL_APPROVAL: TaskDetailData = {
  kicker: "承認待ち · メール送信 · 高本AI確認済み",
  title: "セイコー 山田様へ 追いメール",
  body: "山田様\n\n先日はお時間をいただきありがとうございました。\nご提案した画像編集SaaSについて、もしお時間があればご検討状況をお聞かせください。\nご不明な点や追加でご説明が必要な点があれば、いつでもお声がけください。\n\n高本",
  aiNote:
    "前回のやり取りで山田様はメールを好まれていたので、電話ではなくメールにしました。文面はあなたの過去の追いメール 3 通の書き方に寄せています。金額や期日には触れていません。",
  facts: [
    { k: "宛先", v: "山田 様（セイコー）" },
    { k: "件名", v: "ご提案の件（食品パッケージ画像編集SaaS）" },
    { k: "作った人", v: "AI営業社員" },
    { k: "経路", v: "Google Workspace" },
    { k: "期限", v: "先方の検討期限 9/11" },
  ],
  acts: [
    { label: "承認して送る", variant: "primary" },
    { label: "直してから送る", variant: "outlined" },
    { label: "止める（AI社員に戻す）", variant: "ghost" },
    { label: "誰が何をしたか", variant: "ghost", href: "/ai" },
  ],
  now: "あなた · 承認待ち",
  log: [
    { at: "06:20", who: "AI営業社員", what: "下書き" },
    { at: "06:31", who: "高本AI", what: "差し戻し：柔らかく" },
    { at: "06:35", who: "AI営業社員", what: "直した" },
    { at: "06:36", who: "高本AI", what: "一次確認 OK" },
    { at: "06:36", who: "あなた", what: "承認待ち" },
  ],
};

const DIGEST = { text: "溜まっている分：2 日分・会話 7（記憶に使わない会話は読みません）" };

/** いつもの形：今日を確定した後の日中 */
export const TODAY: TodayViewProps = {
  date: DATE,
  aiName: AI_NAME,
  mode: "day",
  handover: HANDOVER,
  digest: DIGEST,
  plan: "朝の計画 7:42 に確定（候補 5 → 3）",
  groups: [
    {
      key: "wait",
      title: "押してほしいもの",
      count: 3,
      rows: APPROVAL_ROWS,
      link: { label: "承認待ちへ", href: "/approvals" },
    },
    { key: "today", title: "今日やる分", count: 3, rows: TODAY_ROWS.map((r) => ({ ...r, selected: false })) },
    G_AI,
    { key: "done", title: "終わった", count: 1, rows: DONE_ROWS },
  ],
  detail: DETAIL_APPROVAL,
  evening: { at: "18:00", text: "高本AIが残りの振り分け案（消す／明日へ／引き継いでもらう）を出します。" },
};

const PICKED = { label: "今日の分", tone: "progress" } as const;
const CANDIDATES: readonly TaskRowData[] = [
  ...TODAY_ROWS.map((r) => (r.level === "child" ? r : { ...r, tag: PICKED })),
  { id: "n1", title: "SOICO 概算見積を出す", level: "single", due: "9/11", time: "1h30" },
  {
    id: "n2",
    title: "◇◇様 前回提案の再打診",
    level: "single",
    tag: { label: "行き先がない", tone: "danger" },
    due: "9/4",
    time: "20分",
  },
];

/** 朝：候補から今日やる分を決める */
export const TODAY_MORNING: TodayViewProps = {
  date: DATE,
  aiName: AI_NAME,
  mode: "morning",
  handover: HANDOVER,
  capacity: {
    stats: [
      { label: "見込み", value: "1h35" },
      { label: "使える時間", value: "4h00" },
      { label: "会議", value: "2h00" },
    ],
    note: "見込みの合計が使える時間を超えると赤になります。超えたままでも確定できますが、高本AIが「明日へ」の候補を出します。勝手には詰めません。",
    ai: "まだ 2 時間 25 分 空いています。",
  },
  groups: [{ key: "cand", title: "高本AIの候補", count: 5, rows: CANDIDATES }],
  detail: {
    ...DETAIL_TASK,
    kicker: "タスク · 今日の候補",
    acts: [
      { label: "今日に入れる", variant: "outlined" },
      { label: "明日へ", variant: "ghost" },
      { label: "今日はやらない", variant: "ghost" },
    ],
    log: [{ at: "07:30", who: "高本AI", what: "今日の候補に入れた" }],
    now: "あなた · 今日を確定する",
  },
};

const LEFT: readonly TaskRowData[] = TODAY_ROWS.map((r) => {
  if (r.id === "t1" || r.id === "t2") return { ...r, tag: { label: "案：明日へ", tone: "ai" as const } };
  if (r.id === "t3") return { ...r, tag: { label: "案：AI事務社員に引き継ぐ", tone: "ai" as const } };
  return r;
});

/** 夕方：残りを 消す／明日へ／引き継いでもらう */
export const TODAY_EVENING: TodayViewProps = {
  date: DATE,
  aiName: AI_NAME,
  mode: "evening",
  handover: {
    at: "9/9（水）18:00",
    text: "残った 3 件の振り分け案です。セイコー様と京蟻は明日へ、ScoliVio の段取り確認は AI事務社員に引き継ぐのがよさそうです。実時間は目標の実コストに積みます。",
    links: [],
  },
  summary: "今日終えたのは 2 件 · 実時間 21 分（見込み 25 分）。明日の候補は朝に出し直します。",
  groups: [{ key: "left", title: "残ったもの", count: 3, rows: LEFT }],
  detail: {
    ...DETAIL_TASK,
    kicker: "タスク · 残った",
    acts: [
      { label: "明日へ", variant: "outlined" },
      { label: "引き継いでもらう", variant: "outlined" },
      { label: "消す", variant: "ghost" },
    ],
  },
};

const FIX_OR_DROP: readonly ActData[] = [
  { label: "直す", variant: "ghost" },
  { label: "消す", variant: "ghost" },
];
const RAISE: readonly ActData[] = [
  { label: "上げ先を変える", variant: "ghost" },
  { label: "送る", variant: "outlined" },
];

export const TODAY_DIGEST: TodayDigestViewProps = {
  date: DATE,
  range: "9/8〜9/9 · 会話 7 · 承認・差し戻し 5 · 7:48 にまとめた（あなたの PC で読みました）",
  groups: [
    {
      key: "learned",
      title: "覚えた（あなたの記憶）",
      items: [
        {
          id: "l1",
          title: "京蟻の窓口は経理の鈴木さん",
          note: "好み・やり方 · セイコー 着手金の請求書 から",
          acts: FIX_OR_DROP,
        },
        {
          id: "l2",
          title: "請求書は税込を先に書く",
          note: "OK をもらった実例 · 差し戻し 1 件から",
          acts: FIX_OR_DROP,
        },
        {
          id: "l3",
          title: "追いは相手の検討期限の前日に",
          note: "決まり · 今月の受注の見込み から",
          acts: FIX_OR_DROP,
        },
      ],
    },
    {
      key: "merged",
      title: "まとめた（前と後を残しています）",
      items: [
        {
          id: "m1",
          title: "単価の記憶を 1 つにまとめた",
          note: "前：エンジニア 1 人日 55,000 円（8 月）／後：エンジニア 1 人日 60,000 円（9 月から）",
          acts: [{ label: "戻す", variant: "ghost" }],
        },
      ],
    },
    {
      key: "raise",
      title: "上のグループに上げる候補（送るまで上がりません）",
      items: [
        {
          id: "r1",
          title: "着手金は契約時に 3 割",
          note: "上げ先 会社全体 · 確かめる人：代表（高本）",
          acts: RAISE,
        },
        {
          id: "r2",
          title: "請求書の宛名は「御中」",
          note: "上げ先 経理 · 確かめる人：マネージャーがいないので 1 つ上の 会社全体 へ",
          acts: RAISE,
        },
      ],
    },
    {
      key: "dropped",
      title: "捨てた（今回だけの話）",
      items: [
        {
          id: "x1",
          title: "明日の 10 時に電話する",
          note: "予定なのでタスクにしました",
          acts: [{ label: "拾い直す", variant: "ghost" }],
        },
        {
          id: "x2",
          title: "京蟻の山田さんが休暇中",
          note: "来週には変わる話",
          acts: [{ label: "拾い直す", variant: "ghost" }],
        },
      ],
    },
    {
      key: "upper",
      title: "上のグループで変わったこと",
      items: [
        {
          id: "u1",
          title: "会社全体：値引きはマネージャーの承認が要る（決まり）",
          note: "あなたの記憶「初回は紹介でも値引きしない」とはぶつかりません。決まりは上のグループほど強く、あなたの記憶より優先されます",
          acts: [{ label: "見る", variant: "ghost", href: "/ai/talk" }],
        },
      ],
    },
  ],
};

export const TODAY_MEMBER: TodayMemberViewProps = {
  date: DATE,
  aiName: "佐藤AI",
  handover: {
    at: "9/9（水）7:30",
    text: "佐藤さんの担当は 3 件で、1 件は終わっています。京蟻のガチャ演出が今日期限なので、先に片づけてもらえると助かります。承認待ちが 1 件（あなた宛てのメールの下書き）あります。",
    links: [{ label: "承認待ちを見る（1）", href: "/approvals" }],
  },
  digest: { text: "溜まっている分：1 日分・会話 2（記憶に使わない会話は読みません）" },
  mine: { value: "3 件", note: "今週 配られた分 5件 のうち 2件 完了" },
  todos: [
    { id: "j1", title: "京蟻 ガチャ演出の実装", deal: "京蟻 オンラインガチャ · 制作中", due: "今日" },
    { id: "j2", title: "セイコー 提案書の図を直す", deal: "セイコー · 提案", due: "9/17" },
  ],
  waits: [{ id: "q1", kind: "メール", title: "セイコー 提案書の送付文", wait: "3時間" }],
};

export const TODAY_VIEWER_TEXT = "共有された案件の予定だけが見えます。聞きたいことは自分のAI（鈴木AI）へどうぞ。";

export const TODAY_SETUP_BODY =
  "PC をつないで、自分のAIと話して、たたき台を作るところからです。10 分ほどで終わります。";

export const TODAY_STOPPED: TodayStoppedViewProps = {
  date: DATE,
  aiName: AI_NAME,
  reason:
    "止めた理由：発注ナビの画面が変わり、AI営業社員の覚えた操作が途中で止まりました。覚え直させれば再開できます。それまで他の AI社員は動いています。",
  repairHref: REPAIR_HREF,
  left: "残り 3",
  rows: TODAY_ROWS.map((r) => ({ ...r, selected: false })),
};
