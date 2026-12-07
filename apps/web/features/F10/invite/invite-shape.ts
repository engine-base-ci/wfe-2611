// メンバーの頁（members-page.tsx）の値だけの部分（K-1404 で分けた・R-161 の 800 行）。文言の定数と React を使わない純な関数と型。
import type { Ops } from "@kaname/contracts";
import { CATALOG } from "@kaname/errors/catalog";
import { PAGE_ERROR, errorCodeOf } from "@/components/k/error-of";
import type { CallErr } from "@/lib/api/call";
import type { GroupData } from "@/features/F10/members/views";
import { isEmail, splitEmails } from "./use-members";
import type { InviteValues } from "./views";

export const LOAD_FAILED = "メンバーを読み込めませんでした";
export const NEED_ONE = "メールを 1 つ以上入れてください";
export const STEP_UP_REASON = "管理者として招く前に、本人か確かめます";
export const COPIED = "招待のリンクをコピーしました";
export const COPY_FAILED = "コピーできませんでした。リンクを選んでコピーしてください";
export const NOTE_TOO_LONG = "ひとことは 500 字までです";
/** ひとことの上限（口 createInvitations と invitations_message_len と同じ 500・数え方も口と同じく字ごと） */
export const MESSAGE_MAX = 500;
export const msgOf = (code: string): string => CATALOG[code]?.message ?? "";
// ゲスト（K-874）の文。番号は正本（errors.json・K-876 が足す E-GST-*）から引き、無いときだけ下絵の字
export const msgOr = (code: string, fallback: string): string => msgOf(code) || fallback;
export const PICK_GUEST_GROUP = "ゲストのグループを選んでください";
export const NEED_NAME = "名前を入れてください";
export const GUEST_GROUP_GONE = () => msgOr("E-GST-001", "このゲストのグループは見つかりません");
export const GUEST_GROUP_DUP = () => msgOr("E-GST-002", "同じ名前のゲストのグループがあります。別の名前にしてください");
export const INBOX_GONE = () => msgOr("E-GST-003", "このグループは見つかりません");
export const CREATE_FORBIDDEN = "ゲストのグループを作る権限がありません";
export const created = (name: string): string => `ゲストのグループ「${name}」を作りました`;
export const EMPTY_GROUP = "このグループにはまだ人がいません";

export const EMPTY: InviteValues = { typing: "", emails: [], group: "", role: "member", message: "" };

/** 招待中の行に招待の id を持たせる（送り直す・取り消すが指す・K-809） */
export const withInvitedId = (g: GroupData): GroupData => ({
  ...g,
  rows: g.rows.map((r) => (r.invitedLeft ? { ...r, invitedId: r.id } : r)),
});

/** 欄に打った字を足す。形の違う字は並びに入れず、欄に残して理由を返す（同じ宛ては 1 つ） */
export function absorb(v: InviteValues): { values: InviteValues; error: string | null } {
  const parts = splitEmails(v.typing);
  if (parts.length === 0) return { values: v, error: null };
  const good = parts.filter(isEmail);
  const bad = parts.filter((p) => !isEmail(p));
  const emails = [...v.emails, ...good.filter((e, i) => !v.emails.includes(e) && good.indexOf(e) === i)];
  if (bad.length === 0) return { values: { ...v, emails, typing: "" }, error: null };
  const typing = good.length === 0 ? v.typing : bad.join(", ");
  return { values: { ...v, emails, typing }, error: bad.map((b) => `${b} はメールの形ではありません`).join("。") };
}

/** 口が断ったときの宛てごとの文を「。」でつなぐ。E-INV-010 は detail.already の宛て（details は付かない・K-419）、E-INV-009 は details の email と message */
export function detailText(r: CallErr): string {
  if (r.code === "E-INV-010") {
    const raw = (r.body["detail"] as { already?: unknown } | undefined)?.already;
    const already = Array.isArray(raw) ? raw.filter((x): x is string => typeof x === "string") : [];
    return already.map((email) => `${email} は${msgOf("E-INV-010")}`).join("。");
  }
  const d = Array.isArray(r.body["details"]) ? (r.body["details"] as { email?: string; message?: string }[]) : [];
  return d
    .filter((x) => x.email && x.message)
    .map((x) => `${x.email} は${x.message}`)
    .join("。");
}

/** 小窓の上の赤い箱に出す文（401 はログイン切れ・正本の文・口の文の順） */
export function noticeOf(r: CallErr): string {
  if (r.status === 401) return msgOf(PAGE_ERROR.sessionExpired);
  return msgOf(r.code) || r.message || msgOf(errorCodeOf(r));
}

export interface Sent {
  email: string;
  mail: string;
}
export const sentText = (sent: Sent[], n: number): string =>
  n > 1 ? `${n} 人に招待を送りました` : `${sent[0]?.email ?? ""} に招待を送りました`;
export const failedText = (sent: Sent[]): string | undefined => {
  const failed = sent.filter((s) => s.mail === "failed").map((s) => s.email);
  return failed.length ? `${failed.join("・")} にはメールが届きませんでした。もう一度招いてください` : undefined;
};

/** 止まった操作を取り直しのあとで 1 回だけ送り直すために、送る中身ごと持つ */
export type Req =
  | { kind: "invite"; body: Ops["createInvitations"]["body"]; guest: boolean }
  | { kind: "link"; body: Ops["createInvitationLink"]["body"] };

/** ゲストのグループを作る小窓の中身 */
export interface Create {
  open: boolean;
  /** 招くの小窓から開いた（作ると招くに戻り、作ったグループが選ばれる） */
  fromInvite: boolean;
  name: string;
  inbox: string;
  error: string | null;
  inboxError: string | null;
  busy: boolean;
}
export const CLOSED: Create = {
  open: false,
  fromInvite: false,
  name: "",
  inbox: "",
  error: null,
  inboxError: null,
  busy: false,
};

/** ゲストの欄を除いた中身（役割を移るとき・選び直すときに前の選びを残さない） */
export const baseOf = (f: InviteValues): InviteValues => ({
  typing: f.typing,
  emails: f.emails,
  group: f.group,
  role: f.role,
  message: f.message,
});
/** ゲストのグループを選んだ形。選びは id で持つ（送るときに名前から探さない）。届け先が無ければ届け先の字は出さない（K874-UI-024） */
export const withCompany = (f: InviteValues, company: string, companyId?: string, inbox?: string): InviteValues => ({
  ...baseOf(f),
  company,
  ...(companyId ? { companyId } : {}),
  ...(inbox ? { inbox } : {}),
});
