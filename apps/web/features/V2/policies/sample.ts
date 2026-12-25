// ルール の仮の値（K-2007）。顧客は ENGINE BASE・見る人は 高本 聖斗（管理者）／佐藤 花子（受託開発の長）／鈴木 一郎（ゲスト）
import type { PoliciesViewProps, Policy, PolicyLadder, PolicyMine, PolicyScope } from "./views";

const OPS: PolicyScope = {
  key: "ops",
  name: "運営",
  color: "gray",
  editor: "運営",
  editable: false,
  locked: true,
  rules: [
    {
      id: "o1",
      kind: "deny",
      title: "画像認証は突破しない",
      note: "出たら止めて人に渡す。突破するとアカウントが止められる",
    },
    { id: "o2", kind: "deny", title: "銀行はブラウザで触らない", note: "会計ソフトの正規の連携だけを使う" },
    {
      id: "o3",
      kind: "deny",
      title: "規約で自動操作を禁じるサービスは操作しない",
      note: "外部サービスの一覧で見分ける",
    },
    {
      id: "o4",
      kind: "deny",
      title: "ログイン情報を AI に渡さない",
      note: "AI は預け先の札だけを持ち、入力は PC 側の道具がする",
    },
  ],
};

const COMPANY_RULES: readonly Policy[] = [
  { id: "c1", kind: "approve", title: "外に出るものは必ず承認", note: "メール・請求書・投稿・外のサービスの更新" },
  { id: "c2", kind: "deny", title: "金額の話は AI社員がしない", note: "値引き・見積の提示は人がする" },
  { id: "c3", kind: "draft", title: "夜間（22〜6 時）は外に出さない", note: "下書きまで。朝の承認で出る" },
];
const JD_RULES: readonly Policy[] = [
  { id: "j1", kind: "way", title: "見積は工数の 1.3 倍で出す", note: "手戻りの分を乗せる。記憶「判断の癖」から上げた" },
  { id: "j2", kind: "approve", title: "納品は佐藤 花子の確認を通す", note: "確かめ用の環境で 1 日置いてから" },
];
const TAKA_RULE: Policy = {
  id: "p1",
  kind: "way",
  title: "初回は紹介でも値引きしない",
  note: "記憶「判断の癖」から上げた ・ 高本AI の提案 → 高本 聖斗が承認",
};

const company = (editable: boolean, rules: readonly Policy[] = COMPANY_RULES): PolicyScope => ({
  key: "company",
  name: "会社",
  color: "indigo",
  editor: "管理者と、権限を付けた人",
  editable,
  rules,
});
const group = (
  key: string,
  name: string,
  color: PolicyScope["color"],
  lead: string,
  editable: boolean,
  rules: readonly Policy[],
): PolicyScope => ({ key, name: `グループ ・ ${name}`, color, editor: `${name}の長（${lead}）`, editable, rules });
const mineScope = (rules: readonly Policy[]): PolicyScope => ({
  key: "self",
  name: "自分",
  color: "orange",
  editor: "本人だけ",
  editable: true,
  rules,
});

const LADDER: PolicyLadder = {
  levels: [
    { kind: "auto", items: ["台帳への書き込み", "下書き（メール・請求書）", "記憶に覚える（人が書いたもの）"] },
    { kind: "draft", items: ["夜間の外向き（22〜6 時）", "記憶に覚える（AI が拾ったもの）"] },
    { kind: "approve", items: ["送信・送付・投稿", "外のサービスの更新", "CS社員の一次返信"] },
    { kind: "deny", items: ["支払い・購入", "銀行の画面", "画像認証", "値引き・金額の提示"] },
  ],
  aiName: "高本AI",
  aiText:
    "「送信は必ず承認」を「CS社員の一次返信だけ自動」に緩めると、承認待ちが 1 日 2 件減ります。承認済みのテンプレの範囲に限るなら、危なさは低いと思います。",
};

const MINE: PolicyMine = {
  mode: "毎回聞く",
  modeNote: "会話の入力欄で切り替えます。全部許可は自分で選んだときだけ・その会話だけ",
  allows: [
    { id: "a1", tool: "コマンド", target: "freee-cli invoice draft *", date: "9/10" },
    { id: "a2", tool: "ファイルを書く", target: "請求書/*", date: "9/08" },
  ],
};
const MINE_NONE: PolicyMine = { ...MINE, allows: [] };

const LAYERS = "運営 › 会社 › グループ › 個人";

// 管理者（高本 聖斗）：全部の範囲が見え、運営のほかは直せる
export const POLICIES_ADMIN: PoliciesViewProps = {
  layers: LAYERS,
  scopes: [
    OPS,
    company(true),
    group("eg", "営業", "teal", "高本 聖斗", true, []),
    group("jd", "受託開発", "plum", "佐藤 花子", true, JD_RULES),
    group("kr", "経理", "amber", "高本 聖斗", true, []),
    mineScope([TAKA_RULE]),
  ],
  ladder: LADDER,
  mine: MINE,
};

export const POLICIES_EDIT: PoliciesViewProps = {
  ...POLICIES_ADMIN,
  edit: {
    scopeName: "会社",
    rule: { id: "c3", kind: "draft", title: "夜間（22〜6 時）は外に出さない", note: "下書きまで。朝の承認で出る" },
    kindOptions: [
      { value: "draft", label: "下書きまで" },
      { value: "approve", label: "必ず承認" },
      { value: "deny", label: "やらせない" },
    ],
  },
};

// 1 人で使う会社：会社・グループの範囲が無い（運営と自分だけ）
export const POLICIES_SOLO: PoliciesViewProps = {
  layers: "運営 › 個人（グループはまだありません）",
  scopes: [OPS, mineScope([TAKA_RULE])],
  ladder: LADDER,
  mine: MINE,
};

// メンバー（佐藤 花子・受託開発の長）：会社は見るだけ・受託開発と自分は直せる
export const POLICIES_MEMBER: PoliciesViewProps = {
  layers: LAYERS,
  scopes: [
    OPS,
    company(false),
    group("jd", "受託開発", "plum", "佐藤 花子", true, JD_RULES),
    mineScope([
      { id: "p2", kind: "way", title: "金曜の午後は打ち合わせを入れない", note: "記憶から上げた ・ 佐藤 花子が決めた" },
    ]),
  ],
  mine: MINE_NONE,
};

// ゲスト（鈴木 一郎）：運営と自分だけ
export const POLICIES_GUEST: PoliciesViewProps = {
  layers: LAYERS,
  scopes: [OPS, mineScope([{ id: "p3", kind: "way", title: "進捗は週明けにまとめて見る", note: "鈴木 一郎が決めた" }])],
  mine: MINE_NONE,
};

// 会社のルールがまだ 0 件（運営のルールは始めから在る）
export const POLICIES_EMPTY: PoliciesViewProps = {
  layers: LAYERS,
  scopes: [
    OPS,
    company(true, []),
    group("eg", "営業", "teal", "高本 聖斗", true, []),
    group("jd", "受託開発", "plum", "佐藤 花子", true, []),
    group("kr", "経理", "amber", "高本 聖斗", true, []),
    mineScope([]),
  ],
  mine: MINE_NONE,
};

export const POLICIES_STOPPED: PoliciesViewProps = { ...POLICIES_ADMIN, stoppedHref: "/automations/navi-new/repair" };
