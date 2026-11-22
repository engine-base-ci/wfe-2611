// ナレッジ（段 10・作り直し 2026-11-21）の下絵の型。木は 1 つ・入れる形も 1 つ（自由なページ）。
//   棚は 3 つ：会社／部署／自分。棚の下はフォルダとページ

export type ShelfKind = "company" | "dept" | "me";

/** 木の行に出す印（必ず守る・承認待ち・断られた・写し） */
export type PageMark = "waiting" | "declined" | "copy";

export interface TreePage {
  kind: "page";
  id: string;
  title: string;
  /** 「必ず守る」の印（毎回全部 AI に渡る） */
  must?: boolean;
  mark?: PageMark;
}
export interface TreeFolder {
  kind: "folder";
  id: string;
  name: string;
  open?: boolean;
  children: readonly TreeNode[];
}
export type TreeNode = TreePage | TreeFolder;

/** 部署の棚の中の 1 つの部署（自分の入っている部署か、共有された部署） */
export interface TreeDept {
  code: string;
  name: string;
  tone: "teal" | "plum" | "amber";
  /** ほかの部署から共有された物だけが出ている */
  shared?: boolean;
  nodes: readonly TreeNode[];
}

export interface TreeData {
  /** 会社の名前（複数の会社に入っている人は、会社を切り替えると木ごと替わる） */
  company: string;
  companyNodes: readonly TreeNode[];
  depts: readonly TreeDept[];
  myNodes: readonly TreeNode[];
  /** 書ける棚（＋ を出す） */
  canWrite: { company: boolean; dept: readonly string[]; me: boolean };
}

/** 管理の入口に出す数（管理者・マネージャーだけ） */
export interface AdminCounts {
  approvals: number;
  review: number;
}

/** ページの置き場（どの棚の・どのフォルダの） */
export interface PagePlace {
  shelf: ShelfKind;
  /** 棚の名前（会社／営業／自分） */
  shelfName: string;
  folders: readonly string[];
}

/** 似たページ・一覧の 1 行に出すページの要約 */
export interface PageBrief {
  id: string;
  title: string;
  /** 1 行の説明（AI に渡す目次になる） */
  desc: string;
  place: string;
}
