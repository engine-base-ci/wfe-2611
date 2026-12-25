// メンバーの 1 人の画面（段 11・F10・K-1702）の値の形。部品は値を受け取って描くだけ（口は呼ばない）
import type { RoleName } from "@/features/F10/members/person-row";

/** グループの中の役割（管理者は会社全体だけ・D-154.9） */
export type GroupRole = Exclude<RoleName, "管理者">;

/** 所属しているグループの 1 行 */
export interface BelongGroup {
  id: string;
  name: string;
  /** 札の字（番号の頭。無ければ名前の 1 字） */
  code: string;
  role: GroupRole;
  primary: boolean;
}

export interface MemberDetailData {
  id: string;
  name: string;
  /** 文の中の呼び方（名字） */
  short: string;
  email: string;
  /** 入った日（2026年4月10日） */
  since: string;
  photoUrl?: string | undefined;
  /** 会社全体の管理者 */
  admin: boolean;
  /** ワークスペースを作った人 */
  owner: boolean;
  /** 自分を開いた（止める・外す・所属と役割は押せない） */
  self: boolean;
  /** 止まっている（帯と「戻す」） */
  suspended: boolean;
  /** 会社そのものへの所属（無い人は null。会社の行は出し、役割はグループごと） */
  company: BelongGroup | null;
  /** 会社そのもののグループの id（所属していない人にもある。無い会社は null）。選び肢と知らせで会社の名前に替える */
  companyId: string | null;
  groups: readonly BelongGroup[];
  /** 件数。hidden は、見ている人に見えないグループにある分（無ければ 0） */
  assigned: { tickets: number; overdue: number; handing: number; hidden: number };
  /** 分身の状態 */
  pcLine: string;
  pcTone: "ok" | "warn" | "none";
  runsLine: string;
  stuckLine: string;
  loginHow: string;
  /** 2 段階認証の言い方。app が true なら認証アプリを付けている（「戻す」が出る） */
  twofa: string;
  twofaApp: boolean;
  lastLogin: string;
  records: readonly { when: string; text: string }[];
}

/** 会社の行に出す会社（名前とロゴ・外枠と同じ物） */
export interface CompanyFace {
  name: string;
  initial: string;
  logoUrl?: string | null | undefined;
}

export interface TicketHand {
  code: string;
  title: string;
  status: string;
  /** 渡し中のチケットは、外す前に取り消される */
  handing?: boolean;
}
