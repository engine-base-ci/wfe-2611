// ゴールの木の仮の値（K-2002）。目標 /goals・自分の目標 /my-progress・ふりかえり /review・仮説と施策 /hypotheses が同じ 1 本の木を使う。
//   顧客は ENGINE BASE・見ている人は 高本 聖斗（営業のマネージャー）。今期 2026 年 7〜9月・9/10 時点。
//   木：会社の目標 → グループ → 個人 → 月 → 課題（そのために何が要るか）→ 仮説 → 施策 → タスク。個人の下には AI社員への配分も並ぶ。
//   数のつじつま：受注 10 件＝高本 7 ＋ 田中 3。実績 4 件＝高本 3 ＋ 田中 1。
//     高本の月：7月 2/2・8月 1/2（未達 1）・9月 0/3（＋繰り越し 1＝あと 4 件）。会社の月：7月 2/3・8月 1/3・9月 1/4。
//     売上 1,200 万円（受注 × 平均単価 120 万円）・実績 833 万円。納期遵守 95% → 97%。
import type { NodeAct, NodeDetail, NodeOwner, TreeNode } from "./tree";

export const AI_NAME = "高本AI";
export const PERIOD = "今期 2026 年 7〜9月 · 9/10 時点";

export const CO: NodeOwner = { id: "co", name: "ENGINE BASE" };
export const EG: NodeOwner = { id: "eg", name: "営業" };
export const JD: NodeOwner = { id: "jd", name: "受託開発" };
export const KR: NodeOwner = { id: "kr", name: "経理" };
export const TAKA: NodeOwner = { id: "taka", name: "高本 聖斗" };
export const TANAKA: NodeOwner = { id: "tanaka", name: "田中 美咲" };
export const SATO: NodeOwner = { id: "sato", name: "佐藤 花子" };
export const SUZUKI: NodeOwner = { id: "suzuki", name: "鈴木 一郎" };
export const AI_SALES: NodeOwner = { id: "ai-sales", name: "AI営業社員", ai: true };
const AI_SUPPORT: NodeOwner = { id: "ai-support", name: "AIサポート社員", ai: true };
const AI_ACCOUNT: NodeOwner = { id: "ai-account", name: "AI経理社員", ai: true };

const LATE = { label: "遅れ", tone: "danger" } as const;
const WATCH = { label: "注意", tone: "warning" } as const;
const ON_TRACK = { label: "順調", tone: "success" } as const;
const MET = { label: "達成", tone: "success" } as const;
const MISSED = { label: "未達", tone: "danger" } as const;

/** 1 本の木（上から順。親の後に子） */
export const TREE: readonly TreeNode[] = [
  // ---- 受注 ----
  {
    id: "co-orders",
    parentId: null,
    kind: "goal",
    layer: "会社",
    title: "受注 10 件（7〜9月）",
    owner: CO,
    status: LATE,
    due: "9/30",
    target: "10 件",
    actual: "4 件",
    pct: 40,
    tone: "danger",
  },
  {
    id: "eg-orders",
    parentId: "co-orders",
    kind: "goal",
    layer: "グループ",
    title: "営業：受注 10 件",
    owner: EG,
    status: LATE,
    due: "9/30",
    target: "10 件",
    actual: "4 件",
    pct: 40,
    tone: "danger",
  },
  {
    id: "me-orders",
    parentId: "eg-orders",
    kind: "goal",
    layer: "個人",
    title: "受注 7 件",
    owner: TAKA,
    mine: true,
    status: LATE,
    due: "9/30",
    target: "7 件",
    actual: "3 件",
    pct: 43,
    tone: "danger",
  },
  {
    id: "me-07",
    parentId: "me-orders",
    kind: "goal",
    layer: "7月",
    title: "7月のゴール：受注 2 件",
    owner: TAKA,
    mine: true,
    status: MET,
    target: "2 件",
    actual: "2 件",
    pct: 100,
    tone: "success",
  },
  {
    id: "me-08",
    parentId: "me-orders",
    kind: "goal",
    layer: "8月",
    title: "8月のゴール：受注 2 件",
    owner: TAKA,
    mine: true,
    status: MISSED,
    target: "2 件",
    actual: "1 件",
    pct: 50,
    tone: "danger",
  },
  {
    id: "me-09",
    parentId: "me-orders",
    kind: "goal",
    layer: "9月",
    title: "9月のゴール：受注 3 件（＋繰り越し 1 件）",
    owner: TAKA,
    mine: true,
    status: LATE,
    due: "今月",
    target: "4 件",
    actual: "0 件",
    pct: 0,
    tone: "danger",
  },
  {
    id: "need-navi",
    parentId: "me-09",
    kind: "need",
    layer: "課題",
    title: "発注ナビ経由の成約率を 0% から上げる",
    owner: TAKA,
    mine: true,
    count: "仮説 1",
  },
  {
    id: "hyp-narrow",
    parentId: "need-navi",
    kind: "hypothesis",
    layer: "仮説",
    title: "発注ナビは数ではなく絞る",
    owner: TAKA,
    mine: true,
    status: { label: "候補", tone: "neutral" },
    due: "判定 10/31",
    count: "0% → 5%",
  },
  {
    id: "ms-narrow",
    parentId: "hyp-narrow",
    kind: "measure",
    layer: "施策",
    title: "取り込み条件を「100 万円以上・Web／アプリ」にする",
    owner: AI_SALES,
    mine: true,
    count: "予算 0 円",
  },
  {
    id: "task-approach",
    parentId: "ms-narrow",
    kind: "task",
    layer: "タスク",
    title: "絞った条件で 20 件アプローチする",
    owner: AI_SALES,
    mine: true,
    due: "9/30",
    count: "0/20",
  },
  {
    id: "need-proposal",
    parentId: "me-09",
    kind: "need",
    layer: "課題",
    title: "提案からの成約率を 33% から上げる",
    owner: TAKA,
    mine: true,
    count: "仮説 1",
  },
  {
    id: "hyp-proposal",
    parentId: "need-proposal",
    kind: "hypothesis",
    layer: "仮説",
    title: "提案書の構成を変える（結論を先に）",
    owner: TAKA,
    mine: true,
    status: { label: "試している", tone: "progress" },
    due: "判定 9/30",
    count: "33% → 40%",
  },
  {
    id: "ms-proposal",
    parentId: "hyp-proposal",
    kind: "measure",
    layer: "施策",
    title: "新しいテンプレートで提案 3 件",
    owner: TAKA,
    mine: true,
    count: "予算 5 万円",
  },
  {
    id: "task-seiko",
    parentId: "ms-proposal",
    kind: "task",
    layer: "タスク",
    title: "セイコー様へ提案の一次返信を取りに行く",
    owner: TAKA,
    mine: true,
    due: "今日",
  },
  {
    id: "task-keigi",
    parentId: "ms-proposal",
    kind: "task",
    layer: "タスク",
    title: "京蟻 契約書案を送る",
    owner: TAKA,
    mine: true,
    due: "明日",
  },
  {
    id: "task-scolivio",
    parentId: "me-09",
    kind: "task",
    layer: "タスク",
    title: "ScoliVio 会津データ受領の段取り確認",
    owner: TAKA,
    mine: true,
    due: "9/11",
  },
  {
    id: "ai-leads",
    parentId: "me-orders",
    kind: "goal",
    layer: "AI社員",
    title: "新規リード 60 件／月",
    owner: AI_SALES,
    mine: true,
    status: WATCH,
    due: "今月",
    target: "60 件",
    actual: "41 件",
    pct: 68,
    tone: "warning",
  },
  {
    id: "tanaka-orders",
    parentId: "eg-orders",
    kind: "goal",
    layer: "個人",
    title: "受注 3 件",
    owner: TANAKA,
    status: LATE,
    due: "9/30",
    target: "3 件",
    actual: "1 件",
    pct: 33,
    tone: "danger",
  },
  // ---- 売上 ----
  {
    id: "co-sales",
    parentId: null,
    kind: "goal",
    layer: "会社",
    title: "売上 1,200 万円（7〜9月）",
    owner: CO,
    status: WATCH,
    due: "9/30",
    target: "1,200 万円",
    actual: "833 万円",
    pct: 69,
    tone: "warning",
  },
  {
    id: "need-repeat",
    parentId: "co-sales",
    kind: "need",
    layer: "課題",
    title: "既存のお客さまからの追加受注を増やす",
    owner: TAKA,
    mine: true,
    count: "仮説 2",
  },
  {
    id: "hyp-mail",
    parentId: "need-repeat",
    kind: "hypothesis",
    layer: "仮説",
    title: "納品先への近況メールを定期にする",
    owner: TAKA,
    mine: true,
    status: { label: "候補", tone: "neutral" },
    due: "判定 12/31",
    count: "106 万円 → 240 万円",
  },
  {
    id: "ms-mail",
    parentId: "hyp-mail",
    kind: "measure",
    layer: "施策",
    title: "納品 3 か月後の全件に近況メールの下書きを配る",
    owner: AI_SUPPORT,
    mine: true,
    count: "予算 2 万円",
  },
  {
    id: "hyp-repeat",
    parentId: "need-repeat",
    kind: "hypothesis",
    layer: "仮説",
    title: "既存客のリピートは近況メールで増える",
    owner: TAKA,
    mine: true,
    status: { label: "効いた", tone: "success" },
    due: "判定済 6/30",
    count: "1 件 → 2 件",
  },
  // ---- 納期遵守 ----
  {
    id: "co-delivery",
    parentId: null,
    kind: "goal",
    layer: "会社",
    title: "納期遵守 95%",
    owner: CO,
    status: ON_TRACK,
    due: "9/30",
    target: "95%",
    actual: "97%",
    pct: 102,
    tone: "success",
  },
  {
    id: "jd-delivery",
    parentId: "co-delivery",
    kind: "goal",
    layer: "グループ",
    title: "受託開発：納期遵守 95%",
    owner: JD,
    status: ON_TRACK,
    due: "9/30",
    target: "95%",
    actual: "97%",
    pct: 102,
    tone: "success",
  },
  {
    id: "sato-delivery",
    parentId: "jd-delivery",
    kind: "goal",
    layer: "個人",
    title: "納期遵守 100%",
    owner: SATO,
    status: ON_TRACK,
    due: "9/30",
    target: "100%",
    actual: "100%",
    pct: 100,
    tone: "success",
  },
  {
    id: "suzuki-delivery",
    parentId: "jd-delivery",
    kind: "goal",
    layer: "個人",
    title: "納期遵守 95%",
    owner: SUZUKI,
    status: WATCH,
    due: "9/30",
    target: "95%",
    actual: "94%",
    pct: 99,
    tone: "warning",
  },
  // ---- 請求 ----
  {
    id: "kr-invoice",
    parentId: null,
    kind: "goal",
    layer: "グループ",
    title: "経理：請求の当日発行 100%",
    owner: KR,
    status: ON_TRACK,
    due: "毎月",
    target: "100%",
    actual: "100%",
    pct: 100,
    tone: "success",
  },
  {
    id: "ai-invoice",
    parentId: "kr-invoice",
    kind: "goal",
    layer: "AI社員",
    title: "請求の当日発行 100%",
    owner: AI_ACCOUNT,
    status: ON_TRACK,
    due: "毎月",
    target: "100%",
    actual: "100%",
    pct: 100,
    tone: "success",
  },
  // ---- 自主目標（上と関係なく本人が決めた） ----
  {
    id: "own-quality",
    parentId: null,
    kind: "goal",
    layer: "自主目標",
    title: "提案書の質を上げる（レビュー指摘 3 件以下）",
    owner: TAKA,
    mine: true,
    status: WATCH,
    target: "3 件以下",
    actual: "5 件",
    pct: 60,
    tone: "warning",
  },
  {
    id: "own-overtime",
    parentId: null,
    kind: "goal",
    layer: "自主目標",
    title: "残業を月 5 時間減らす",
    owner: TAKA,
    mine: true,
    status: WATCH,
    target: "−5 時間",
    actual: "−3 時間",
    pct: 60,
    tone: "warning",
  },
];

const GOAL_ACTS = (id: string): readonly NodeAct[] => [
  { label: "直す", href: `/goals/${id}/edit` },
  { label: "配る", href: `/goals/${id}/allocation` },
  { label: "自分のAIに聞く", href: "/ai/talk", variant: "ghost" },
];
const LOCKED = "見るだけです（配った人が直します）。";

/** 右の面の中身（行の id ごと） */
export const DETAILS: Readonly<Record<string, NodeDetail>> = {
  "co-orders": {
    why: "今期の売上 1,200 万円は、平均単価 120 万円の受注 10 件で作ります。件数が届かなければ売上も届きません。",
    progress: { label: "4 件 ／ 10 件", value: 40, text: "40%", tone: "danger" },
    facts: [
      { k: "残り", v: "6 件（残り 20 日）" },
      { k: "このペースの着地", v: "8 件（あと 2 件足りない）" },
      { k: "積み上げ方", v: "変換して足す（× 平均単価 120 万円 → 売上）" },
      { k: "見せる相手", v: "経営層だけ" },
      { k: "未配分", v: "なし（営業に 10 件）" },
      { k: "紐づくもの", v: "グループ 1 · 課題 2 · 仮説 2 · 施策 2 · タスク 3" },
    ],
    memo: "7月は 2 件、8月は 1 件で、未達の 3 件を 9月に上乗せしています。",
    acts: GOAL_ACTS("co-orders"),
  },
  "eg-orders": {
    why: "会社の受注 10 件を、営業グループがそのまま受け持ちます。",
    progress: { label: "4 件 ／ 10 件", value: 40, text: "40%", tone: "danger" },
    facts: [
      { k: "残り", v: "6 件" },
      { k: "積み上げ方", v: "そのまま足す（高本 3 ＋ 田中 1）" },
      { k: "見せる相手", v: "グループの全員" },
      { k: "未配分", v: "なし（高本 7 ＋ 田中 3）" },
      { k: "紐づくもの", v: "個人 2 · 施策 2 · タスク 3 · AI社員 1" },
    ],
    acts: GOAL_ACTS("eg-orders"),
  },
  "me-orders": {
    why: "営業の受注 10 件のうち、あなたの分は 7 件です。新規は発注ナビと紹介、既存は追加受注で作ります。",
    progress: { label: "3 件 ／ 7 件", value: 43, text: "43%", tone: "danger" },
    facts: [
      { k: "残り", v: "4 件（9月のゴール）" },
      { k: "このペースの着地", v: "4 件" },
      { k: "積み上げ方", v: "そのまま足す" },
      { k: "見せる相手", v: "本人と上のグループ" },
      { k: "未配分", v: "なし" },
      { k: "紐づくもの", v: "月のゴール 3 · 課題 2 · 施策 2 · タスク 3 · AI社員 1" },
    ],
    todosTitle: "今月やること",
    todos: [
      { id: "t1", title: "セイコー様へ提案の一次返信を取りに行く", done: false, note: "今日" },
      { id: "t2", title: "京蟻 契約書案を送る", done: false, note: "明日" },
      { id: "t3", title: "ScoliVio 会津データ受領の段取り確認", done: false, note: "9/11" },
      { id: "t5", title: "発注ナビの取り込み条件を承認する", done: false, note: "承認待ち" },
      { id: "t4", title: "新しいテンプレートで 3 件提案する", done: true, note: "8/1〜 · 済" },
    ],
    memo: "ここはあなたの分なので、本人が直接直せます（すぐ反映・承認なし）。",
    acts: GOAL_ACTS("me-orders"),
  },
  "me-07": {
    progress: { label: "2 件 ／ 2 件", value: 100, text: "100%", tone: "success" },
    facts: [
      { k: "結果", v: "達成（紹介 1 件・既存の追加 1 件）" },
      { k: "繰り越し", v: "なし" },
    ],
  },
  "me-08": {
    progress: { label: "1 件 ／ 2 件", value: 50, text: "50%", tone: "danger" },
    facts: [
      { k: "結果", v: "未達（発注ナビ経由の提案 4 件が成約 0）" },
      { k: "繰り越し", v: "1 件を 9月に上乗せ" },
    ],
    acts: [{ label: "8月のふりかえりを読む", href: "/review" }],
  },
  "me-09": {
    why: "9月の 3 件に、8月の未達 1 件を上乗せして 4 件。届けば今期の 7 件に届きます。",
    progress: { label: "0 件 ／ 4 件", value: 0, text: "0%", tone: "danger" },
    facts: [
      { k: "残り", v: "4 件（残り 20 日）" },
      { k: "いま動いている案件", v: "セイコー様（提案中）· 京蟻（契約書）" },
      { k: "紐づくもの", v: "課題 2 · 仮説 2 · 施策 2 · タスク 3" },
    ],
    todosTitle: "今月やること",
    todos: [
      { id: "t1", title: "セイコー様へ提案の一次返信を取りに行く", done: false, note: "今日" },
      { id: "t2", title: "京蟻 契約書案を送る", done: false, note: "明日" },
      { id: "t3", title: "ScoliVio 会津データ受領の段取り確認", done: false, note: "9/11" },
      { id: "t4", title: "絞った条件で 20 件アプローチする", done: false, note: "AI営業社員 · 9/30" },
    ],
    acts: GOAL_ACTS("me-09"),
  },
  "need-navi": {
    why: "8月は発注ナビ経由で 41 件アプローチして成約 0 件でした。数を増やしても受注につながっていません。",
    facts: [
      { k: "いま", v: "成約率 0%（41 件 → 0 件）" },
      { k: "つながる目標", v: "9月のゴール：受注 4 件" },
      { k: "仮説", v: "1 件（候補）" },
    ],
    acts: [{ label: "仮説を足す" }, { label: `${AI_NAME}に候補を出してもらう`, href: "/ai/talk", variant: "ghost" }],
  },
  "hyp-narrow": {
    why: "成約 0 の原因分析から、高本AIが出した候補です。金額と種類を絞れば、同じ手間で成約に近い案件に当たれます。",
    facts: [
      { k: "見る数字", v: "発注ナビ経由の成約率：0% → 5%" },
      { k: "効き目", v: "まだ判定していない" },
      { k: "予算／実コスト", v: "0 円 ／ 0 円" },
      { k: "判定", v: "10/31" },
      { k: "つながる目標", v: "営業 › 受注 10 件" },
    ],
    acts: [
      { label: "採る（施策とタスクに落とす）", variant: "primary" },
      { label: "採らない", variant: "ghost" },
    ],
  },
  "ms-narrow": {
    why: "AI営業社員の取り込み条件を変え、20 件で成約率を見ます。",
    facts: [
      { k: "担当", v: "AI営業社員（下書き）· あなた（送る）" },
      { k: "予算／実コスト", v: "0 円 ／ 0 円" },
      { k: "期間", v: "9/10 〜 10/31" },
    ],
    todosTitle: "手順",
    todos: [
      { id: "s1", title: "条件を変える", done: false, note: "担当業務の変更 → 承認待ち · 今日" },
      { id: "s2", title: "20 件アプローチ", done: false, note: "AI営業社員が下書き・あなたが送る · 9月" },
      { id: "s3", title: "成約率を判定", done: false, note: "5% を超えるか。母数 20 未満なら延ばす · 10/31" },
    ],
    acts: [{ label: "施策を直す" }, { label: "やめる", variant: "ghost" }],
  },
  "task-approach": {
    facts: [
      { k: "担当", v: "AI営業社員" },
      { k: "期限", v: "9/30" },
      { k: "進み", v: "0 ／ 20 件" },
    ],
    acts: [{ label: "タスクで開く", href: "/tasks" }],
  },
  "need-proposal": {
    why: "提案 3 件のうち成約は 1 件。提案の中身で落としている可能性があります。",
    facts: [
      { k: "いま", v: "成約率 33%（3 件 → 1 件）" },
      { k: "つながる目標", v: "9月のゴール：受注 4 件" },
      { k: "仮説", v: "1 件（試している）" },
    ],
    acts: [{ label: "仮説を足す" }],
  },
  "hyp-proposal": {
    why: "費用から始まる構成では価値が伝わっていないのでは、というあなたの仮説です。",
    facts: [
      { k: "見る数字", v: "提案の成約率：33% → 40%" },
      { k: "効き目", v: "+12%（確度 低・母数 3）" },
      { k: "予算／実コスト", v: "5 万円 ／ 5 万円" },
      { k: "判定", v: "9/30" },
      { k: "つながる目標", v: "営業 › 受注 10 件" },
    ],
    acts: [{ label: "施策を直す" }, { label: "やめる", variant: "ghost" }],
  },
  "ms-proposal": {
    facts: [
      { k: "担当", v: "あなた" },
      { k: "予算／実コスト", v: "5 万円 ／ 5 万円" },
      { k: "期間", v: "8/1 〜 9/30" },
    ],
    todosTitle: "手順",
    todos: [
      { id: "s1", title: "新しいテンプレートで 3 件提案", done: true, note: "8/1〜 · 済" },
      { id: "s2", title: "成約率を判定", done: false, note: "母数が足りなければ延ばす · 9/30" },
    ],
    acts: [{ label: "施策を直す" }],
  },
  "task-seiko": {
    facts: [
      { k: "担当", v: "あなた" },
      { k: "期限", v: "今日" },
    ],
    acts: [{ label: "タスクで開く", href: "/tasks" }],
  },
  "task-keigi": {
    facts: [
      { k: "担当", v: "あなた" },
      { k: "期限", v: "明日" },
    ],
    acts: [{ label: "タスクで開く", href: "/tasks" }],
  },
  "task-scolivio": {
    facts: [
      { k: "担当", v: "あなた" },
      { k: "期限", v: "9/11" },
    ],
    acts: [{ label: "タスクで開く", href: "/tasks" }],
  },
  "ai-leads": {
    why: "受注 7 件には、成約率 2.6% の仮説で月 60 件の新規リードが要ります。あなたが自分の AI社員に配った分です。",
    progress: { label: "41 件 ／ 60 件", value: 68, text: "68%", tone: "warning" },
    facts: [
      { k: "残り", v: "19 件（残り 20 日）" },
      { k: "積み上げ方", v: "足さない（成約率 2.6% の仮説でつなぐ）" },
      { k: "見せる相手", v: "本人と上のグループ" },
      { k: "紐づくもの", v: "担当業務 1 · タスク 1" },
    ],
    acts: [
      { label: "配り直す", href: "/goals/me-orders/allocation" },
      { label: "AI社員を開く", href: "/ai-staff" },
    ],
  },
  "tanaka-orders": {
    progress: { label: "1 件 ／ 3 件", value: 33, text: "33%", tone: "danger" },
    facts: [
      { k: "残り", v: "2 件" },
      { k: "積み上げ方", v: "そのまま足す" },
      { k: "見せる相手", v: "本人とグループの長" },
    ],
    locked: "田中さんの分です。グループの長として見られます。直すのは本人と配った人です。",
    acts: [{ label: "配り直す", href: "/goals/eg-orders/allocation" }],
  },
  "co-sales": {
    why: "今期の会社の売上目標です。受注 10 件 × 平均単価 120 万円で積み上げます。",
    progress: { label: "833 万円 ／ 1,200 万円", value: 69, text: "69%", tone: "warning" },
    facts: [
      { k: "残り", v: "367 万円" },
      { k: "積み上げ方", v: "変換して足す（受注 × 平均単価 120 万円）＋ 既存の追加受注" },
      { k: "見せる相手", v: "経営層だけ" },
      { k: "未配分", v: "なし" },
      { k: "紐づくもの", v: "課題 1 · 仮説 2 · 施策 1" },
    ],
    acts: GOAL_ACTS("co-sales"),
  },
  "need-repeat": {
    why: "新規だけでは 367 万円に届きません。納品先 2 件に近況メールを送ったら 1 件が追加受注（106 万円）になりました。",
    facts: [
      { k: "いま", v: "追加受注 106 万円" },
      { k: "つながる目標", v: "会社 › 売上 1,200 万円" },
      { k: "仮説", v: "2 件（候補 1 · 効いた 1）" },
    ],
    acts: [{ label: "仮説を足す" }],
  },
  "hyp-mail": {
    why: "2 件送って 1 件が追加受注になりました。定期にすれば増やせる、という高本AIの候補です。",
    facts: [
      { k: "見る数字", v: "既存客の追加受注：106 万円 → 240 万円" },
      { k: "効き目", v: "まだ判定していない" },
      { k: "予算／実コスト", v: "2 万円 ／ 0 円" },
      { k: "判定", v: "12/31" },
      { k: "つながる目標", v: "会社 › 売上 1,200 万円" },
    ],
    acts: [
      { label: "採る（施策とタスクに落とす）", variant: "primary" },
      { label: "採らない", variant: "ghost" },
    ],
  },
  "ms-mail": {
    facts: [
      { k: "担当", v: "AIサポート社員（下書き）· あなた（承認して送る）" },
      { k: "予算／実コスト", v: "2 万円 ／ 0 円" },
      { k: "期間", v: "10月 〜 12/31" },
    ],
    todosTitle: "手順",
    todos: [
      { id: "s1", title: "納品 3 か月後の全件に下書き", done: false, note: "AIサポート社員 · 10月〜" },
      { id: "s2", title: "あなたが承認して送る", done: false, note: "1 通 1 承認 · 毎週" },
      { id: "s3", title: "追加受注を判定", done: false, note: "240 万円に届くか · 12/31" },
    ],
  },
  "hyp-repeat": {
    why: "4〜6月のふりかえりから。紹介元への近況メールで、紹介からの受注が増えました。",
    facts: [
      { k: "見る数字", v: "紹介からの受注：1 件 → 2 件" },
      { k: "効き目", v: "+64%（確度 高・3 か月）" },
      { k: "予算／実コスト", v: "0 円 ／ 0 円" },
      { k: "判定", v: "6/30 判定済" },
      { k: "つながる目標", v: "会社 › 売上 1,200 万円" },
    ],
    acts: [
      { label: "タイムラインで見る" },
      { label: "目標に反映する", href: "/goals/co-sales/edit", variant: "ghost" },
    ],
  },
  "co-delivery": {
    progress: { label: "97% ／ 95%", value: 102, text: "102%", tone: "success" },
    facts: [
      { k: "残り", v: "0%（届いています）" },
      { k: "積み上げ方", v: "足さない（売上とは仮説でつなぐ）" },
      { k: "見せる相手", v: "経営層だけ" },
      { k: "紐づくもの", v: "グループ 1 · 個人 2" },
    ],
    acts: GOAL_ACTS("co-delivery"),
  },
  "jd-delivery": {
    progress: { label: "97% ／ 95%", value: 102, text: "102%", tone: "success" },
    facts: [
      { k: "積み上げ方", v: "平均する（佐藤 100%・鈴木 94%）" },
      { k: "見せる相手", v: "グループの全員" },
    ],
    locked: LOCKED,
  },
  "sato-delivery": {
    progress: { label: "100% ／ 100%", value: 100, text: "100%", tone: "success" },
    facts: [{ k: "見せる相手", v: "本人とグループの長" }],
    locked: LOCKED,
  },
  "suzuki-delivery": {
    progress: { label: "94% ／ 95%", value: 99, text: "99%", tone: "warning" },
    facts: [{ k: "見せる相手", v: "本人とグループの長" }],
    locked: LOCKED,
  },
  "kr-invoice": {
    progress: { label: "100% ／ 100%", value: 100, text: "100%", tone: "success" },
    facts: [
      { k: "積み上げ方", v: "そのまま（AI経理社員の実績）" },
      { k: "見せる相手", v: "グループの全員" },
    ],
    locked: LOCKED,
  },
  "ai-invoice": {
    progress: { label: "100% ／ 100%", value: 100, text: "100%", tone: "success" },
    facts: [{ k: "担当業務", v: "請求書の発行" }],
    locked: LOCKED,
  },
  "own-quality": {
    why: "上の目標とは関係なく、自分で決めた目標です。本人だけが直せます。",
    progress: { label: "いま 5 件（目標 3 件以下）", value: 60, text: "あと 2 件", tone: "warning" },
    facts: [
      { k: "単位", v: "件（レビューの指摘）" },
      { k: "見せる相手", v: "本人だけ" },
    ],
    acts: [{ label: "直す" }, { label: "やめる", variant: "ghost" }],
  },
  "own-overtime": {
    why: "上の目標とは関係なく、自分で決めた目標です。本人だけが直せます。",
    progress: { label: "いま −3 時間（目標 −5 時間）", value: 60, text: "あと 2 時間", tone: "warning" },
    facts: [
      { k: "単位", v: "時間（月）" },
      { k: "見せる相手", v: "本人だけ" },
    ],
    acts: [{ label: "直す" }, { label: "やめる", variant: "ghost" }],
  },
};

/** id の並びの行と、その先祖だけを残す（担当者の見え方・画面ごとの絞り） */
export function keepWithParents(nodes: readonly TreeNode[], ids: readonly string[]): TreeNode[] {
  const byId = new Map(nodes.map((n) => [n.id, n] as const));
  const keep = new Set<string>();
  for (const id of ids) {
    let at: string | null = id;
    while (at !== null && !keep.has(at)) {
      keep.add(at);
      at = byId.get(at)?.parentId ?? null;
    }
  }
  return nodes.filter((n) => keep.has(n.id));
}

/** その行と、その下の全部の行 */
export function withChildren(nodes: readonly TreeNode[], rootIds: readonly string[]): TreeNode[] {
  const keep = new Set<string>(rootIds);
  for (const n of nodes) if (n.parentId !== null && keep.has(n.parentId)) keep.add(n.id);
  return nodes.filter((n) => keep.has(n.id));
}
