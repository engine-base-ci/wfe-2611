"use client";
// メンバーの 1 人 1 行（段 11）：段 9 の Person と同じ並び（丸いアイコン・名前とメール・役割・状態・操作）に、
//   役割の選ぶ欄（v1.0.4 R12：共通の KSelect・自分の行は札と鍵の印と訳）・行の「⋯」（メンバーの操作）・招待中の行の「送り直す」「取り消す」を押せる形にした版。
//   値は props で受け取って描くだけ（口は呼ばない）。メニューの開き方（menu）で、開いた形も描ける。
//   招待中の行の「送り直す」「取り消す」は、関数を渡したときだけ押して動く（K-809・渡さない呼び方＝モックは今の見た目のまま）
//   画面が口につながったあと（K-818）：押したときの関数（onRole・onMore）・名前のリンク（href）・止めている人（suspended）を任意の props で受ける。
//   渡さない呼び方（モック）は今の見た目のまま
//   K-1700：行の「⋯」は 詳細を見る・止める（戻す）・外す の 3 つ（順は K-1900）。人（印・名前・メール・状態・最後に使った日）を押すと 1 人の画面へ（名前のリンクの当たりを members.css で行に広げる）
import type { Route } from "next";
import Link from "next/link";
import { Lock } from "lucide-react";
import { Badge, Button, Face, KSelect, Menu, MenuItem, MenuPopup, MenuTrigger } from "@/components/k";
import { personTone, roleTone } from "@/components/k/tone";
import "@/features/F7/overview/tones.css";
import "@/features/F10/invite/invite.css";
import "./members.css";

export const ROLES = ["管理者", "マネージャー", "メンバー", "閲覧のみ"] as const;
export type RoleName = (typeof ROLES)[number];

export interface MemberRowData {
  id: string;
  name: string;
  email: string;
  role: RoleName;
  /** 状態の 1 行（分身 動いている・PC 3 日つながっていない・分身なし） */
  state: string;
  stateTone: "ok" | "warn" | "none";
  /** 名前の横の小さな注（自分・経理も兼ねる・兼ねている） */
  note?: string;
  /** 自分の行（役割は変えられない） */
  self?: boolean;
  /** 最後に使った日（今日・3 日前・12 日前から使っていない）。招待中の行は持たない。字は仮（D-154.1） */
  lastUsed?: string;
  /** 長く使っていない（目立たせる） */
  lastUsedAway?: boolean;
  /** 招待中（まだ入っていない）なら「あと N 日」 */
  invitedLeft?: string;
  /** 招待を送り直した直後 */
  resent?: boolean;
  /** 招待中の行の招待の id（送り直す・取り消すの口が指す・K-809） */
  invitedId?: string;
}
export type MenuKind = "role" | "more";
/** 行の「⋯」の項目（行き先は呼ぶ側が決める）。役割・グループを直すのは 1 人の画面（K-1700） */
export type MoreAction = "suspend" | "resume" | "remove" | "detail";

function RoleCell({
  r,
  open,
  onRole,
  busy = false,
}: {
  r: MemberRowData;
  open: boolean;
  onRole?: ((role: RoleName) => void) | undefined;
  busy?: boolean;
}) {
  // v1.0.4（R12・下絵 D2）：前は自分の行を「押せない ▾ のボタン」（aria-disabled）で描いていたため、globals.css の
  //   [aria-disabled="true"]（薄さ 0.55）と .k-f10m-role[aria-disabled]（灰の字）が重なり、紺の札が灰に褪せて押せない選ぶ欄に見えた。
  //   替えられない行は「役割の色の札 ＋ 鍵の印 ＋ 訳」、替えられる行は共通の選ぶ欄（KSelect・役割の色の札）にする
  if (r.self) {
    return (
      <span className="k-f10m-role-fixed">
        {/* 役割の Face は札（.k-chip）だけを返すので、選ぶ欄の行と同じ「顔」（.k-face・役割の色の段）で包む（K818-UI-006・K1428-UI-003） */}
        <span className="k-face" data-f7-tone={roleTone(r.role)}>
          <Face look={{ kind: "role", name: r.role }} />
        </span>
        <span className="k-f10m-role-why" title="自分の役割は、自分では変えられません（ほかの管理者が変えられます）">
          <Lock size={12} aria-hidden="true" />
          <span className="k-f10m-role-why-text">自分では変えられません</span>
        </span>
      </span>
    );
  }
  return (
    <KSelect
      size="row"
      labelHidden
      label={`${r.name}の役割`}
      name={`role-${r.id}`}
      value={r.role}
      defaultOpen={open}
      disabled={busy}
      options={ROLES.map((x) => ({ value: x, label: x, look: { kind: "role", name: x } }))}
      onChange={(v) => (v && v !== r.role && onRole ? onRole(v as RoleName) : undefined)}
    />
  );
}

function Item({
  label,
  sub,
  danger = false,
  disabled = false,
  onSelect,
}: {
  label: string;
  sub?: string | undefined;
  danger?: boolean;
  disabled?: boolean;
  onSelect?: (() => void) | undefined;
}) {
  return (
    <MenuItem {...(danger ? { className: "k-f10m-danger" } : {})} disabled={disabled} onSelect={onSelect}>
      <span className="k-f10m-mi">
        <span>{label}</span>
        {sub ? <span className="k-f10m-mi-sub">{sub}</span> : null}
      </span>
    </MenuItem>
  );
}

interface MoreProps {
  r: MemberRowData;
  open: boolean;
  /** 押したときの関数（無ければモックの見た目だけ） */
  onMore?: ((action: MoreAction) => void) | undefined;
  suspended?: boolean | undefined;
}

function MoreCell({ r, open, onMore, suspended = false }: MoreProps) {
  const go = (a: MoreAction) => (onMore ? () => onMore(a) : undefined);
  return (
    <Menu defaultOpen={open}>
      <MenuTrigger className="k-f10m-more" label={`${r.name}のほかの操作`}>
        ⋯
      </MenuTrigger>
      <MenuPopup align="end" className="k-f10m-menu">
        <div className="k-f10m-menu-title">{r.name}</div>
        {/* 順は 詳細を見る・一時的に止める（戻す）・ワークスペースから外す（K-1900・決める人 2026-12-25） */}
        <Item label="詳細を見る" onSelect={go("detail")} />
        {suspended ? (
          <Item label="戻す" sub="また入れるようになる・分身も動く" onSelect={go("resume")} />
        ) : (
          <Item
            label="一時的に止める"
            sub="入れなくなる・分身も止まる。担当はそのまま"
            disabled={Boolean(r.self)}
            onSelect={go("suspend")}
          />
        )}
        <Item
          label="ワークスペースから外す"
          sub="担当の引き継ぎ先を選ぶ"
          danger
          disabled={Boolean(r.self)}
          onSelect={go("remove")}
        />
      </MenuPopup>
    </Menu>
  );
}

/** 招待中の行の操作（K-809）。答えを待つ間（busy）は押せない形（aria-disabled）で、押しても何もしない */
export interface InvitedActs {
  onResend?: () => void;
  onRevoke?: () => void;
  busy?: boolean;
}

export interface PersonRowProps extends InvitedActs {
  r: MemberRowData;
  /** 開いた形で描くメニュー（モック） */
  menu?: MenuKind | undefined;
  /** 役割を選んだとき（いまと同じ役割でも呼ぶ・呼ぶ側が決める） */
  onRole?: ((role: RoleName) => void) | undefined;
  /** 役割を変える口の答えを待っている（▾ を押せない） */
  roleBusy?: boolean | undefined;
  /** 「⋯」の項目を選んだとき */
  onMore?: ((action: MoreAction) => void) | undefined;
  /** 名前のリンク先（メンバーの 1 人の画面） */
  href?: string | undefined;
  /** 一時的に止めている人（「一時的に止める」が「戻す」に替わる） */
  suspended?: boolean | undefined;
}

/** 1 人 1 行。menu を渡すと、その行のそのメニューが開いた形で描かれる */
export function PersonRow({
  r,
  menu,
  onRole,
  roleBusy,
  onMore,
  href,
  suspended,
  onResend,
  onRevoke,
  busy = false,
}: PersonRowProps) {
  const invited = Boolean(r.invitedLeft);
  const wait = busy ? { "aria-disabled": true as const } : {};
  return (
    <li className="k-inv-row k-f10m-row" data-invited={invited || undefined}>
      {/* 人の丸は人の色（tone.ts の personTone・v1.0.4・K-1434）。招待中は「？」のまま色を持たない */}
      <span
        className="k-inv-avatar"
        data-invited={invited || undefined}
        data-f7-tone={invited ? undefined : personTone(r.id)}
        aria-hidden="true"
      >
        {invited ? "？" : r.name.slice(0, 1)}
      </span>
      <span className="k-inv-who">
        <span className="k-inv-name">
          {invited ? r.email : href ? <Link href={href as Route}>{r.name}</Link> : r.name}
          {r.note ? <span className="k-inv-note">{r.note}</span> : null}
        </span>
        {invited && r.resent ? (
          <span className="k-inv-sub k-f10m-sent-sub" role="status">
            {`送り直しました ・ あと ${r.invitedLeft}`}
          </span>
        ) : (
          <span className="k-inv-sub">{invited ? `招待中 ・ あと ${r.invitedLeft}` : r.email}</span>
        )}
      </span>
      <span className="k-inv-role-cell">
        {invited ? (
          <Badge tone="progress">招待中</Badge>
        ) : (
          <RoleCell r={r} open={menu === "role"} onRole={onRole} busy={Boolean(roleBusy)} />
        )}
      </span>
      <span className="k-inv-state" data-tone={r.stateTone}>
        {invited ? "" : r.state}
      </span>
      <span className="k-f10m-last" data-away={r.lastUsedAway || undefined}>
        {invited ? null : (
          <>
            <small>最後に使った日</small>
            <span>{r.lastUsed}</span>
          </>
        )}
      </span>
      <span className="k-inv-more k-f10m-acts">
        {invited ? (
          <>
            {/* 押せる大きさは 32px 以上（スマホでも・D-154.13）＝ md */}
            <Button variant="outlined" {...wait} onClick={busy ? undefined : onResend}>
              送り直す
            </Button>
            <Button variant="ghost" {...wait} onClick={busy ? undefined : onRevoke}>
              取り消す
            </Button>
          </>
        ) : (
          <MoreCell r={r} open={menu === "more"} onMore={onMore} suspended={suspended} />
        )}
      </span>
    </li>
  );
}
