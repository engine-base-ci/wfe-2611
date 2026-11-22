// 段 12 の下絵の見本の値（取引先・先方の人）。キャンバス CuList・CuPage・CuShare の字。口は呼ばない・値を渡して描くだけ
export type Tone = "teal" | "plum" | "amber" | "indigo";

export interface GroupChip {
  code: string;
  name: string;
  tone: Tone;
}
export const G_EG: GroupChip = { code: "EG", name: "営業", tone: "teal" };
export const G_JD: GroupChip = { code: "JD", name: "受託開発", tone: "indigo" };
export const G_KR: GroupChip = { code: "KR", name: "経理", tone: "amber" };

export interface ClientRow {
  id: string;
  initial: string;
  name: string;
  /** 名前の下の小さい字 */
  sub: string;
  groups: readonly GroupChip[];
  owner: string;
  ownerInitial: string;
  tickets: number;
  requests: number;
  reviews: number;
  last: string;
  /** 「担当グループだけ」にした取引先（鍵のしるし） */
  locked?: boolean;
}

export const CLIENTS: readonly ClientRow[] = [
  {
    id: "seiko",
    initial: "セ",
    name: "セイコー株式会社",
    sub: "保守 ・ 請求 ・ 先方 3 人",
    groups: [G_EG, G_KR],
    owner: "高本",
    ownerInitial: "高",
    tickets: 4,
    requests: 1,
    reviews: 1,
    last: "今日 10:20",
  },
  {
    id: "kyoto",
    initial: "京",
    name: "京蟻システム株式会社",
    sub: "受託開発 ・ 先方 4 人",
    groups: [G_EG, G_JD],
    owner: "佐藤",
    ownerInitial: "佐",
    tickets: 7,
    requests: 2,
    reviews: 0,
    last: "昨日",
  },
  {
    id: "minato",
    initial: "ミ",
    name: "合同会社ミナト",
    sub: "請求 ・ 先方 1 人",
    groups: [G_KR],
    owner: "高本",
    ownerInitial: "高",
    tickets: 1,
    requests: 0,
    reviews: 1,
    last: "10/30",
  },
  {
    id: "sora",
    initial: "ソ",
    name: "株式会社ソラ",
    sub: "提案中 ・ 先方をまだ招いていない",
    groups: [G_EG],
    owner: "鈴木",
    ownerInitial: "鈴",
    tickets: 2,
    requests: 0,
    reviews: 0,
    last: "10/28",
    locked: true,
  },
  {
    id: "aoi",
    initial: "ア",
    name: "有限会社アオイ",
    sub: "保守 ・ 先方 2 人",
    groups: [G_JD],
    owner: "田中",
    ownerInitial: "田",
    tickets: 3,
    requests: 0,
    reviews: 0,
    last: "10/15",
  },
  {
    id: "mirai",
    initial: "ミ",
    name: "株式会社ミライ",
    sub: "請求 ・ 先方 1 人",
    groups: [G_KR],
    owner: "高本",
    ownerInitial: "高",
    tickets: 0,
    requests: 0,
    reviews: 0,
    last: "10/02",
  },
];

export type FilterKey = "all" | "mine" | "eg" | "jd" | "kr" | "req";
export const FILTERS: readonly { key: FilterKey; label: string; count: number }[] = [
  { key: "all", label: "すべて", count: 6 },
  { key: "mine", label: "自分が担当", count: 3 },
  { key: "eg", label: "営業", count: 4 },
  { key: "jd", label: "受託開発", count: 2 },
  { key: "kr", label: "経理", count: 2 },
  { key: "req", label: "依頼あり", count: 2 },
];

export function rowsFor(filter: FilterKey): readonly ClientRow[] {
  switch (filter) {
    case "mine":
      return CLIENTS.filter((c) => c.owner === "高本");
    case "eg":
      return CLIENTS.filter((c) => c.groups.some((g) => g.code === "EG"));
    case "jd":
      return CLIENTS.filter((c) => c.groups.some((g) => g.code === "JD"));
    case "kr":
      return CLIENTS.filter((c) => c.groups.some((g) => g.code === "KR"));
    case "req":
      return CLIENTS.filter((c) => c.requests > 0);
    default:
      return CLIENTS;
  }
}

/** 先方の人 */
export type ContactRole = "request" | "view";
export interface Contact {
  initial: string;
  name: string;
  mail: string;
  dept: string;
  role: ContactRole;
  /** 右の字（最後 11/02 ・ 招待中 ・ あと 6 日） */
  tail: string;
  invited?: boolean;
  /** 分身の宛先に使う（請求の宛先・CC） */
  use?: string;
}
export const CONTACTS: readonly Contact[] = [
  {
    initial: "山",
    name: "山田 花子 様",
    mail: "yamada@seiko.example",
    dept: "経理部",
    role: "request",
    tail: "最後 11/02",
    use: "請求の宛先",
  },
  {
    initial: "鈴",
    name: "鈴木 健太 様",
    mail: "suzuki@seiko.example",
    dept: "営業部",
    role: "request",
    tail: "最後 今日",
    use: "CC",
  },
  {
    initial: "田",
    name: "田村 様",
    mail: "tamura@seiko.example",
    dept: "情報システム部",
    role: "view",
    tail: "招待中 ・ あと 6 日",
    invited: true,
  },
];

export const ROLE_TEXT: Record<ContactRole, string> = { request: "依頼できる", view: "見るだけ" };

/** 取引先の決まり（取引先のページの右・読んで並べるだけ） */
export const CLIENT_RULES: readonly { mark: string; text: string }[] = [
  { mark: "宛", text: "宛名は経理部 山田様、CC に営業の鈴木様" },
  { mark: "締", text: "締めは 20 日（会社の 25 日より先）" },
  { mark: "書", text: "請求書のファイル名は 請求書_年月_社名.pdf" },
];

/** 先方に見せるもの（種別ごとの既定） */
export interface ShowItem {
  label: string;
  note?: string;
  value: "見せる" | "社内だけ" | "見せられない";
}
export const SHOW_ITEMS: readonly ShowItem[] = [
  { label: "題名と進み（状態）", value: "見せる" },
  { label: "期限", value: "見せる" },
  { label: "成果物", note: "検収を頼むと、その成果物だけ先に見える", value: "見せる" },
  { label: "先方あての書き込み", note: "やり取りで「先方にも見せる」を付けたものだけ", value: "見せる" },
  { label: "担当者の名前", value: "社内だけ" },
  { label: "本文", note: "1 枚の文書として 見せる／社内だけ", value: "社内だけ" },
  { label: "確認項目と確かめの結果・決定ログ・分身の実行の記録", value: "見せられない" },
];

export const TICKETS_OF_SEIKO: readonly { no: string; title: string; stage: string; due: string }[] = [
  { no: "EG-128", title: "11月分の請求書を送る", stage: "承認待ち", due: "11/01" },
  { no: "EG-126", title: "保守更新の見積", stage: "確認中", due: "11/05" },
  { no: "EG-124", title: "更新の見積の送り先を直す", stage: "作業中", due: "11/08" },
  { no: "EG-121", title: "問い合わせへの返信", stage: "完了", due: "10/28" },
];
