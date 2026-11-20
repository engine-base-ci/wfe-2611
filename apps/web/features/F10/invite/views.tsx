"use client";
// 招く（F10 の葉を段 9 の前に出す・代表の答え answer=56812da22008）の画面の部品（切る段の下絵・部品先行・枝 c/段9）。
//   キャンバス WsInvite（ワークスペースの管理 › メンバー の「＋ 招く」と、招くの小窓）と、契約 createInvitations（POST /api/v1/invitations）・
//   createInvitationLink（招待のリンク）から、導線と配置まで。口とはまだつながず、値を受け取って描くだけ。
//   メンバーの画面のうち、この葉が作るのは「並びを読む・招く・リンクを作る」だけ（勧め）。役割を変える ▾・「⋯」・＋ グループ・送り直す・
//   このグループに招く は F10 の残りの物で、キャンバスに在るのでグレーで押せない形で出す（answer=78cb822fc1f1）
//   画面に出る文は全部「仮」
import { X } from "lucide-react";
import { Band, BandLine, Badge, Button, Dialog, NoticeBox, Table, type Column } from "@/components/k";
import "./invite.css";

export interface MemberRow {
  id: string;
  name: string;
  email: string;
  group: string;
  role: string;
  /** 招待中（まだ入っていない）なら「あと N 日」 */
  invitedLeft?: string;
  self?: boolean;
}

const inert = { "aria-disabled": true, tabIndex: -1, title: "まだ使えません" } as const;

const COLUMNS: Column<MemberRow>[] = [
  {
    key: "name",
    header: "名前",
    cell: (r) => (
      <span className="k-inv-who">
        <span className="k-detail-avatar" aria-hidden="true">
          {r.invitedLeft ? "？" : r.name.slice(0, 1)}
        </span>
        <span className="k-inv-who-main">
          <span>{r.invitedLeft ? r.email : `${r.name}${r.self ? "（自分）" : ""}`}</span>
          <span className="k-inv-sub">{r.invitedLeft ? `招待中 ・ あと ${r.invitedLeft}` : r.email}</span>
        </span>
      </span>
    ),
  },
  { key: "group", header: "グループ", cell: (r) => r.group },
  {
    key: "role",
    header: "役割",
    cell: (r) =>
      r.invitedLeft ? (
        <Badge tone="progress">招待中</Badge>
      ) : (
        <Button variant="ghost" size="sm" {...inert}>
          {`${r.role} ▾`}
        </Button>
      ),
  },
  {
    key: "more",
    header: "操作",
    cell: (r) =>
      r.invitedLeft ? (
        <Button variant="outlined" size="sm" {...inert}>
          送り直す
        </Button>
      ) : (
        <Button variant="ghost" size="sm" aria-label="ほかの操作" {...inert}>
          ⋯
        </Button>
      ),
  },
];

/** メンバーの画面の本文（見出しの帯・上の 1 行・並び） */
export function MembersBody({ rows, sent }: { rows: readonly MemberRow[]; sent?: string }) {
  return (
    <section className="k-root k-page" aria-labelledby="members-title">
      <header className="k-page-head">
        <h1 id="members-title">メンバー</h1>
        <p className="k-page-sub">グループごとに並ぶ。招くのは管理者と、招く権限を付けた人</p>
        <div className="k-page-acts">
          <Button variant="outlined" {...inert}>
            ＋ グループ
          </Button>
          <Button>＋ 招く</Button>
        </div>
      </header>
      <div className="k-inv-body">
        {sent ? (
          <Band tone="ok" title={`${sent} に招待を送りました`} sub="メールが届き、7 日のあいだ入れます">
            <BandLine>入ると、その人の PC をつなぐ案内が出ます</BandLine>
          </Band>
        ) : null}
        <Table caption="メンバー" columns={COLUMNS} rows={[...rows]} rowKey={(r) => r.id} />
      </div>
    </section>
  );
}

export interface InviteValues {
  emails: readonly string[];
  group: string;
  role: string;
  message: string;
}
export interface InviteErrors {
  emails?: string;
}

/** 招くの小窓（キャンバス WsInvite）。リンクで招くは同じ小窓の下の段 */
export function InviteDialog({
  open,
  values,
  errors = {},
  notice,
  link,
}: {
  open: boolean;
  values: InviteValues;
  errors?: InviteErrors;
  /** 口が断ったとき（送りすぎ・調子が悪い）。書いた中身は消さない */
  notice?: string;
  /** 作った招待のリンク（7 日・1 回だけ） */
  link?: string;
}) {
  return (
    <Dialog
      title="招く"
      subtitle="メールが届き、7 日のあいだ入れる"
      open={open}
      actions={
        <>
          <Button variant="outlined">やめる</Button>
          <Button>招く</Button>
        </>
      }
    >
      <div className="k-dialog-stack">
        {notice ? <NoticeBox>{notice}</NoticeBox> : null}
        <div className="k-field">
          <span className="k-label">
            メール<span className="k-field-required"> 必須</span>
          </span>
          <div className="k-inv-chips" aria-invalid={errors.emails ? true : undefined}>
            {values.emails.map((m) => (
              <span key={m} className="k-inv-chip">
                {m}
                <button type="button" className="k-inv-chip-x" aria-label={`${m} を外す`}>
                  <X size={12} aria-hidden="true" />
                </button>
              </span>
            ))}
            <input
              className="k-inv-chip-input"
              aria-label="メールを足す"
              placeholder="続けて入れる・カンマで分ける"
              readOnly
            />
          </div>
          {errors.emails ? <span className="k-err">{errors.emails}</span> : null}
        </div>
        <div className="k-inv-pair">
          <label className="k-field">
            <span className="k-label">グループ</span>
            <select className="k-input" value={values.group} onChange={() => undefined}>
              <option>{values.group}</option>
            </select>
          </label>
          <label className="k-field">
            <span className="k-label">役割</span>
            <select className="k-input" value={values.role} onChange={() => undefined}>
              {["メンバー", "マネージャー", "閲覧のみ", "管理者"].map((r) => (
                <option key={r}>{r}</option>
              ))}
            </select>
          </label>
        </div>
        <label className="k-field">
          <span className="k-label">ひとこと（任意）</span>
          <textarea className="k-input" rows={2} value={values.message} readOnly />
        </label>
        <fieldset className="k-dialog-group">
          <legend>リンクで招く</legend>
          {link ? (
            <div className="k-inv-link">
              <input className="k-input" value={link} readOnly aria-label="招待のリンク" />
              <Button variant="outlined" size="sm">
                コピー
              </Button>
            </div>
          ) : (
            <Button variant="outlined" size="sm">
              招待のリンクを作る（7 日・1 回だけ）
            </Button>
          )}
          <p className="k-inv-sub">
            {link
              ? "リンクを知っている人が 1 回だけ入れます。7 日で使えなくなります"
              : "入ると、その人の PC をつなぐ案内が出る"}
          </p>
        </fieldset>
      </div>
    </Dialog>
  );
}
