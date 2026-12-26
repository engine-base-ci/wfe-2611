// 業務の型の仮の値（K-2008）。顧客 ENGINE BASE・見ている人は 高本 聖斗（管理者）／佐藤 花子（営業のマネージャー）／鈴木 一郎（メンバー・営業）。
import type { TypeFields, WorkTypeCard, WorkTypeDialog, WorkTypeGroup } from "./views";
import type { WorkTypeOpen, WorkTypesViewProps } from "./views";

const OPS_ALL: readonly WorkTypeCard[] = [
  {
    id: "o1",
    name: "請求書を作る",
    desc: "締めた月の分を集めて請求書を作り、送る前に承認を求める",
    usedBy: "社内の全員のAI",
  },
  {
    id: "o2",
    name: "問い合わせに一次返信する",
    desc: "届いた問い合わせを読み、分かる範囲で返信の下書きを作る",
    usedBy: "社内の全員のAI",
  },
  {
    id: "o3",
    name: "打ち合わせの議事録を作る",
    desc: "録った音声や控えから、決まった事とやる事をまとめる",
    usedBy: "社内の全員のAI",
  },
];
const OPS_COMPANY: readonly WorkTypeCard[] = [
  {
    id: "p1",
    name: "受託の見積を作る",
    desc: "聞き取りの控えから作業を並べ、ENGINE BASE の単価で見積を作る",
    usedBy: "受託開発に入っている人のAI",
    opsMade: true,
  },
];
const COMPANY: readonly WorkTypeCard[] = [
  {
    id: "c1",
    name: "月次の売上をまとめる",
    desc: "月末に売上の表を読み、先月との違いを 1 枚にまとめる",
    usedBy: "社内の全員のAI",
  },
];
const GROUP: readonly WorkTypeCard[] = [
  {
    id: "g1",
    name: "商談の後のお礼メール",
    desc: "商談の控えから、お礼と次の一手を書いたメールの下書きを作る",
    usedBy: "営業に入っている人のAI",
  },
  {
    id: "g2",
    name: "提案書の下書きを作る",
    desc: "聞き取りの控えから、課題・提案・進め方の順に下書きを作る",
    usedBy: "営業に入っている人のAI",
  },
];

const groupsOf = (mine: readonly WorkTypeCard[], who: string): readonly WorkTypeGroup[] => [
  {
    place: "mine",
    title: "自分",
    note: `自分で作った型。${who}だけが使う。良ければグループや会社に広げられる`,
    types: mine,
  },
  {
    place: "group",
    title: "グループ",
    note: "入っているグループの型。そのグループのマネージャーが作り、欄を直せる",
    types: GROUP,
  },
  { place: "company", title: "会社", note: "ENGINE BASE の全員の型。管理者が作り、欄を直せる", types: COMPANY },
  {
    place: "ops-company",
    title: "運営が ENGINE BASE 向けに作った型",
    note: "運営が話を聞いて作った型。会社の型と同じように、管理者とマネージャーが欄を直せる",
    types: OPS_COMPANY,
  },
  {
    place: "ops-all",
    title: "はじめから使える型",
    note: "運営が全社向けに用意した型。欄は直せない（合わせたいことはルールに書く）",
    types: OPS_ALL,
  },
];

const TAKA_MINE: readonly WorkTypeCard[] = [
  {
    id: "m1",
    name: "週のふりかえりを書く",
    desc: "今週終わったチケットから、できた事と来週の事を書く",
    usedBy: "高本AI だけ",
    canSpread: true,
  },
];

const THANKS: TypeFields = {
  when: "商談のチケットが「商談済み」になったとき",
  check: "相手の名前と会社名が控えと同じ・次の一手（日付つき）が 1 つ入っている・金額を書いていない",
  format: "件名は「本日のお礼（ENGINE BASE 担当の名前）」・本文は 300 字まで",
  caution: "値引きや納期を約束しない。送る前に人の承認を取る",
  ops: ["ブラウザで操作する"],
};

const INVOICE: TypeFields = {
  when: "請求のチケットを作ったとき",
  check: "宛名・金額・締めの日・振込先が台帳と同じ",
  format: "請求書のひな形（1 枚・税込と税抜を両方書く）",
  caution: "承認の前に送らない。金額を丸めない",
  ops: ["ブラウザで操作する"],
};

export const DETAIL_GROUP: WorkTypeOpen = {
  id: "g1",
  name: "商談の後のお礼メール",
  desc: "商談の控えから、お礼と次の一手を書いたメールの下書きを作る",
  placeLabel: "グループ：営業 ・ 作った人 佐藤 花子",
  fields: THANKS,
  edit: "fields",
};

export const DETAIL_OPS: WorkTypeOpen = {
  id: "o1",
  name: "請求書を作る",
  desc: "締めた月の分を集めて請求書を作り、送る前に承認を求める",
  placeLabel: "はじめから使える型（運営が用意）",
  fields: INVOICE,
  edit: "none",
};

/** 一覧と中身の行き来（1023 以下：行を押すと中身・「一覧へ」で戻る） */
const NAV = { mview: "list", openHref: "?state=detail", backHref: "?state=default" } as const;

/** 管理者（高本 聖斗）が見た形：会社に広げたいの申請が 1 件届いている */
export const WORK_TYPES: WorkTypesViewProps = {
  ...NAV,
  open: DETAIL_GROUP,
  aiName: "高本AI",
  groups: groupsOf(TAKA_MINE, "高本AI"),
  requests: [
    {
      id: "r1",
      text: "佐藤 花子さんが「商談の後のお礼メール」を 会社 で使いたい",
      reason: "受託開発の商談でも同じ形で送りたい",
    },
  ],
};

/** メンバー（鈴木 一郎・営業）が見た形：申請は届かない。自分の型を 1 つ営業に申請している */
export const WORK_TYPES_MEMBER: WorkTypesViewProps = {
  ...NAV,
  open: { ...DETAIL_GROUP, edit: "none" },
  aiName: "鈴木AI",
  groups: groupsOf(
    [
      {
        id: "s1",
        name: "見積の一次返信",
        desc: "見積の頼みに、分かる範囲の金額と次に聞く事を返す",
        usedBy: "鈴木AI だけ",
        asked: "営業",
      },
      {
        id: "s2",
        name: "訪問の前の下調べ",
        desc: "訪ねる会社の公開の情報を集めて 1 枚にまとめる",
        usedBy: "鈴木AI だけ",
        canSpread: true,
      },
    ],
    "鈴木AI",
  ),
  requests: [],
};

/** 会社・グループ・自分の型がまだ無い（はじめから使える型だけ） */
export const WORK_TYPES_EMPTY: WorkTypesViewProps = {
  ...NAV,
  open: DETAIL_OPS,
  aiName: "高本AI",
  groups: groupsOf([], "高本AI").map((g) => (g.place === "ops-all" ? g : { ...g, types: [] })),
  requests: [],
};

const PLACES = [
  { value: "mine", label: "自分（高本AI だけ）" },
  { value: "company", label: "会社（ENGINE BASE の全員のAI）" },
];

type CreateDialog = Extract<WorkTypeDialog, { kind: "create" }>;

export const CREATE: CreateDialog = {
  kind: "create",
  aiName: "高本AI",
  from: "talk",
  place: "mine",
  placeOptions: PLACES,
  ask: "毎週金曜に、今週終わったチケットを読んで、できた事と来週やる事を 1 枚にまとめてほしい",
};

export const CREATE_TICKET: CreateDialog = {
  ...CREATE,
  from: "ticket",
  ask: "EG-128 A 社への提案書を送る（12/19 に完了）",
};

const WEEKLY: TypeFields = {
  when: "毎週金曜の夕方に、ふりかえりのチケットを作ったとき",
  check: "今週終わったチケットを全部読んだ・来週の事に期限が付いている",
  format: "見出しは「できた事／来週の事／困っている事」の 3 つ",
  caution: "人の評価を書かない。数字は台帳の値をそのまま使う",
  ops: ["ブラウザで操作する"],
};

export const DRAFT: WorkTypeDialog = {
  kind: "draft",
  aiName: "高本AI",
  name: "週のふりかえりを書く",
  fields: WEEKLY,
  check: "ok",
};

export const DRAFT_SECRET: WorkTypeDialog = {
  kind: "draft",
  aiName: "高本AI",
  name: "週のふりかえりを書く",
  fields: { ...WEEKLY, caution: "台帳に入るときのパスワードは ●●●●●●●● を使う" },
  check: "secret",
};

export const SPREAD: WorkTypeDialog = {
  kind: "spread",
  name: "訪問の前の下調べ",
  to: "eg",
  toOptions: [
    { value: "eg", label: "グループ：営業" },
    { value: "company", label: "会社（ENGINE BASE の全員）" },
  ],
  reason: "営業の全員が、訪問の前に同じ形で下調べを持てるようにしたい",
  reviewer: "営業のマネージャー 佐藤 花子さん",
};
