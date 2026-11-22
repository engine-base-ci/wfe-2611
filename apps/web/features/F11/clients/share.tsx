"use client";
// 取引先の「人と見せ方」（キャンバス CuShare）：先方の人の一覧・種別ごとの見せ方の既定・先方からの見え方（見本）。
//   値を受け取って描くだけ（口は呼ばない）。役割の ▾ は Menu（開いた形も作れる）。読むだけの人には役割も見せ方も字だけで出す
import { ChevronDown } from "lucide-react";
import { Badge, Button, Callout, Empty, Menu, MenuItem, MenuPopup, MenuTrigger } from "@/components/k";
import { CONTACTS, ROLE_TEXT, SHOW_ITEMS, type Contact, type ContactRole } from "./data";
import { Avatar } from "./parts";
import "./clients-page.css";
import "../choice.css";

function RoleMenu({ role, canChange, open }: { role: ContactRole; canChange: boolean; open?: boolean }) {
  if (!canChange) return <span className="k-f11c-role-text">{ROLE_TEXT[role]}</span>;
  return (
    <Menu defaultOpen={Boolean(open)}>
      <MenuTrigger className="k-f11c-role" label={`役割：${ROLE_TEXT[role]}`}>
        {ROLE_TEXT[role]} <ChevronDown size={12} aria-hidden="true" />
      </MenuTrigger>
      <MenuPopup className="k-f11c-menu">
        <MenuItem>
          <span className="k-f11c-mi">
            依頼できる<span className="k-f11c-sub-text">依頼を出し、見せた仕事と成果物を見て、検収に答える</span>
          </span>
        </MenuItem>
        <MenuItem>
          <span className="k-f11c-mi">
            見るだけ<span className="k-f11c-sub-text">見せた仕事を見るだけ</span>
          </span>
        </MenuItem>
        <MenuItem>
          <span className="k-f11c-mi">招待を送り直す</span>
        </MenuItem>
        <MenuItem className="k-f11c-danger">
          <span className="k-f11c-mi">外す</span>
        </MenuItem>
      </MenuPopup>
    </Menu>
  );
}

export function PeopleList({
  contacts = CONTACTS,
  canChange = true,
  menuOpenFor,
}: {
  contacts?: readonly Contact[];
  canChange?: boolean;
  /** 役割の箱を開いておく人（メール） */
  menuOpenFor?: string;
}) {
  if (contacts.length === 0)
    return (
      <Empty title="先方の人がまだいません" action={canChange ? <Button>＋ 先方の人を招く</Button> : undefined}>
        先方の人を招くと、クライアントの場所で依頼を出し、検収に答えられます。
      </Empty>
    );
  return (
    <ul className="k-f11c-people">
      {contacts.map((c) => (
        <li key={c.mail}>
          <Avatar initial={c.initial} tone="plum" />
          <span className="k-f11c-person">
            <b>{c.name}</b>
            <span className="k-f11c-sub-text">
              {c.mail} ・ {c.dept}
            </span>
          </span>
          <RoleMenu role={c.role} canChange={canChange} open={menuOpenFor === c.mail} />
          <span className={c.invited ? "k-f11c-tail k-f11c-tail-warn" : "k-f11c-tail"}>{c.tail}</span>
        </li>
      ))}
    </ul>
  );
}

const TONE = { 見せる: "success", 社内だけ: "neutral", 見せられない: "danger" } as const;

export function ShowTable({ canChange = true }: { canChange?: boolean }) {
  return (
    <>
      <div className="k-f11c-show-head">
        <h3 className="k-f11c-box-title">チケットで先方に見せるもの</h3>
        <span className="k-f11c-kind">
          種別{" "}
          {canChange ? (
            <Button size="sm" variant="outlined">
              タスク <ChevronDown size={12} aria-hidden="true" />
            </Button>
          ) : (
            <b>タスク</b>
          )}
        </span>
      </div>
      <p className="k-f11c-sub-text">
        既定はすべて社内だけ。ここで決めたものが、この取引先のチケットに最初から付く（チケットごとに変えられる）
      </p>
      <ul className="k-f11c-show">
        {SHOW_ITEMS.map((i) => (
          <li key={i.label}>
            <span className="k-f11c-show-label">
              {i.label}
              {i.note ? <span className="k-f11c-sub-text">{i.note}</span> : null}
            </span>
            {canChange && i.value !== "見せられない" ? (
              <Button size="sm" variant="outlined">
                {i.value} <ChevronDown size={12} aria-hidden="true" />
              </Button>
            ) : (
              <Badge tone={TONE[i.value]}>{i.value}</Badge>
            )}
          </li>
        ))}
      </ul>
    </>
  );
}

export function Preview() {
  return (
    <section className="k-f11c-preview" aria-label="先方からの見え方（見本）">
      <h3 className="k-f11c-box-title">先方からの見え方（見本）</h3>
      <div className="k-f11c-preview-card">
        <b>11月分の請求書を送る</b>
        <span className="k-f11c-sub-text">進み：確認中 ・ 期限 11/01</span>
        <span className="k-f11c-file">
          <span className="k-f11c-sub-mark" aria-hidden="true">
            P
          </span>
          請求書 No.2026-1101.pdf
        </span>
      </div>
      <p className="k-f11c-sub-text">社内のメモ・テスト仕様・決定ログ・分身の記録は出ない</p>
    </section>
  );
}

export function ShareBody({
  contacts,
  canChange = true,
  menuOpenFor,
  failed = false,
}: {
  contacts?: readonly Contact[];
  canChange?: boolean;
  menuOpenFor?: string;
  /** 見せ方を保存できなかった */
  failed?: boolean;
}) {
  return (
    <div className="k-f11c-share">
      <section className="k-f11c-box" aria-labelledby="f11c-people">
        <div className="k-f11c-show-head">
          <h2 id="f11c-people" className="k-f11c-box-title">
            先方の人
          </h2>
          {canChange ? <Button size="sm">＋ 先方の人を招く</Button> : null}
        </div>
        <PeopleList
          {...(contacts ? { contacts } : {})}
          canChange={canChange}
          {...(menuOpenFor ? { menuOpenFor } : {})}
        />
        {contacts && contacts.length === 0 ? null : (
          <p className="k-f11c-sub-text">同じ取引先の人は互いの依頼が見える。「見るだけ」の人は依頼を出せない</p>
        )}
      </section>
      <section className="k-f11c-box" aria-label="見せ方">
        {!canChange ? (
          <Callout tone="info">見せ方を変えられるのは、この取引先の担当の人です。ここでは読むだけです。</Callout>
        ) : null}
        {failed ? (
          <Callout tone="danger" title="見せ方を保存できませんでした">
            もう一度押してください。変えた内容は、この画面に残っています。
          </Callout>
        ) : null}
        <ShowTable canChange={canChange} />
      </section>
      <Preview />
    </div>
  );
}
