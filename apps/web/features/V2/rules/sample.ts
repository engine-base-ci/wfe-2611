// ルールの仮の値（K-2008）。顧客 ENGINE BASE・見ている人は 高本 聖斗（管理者・営業）／佐藤 花子（営業と受託開発のマネージャー）／鈴木 一郎（メンバー・営業）。
import type { RuleDraft, RuleShelf, RuleTab, RulesViewProps } from "./views";

const COMPANY: RuleShelf = {
  key: "company",
  name: "ENGINE BASE（会社）",
  appliesTo: "社内の全員のAI",
  editor: "管理者",
  canEdit: true,
  cap: 30,
  rules: [
    {
      id: "c1",
      title: "請求は毎月 25 日で締める",
      detail: "26 日からの分は翌月の請求に入れる",
      by: "高本 聖斗 ・ 12/20",
    },
    { id: "c2", title: "社外に出す書類の宛名は「御中」か「様」を必ず付ける", by: "高本 聖斗 ・ 12/18" },
    {
      id: "c3",
      title: "見積の金額は、送る前に必ず人の承認を取る",
      detail: "金額の入った書類を自分のAIだけで送らない",
      by: "高本 聖斗 ・ 12/11",
    },
    { id: "c4", title: "顧客の名前や連絡先を、社外のサービスに貼らない", by: "高本 聖斗 ・ 12/02" },
  ],
};

const SALES: RuleShelf = {
  key: "eg",
  name: "営業",
  tone: "teal",
  appliesTo: "営業に入っている人のAI",
  editor: "営業のマネージャー（佐藤 花子）",
  canEdit: true,
  cap: 20,
  rules: [
    {
      id: "g1",
      title: "提案のメールは、佐藤 花子を CC に入れる",
      detail: "初めての相手に送るときだけ",
      by: "佐藤 花子 ・ 12/22",
    },
    { id: "g2", title: "見積書の書式は「見積_会社名_日付」の名前で保存する", by: "佐藤 花子 ・ 12/15" },
    { id: "g3", title: "値引きは 10% までを書く。それより大きい値引きは書かない", by: "佐藤 花子 ・ 12/09" },
  ],
};

const DEV: RuleShelf = {
  key: "jd",
  name: "受託開発",
  tone: "plum",
  appliesTo: "受託開発に入っている人のAI",
  editor: "受託開発のマネージャー（佐藤 花子）",
  canEdit: true,
  cap: 20,
  rules: [{ id: "d1", title: "納品の連絡は、確かめてほしい期限を必ず書く", by: "佐藤 花子 ・ 12/19" }],
};

const MINE: RuleShelf = {
  key: "mine",
  name: "自分",
  appliesTo: "高本AI だけ",
  editor: "自分",
  canEdit: true,
  cap: 10,
  rules: [
    { id: "m1", title: "メールの下書きは、結論を最初の 2 行に書く", by: "高本 聖斗 ・ 12/24" },
    { id: "m2", title: "金曜の 17 時より後に、社外へ送る予約を入れない", by: "高本 聖斗 ・ 12/12" },
  ],
};

const tabsOf = (company: RuleShelf, groups: readonly RuleShelf[], mine: RuleShelf): readonly RuleTab[] => [
  { key: "company", label: "会社", shelves: [company] },
  { key: "group", label: "グループ", shelves: groups },
  { key: "mine", label: "自分", shelves: [mine] },
];

const readOnly = (s: RuleShelf): RuleShelf => ({ ...s, canEdit: false });

/** 管理者（高本 聖斗・営業）が見た形：会社と自分を直せる。グループは入っている営業だけが見え、直すのはマネージャー */
export const RULES: RulesViewProps = {
  tabs: tabsOf(COMPANY, [readOnly(SALES)], MINE),
  tab: "company",
  canWrite: true,
};

/** マネージャー（佐藤 花子・営業と受託開発）が見た形：会社は読むだけ・2 つのグループを直せる */
export const RULES_MANAGER: RulesViewProps = {
  tabs: tabsOf(readOnly(COMPANY), [SALES, DEV], {
    ...MINE,
    appliesTo: "佐藤AI だけ",
    rules: [{ id: "h1", title: "朝いちばんに、期限が今日のチケットを先に並べる", by: "佐藤 花子 ・ 12/16" }],
  }),
  tab: "group",
  canWrite: true,
};

/** メンバー（鈴木 一郎・営業）が見た形：会社と営業は読むだけ・自分の置き場だけ直せる。入っていない受託開発は出ない */
export const RULES_MEMBER: RulesViewProps = {
  tabs: tabsOf(readOnly(COMPANY), [readOnly(SALES)], {
    ...MINE,
    appliesTo: "鈴木AI だけ",
    rules: [{ id: "s1", title: "返信は、相手の質問を 1 つずつ引用して答える", by: "鈴木 一郎 ・ 12/21" }],
  }),
  tab: "company",
  canWrite: true,
};

/** まだ 1 つも書いていない会社 */
export const RULES_EMPTY: RulesViewProps = {
  tabs: tabsOf({ ...COMPANY, rules: [] }, [{ ...readOnly(SALES), rules: [] }], { ...MINE, rules: [] }),
  tab: "company",
  canWrite: true,
};

/** 管理者（高本 聖斗）が選べる置き場 */
const ADMIN_SHELVES = [
  { value: "company", label: "会社（ENGINE BASE の全員のAI）" },
  { value: "mine", label: "自分（高本AI だけ）" },
];
/** マネージャー（佐藤 花子）が選べる置き場 */
const MANAGER_SHELVES = [
  { value: "eg", label: "グループ：営業" },
  { value: "jd", label: "グループ：受託開発" },
  { value: "mine", label: "自分（佐藤AI だけ）" },
];

export const DRAFT_NEW: RuleDraft = {
  mode: "new",
  shelf: "company",
  shelfOptions: ADMIN_SHELVES,
  title: "A 社に送るメールは、担当の田中 美咲を CC に入れる",
  detail: "A 社の窓口を田中 美咲が受け持つため（12 月から）",
};

export const DRAFT_SIMILAR: RuleDraft = {
  mode: "new",
  shelf: "eg",
  shelfOptions: MANAGER_SHELVES,
  title: "提案のメールは、マネージャーを CC に入れる",
  detail: "",
  similar: { title: "提案のメールは、佐藤 花子を CC に入れる", shelf: "営業" },
};

export const DRAFT_EDIT: RuleDraft = {
  mode: "edit",
  shelf: "company",
  shelfOptions: ADMIN_SHELVES,
  title: "請求は毎月 25 日で締める",
  detail: "26 日からの分は翌月の請求に入れる",
};

export const DRAFT_ERROR: RuleDraft = { ...DRAFT_NEW, title: "", detail: "", error: "ルールを入れてください" };
