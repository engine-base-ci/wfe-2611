"use client";
// メンバーの 1 人の画面の本文（段 11・F10・K-1702 で作り直し＝T-67）。値は props で受け取って描くだけ（口は呼ばない）。
//   並び：頭（だれか・止める・外す）→ 所属しているグループ（belong.tsx）→ 担当しているチケット（work.tsx）→ 分身とログイン → 最近の記録。
//   人ごとの「できること」は作らない（権限は役割と所属で決まる・D-154.10）。
//   「今月の実行・人ごとの枠」と「2 段階認証を戻す」は後のフェーズなので、出すが押せない形（D-145.9・D-154.3）
//   画面（K-819）が任意の props で渡す物：disabledActions（小窓の登録が無い操作は押せない形）・onAction・recordsDisabled・onRecords・belong。
//   渡さない呼び方（下絵）は見た目だけ。自分を開いたときは自分の title が disabledActions の「まだ使えません」より勝つ
import { ArrowLeft } from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import { useState, type ReactNode } from "react";
import { Avatar, Band, Button, Face, LoadingBody, SkelBar } from "@/components/k";
import { colorOf, type ColorKey } from "@/components/k/color-of";
import { Pill, RowButton, SettingCard, SettingNote, SettingRow } from "@/components/k/setting-parts";
import "@/features/F10/invite/invite.css";
import "@/features/F10/members/members.css";
import { BelongCard, SELF_GROUP, type BelongActs } from "./belong";
import type { CompanyFace, MemberDetailData } from "./types";
import { WorkCard } from "./work";
import "./member.css";
import "./member-detail.css";

/** 頭のいちばん上の「戻る」の行き先（メンバーの一覧・K-1900） */
const MEMBERS_HREF = "/members" as Route;

const SOON = { "aria-disabled": true, tabIndex: -1, title: "まだ使えません" } as const;
/** 読み込み中の頭のボタン（押せない形・答えの前は何も言わない・K-1405） */
const WAIT = { "aria-disabled": true, tabIndex: -1 } as const;

/** 画面の外の小窓で行う操作（兼ねる・止める・戻す・外す） */
export type Action = "also" | "suspend" | "resume" | "remove";

/** 自分を開いたとき押せない操作と、その title（部品が前から持つ自分の扱い） */
const SELF_TITLE: Partial<Record<Action, string>> = {
  suspend: "自分は止められません。抜けるのは自分の設定から",
  remove: "自分は外せません。抜けるのは自分の設定から",
  also: SELF_GROUP,
};
/** 自分のとき、焦点も当てない操作（K-820） */
const SELF_NO_FOCUS: readonly Action[] = ["also"];

interface ActCtx {
  self: boolean;
  off: readonly Action[];
  on: ((a: Action) => void) | undefined;
}

/** 操作のボタンに付ける物：自分 → 自分の title・登録が無い → まだ使えません・ほか → 押すと onAction */
function actOf(a: Action, c: ActCtx) {
  const selfTitle = c.self ? SELF_TITLE[a] : undefined;
  if (selfTitle)
    return SELF_NO_FOCUS.includes(a)
      ? ({ "aria-disabled": true, tabIndex: -1, title: selfTitle } as const)
      : ({ "aria-disabled": true, title: selfTitle } as const);
  if (c.off.includes(a)) return SOON;
  return { onClick: () => c.on?.(a) };
}

/** 人の写真（無い・読めないときは頭の 1 字の丸） */
function PersonFace({ d }: { d: MemberDetailData }) {
  const [broken, setBroken] = useState<string | null>(null);
  if (!d.photoUrl || broken === d.photoUrl) return <Avatar id={d.id} name={d.name} />;
  return <img className="k-f10n-photo" src={d.photoUrl} alt="" onError={() => setBroken(d.photoUrl ?? null)} />;
}

function Who({ d }: { d: MemberDetailData }) {
  return (
    <>
      <span className="k-f10n-face">
        <PersonFace d={d} />
      </span>
      <div className="k-f10n-who">
        <div className="k-f10n-name">
          <h1 id="member-title">{d.name}</h1>
          {d.self ? <Pill>自分</Pill> : null}
          {d.admin ? <Face look={{ kind: "role", name: "管理者" }} /> : null}
          {d.owner ? <Pill tone="success">ワークスペースを作った人</Pill> : null}
          {d.suspended ? <Pill tone="warning">止まっている</Pill> : null}
        </div>
        <p className="k-page-sub k-f10n-sub">
          <span>{d.email}</span>
          <span className="k-f10n-dot">&nbsp;・&nbsp;</span>
          <span>{`${d.since}から`}</span>
        </p>
      </div>
    </>
  );
}

/** 頭。d が null（人の答えの前）なら名前と補足は棒、ボタンは止まっていない人と同じ 2 つを押せない形で出す（K-1405） */
function Head({ d, c }: { d: MemberDetailData | null; c: ActCtx | null }) {
  const act = (a: Action) => (d && c ? actOf(a, c) : WAIT);
  return (
    <header className="k-page-head">
      {/* メンバーの一覧へ戻る（読み込み中も押せる・K-1900。前は上の帯のパンくずしか戻る道が無かった） */}
      <div className="k-f10n-back">
        <Link href={MEMBERS_HREF} className="k-btn" data-variant="ghost" data-size="sm">
          <span aria-hidden="true">
            <ArrowLeft size={14} />
          </span>
          メンバーの一覧へ戻る
        </Link>
      </div>
      {d ? (
        <Who d={d} />
      ) : (
        <>
          <h1 id="member-title" aria-label="読み込んでいます">
            <SkelBar w="short" />
          </h1>
          <p className="k-page-sub">
            <SkelBar w="half" />
          </p>
        </>
      )}
      <div className="k-page-acts">
        {d?.suspended ? null : (
          <Button variant="outlined" {...act("suspend")}>
            一時的に止める
          </Button>
        )}
        <Button variant="outlined" {...act("remove")}>
          ワークスペースから外す
        </Button>
      </div>
    </header>
  );
}

function AvatarCard({ d }: { d: MemberDetailData }) {
  return (
    <SettingCard title="分身" labelledBy="md-avatar">
      <SettingRow name={d.pcLine} />
      <SettingRow
        name={d.runsLine}
        detail="使った量は、あとで見られるようになります"
        disabled
        actions={
          <RowButton variant="ghost" {...SOON}>
            詳しく
          </RowButton>
        }
      />
      <SettingRow name={d.stuckLine} />
    </SettingCard>
  );
}

function LoginCard({ d }: { d: MemberDetailData }) {
  return (
    <SettingCard title="ログイン" labelledBy="md-login">
      <SettingRow name="入り方" detail={d.loginHow} />
      <SettingRow
        name="2 段階認証"
        detail={d.twofa}
        actions={
          d.twofaApp ? (
            <RowButton variant="ghost" {...SOON}>
              2 段階認証を戻す
            </RowButton>
          ) : undefined
        }
      />
      <SettingRow name="最後に入った" detail={d.lastLogin} />
      {d.twofaApp ? (
        <SettingNote>
          パスワードで入る人が認証アプリをなくしたときに 2 段階認証を戻す操作は、あとで使えるようになります
        </SettingNote>
      ) : null}
    </SettingCard>
  );
}

function RecordCard({ d, off, onRecords }: { d: MemberDetailData; off: boolean; onRecords: (() => void) | undefined }) {
  return (
    <SettingCard
      title="最近の記録"
      labelledBy="md-records"
      aside={
        <RowButton variant="ghost" {...(off ? SOON : { onClick: () => onRecords?.() })}>
          記録をすべて見る
        </RowButton>
      }
    >
      {d.records.map((r) => (
        <SettingRow key={r.when + r.text} name={r.text} detail={r.when} />
      ))}
    </SettingCard>
  );
}

const plainTone = (): ColorKey => colorOf(null);

export interface MemberPageProps {
  d: MemberDetailData;
  company: CompanyFace;
  /** グループの札の色（左のメニューと同じ色・渡さなければ 1 色） */
  toneOf?: (id: string) => ColorKey;
  /** 所属の区画で押せること */
  belong?: BelongActs;
  /** 上に出す知らせ（Callout など） */
  notice?: ReactNode;
  /** 押せない形にする操作（小窓の登録が無い物・aria-disabled・title「まだ使えません」・押しても何も起きない） */
  disabledActions?: readonly Action[];
  /** 操作のボタンを押したとき（押せない形のときは呼ばない） */
  onAction?: (a: Action) => void;
  /** 「記録をすべて見る」を押せない形にする（記録の画面がまだ無い） */
  recordsDisabled?: boolean;
  /** 「記録をすべて見る」を押したとき */
  onRecords?: () => void;
}

/** メンバーの 1 人の本文（頭・止まっている帯・5 つの区画） */
export function MemberPage({
  d,
  company,
  toneOf = plainTone,
  belong = {},
  notice,
  disabledActions = [],
  onAction,
  recordsDisabled = false,
  onRecords,
}: MemberPageProps) {
  const c: ActCtx = { self: d.self, off: disabledActions, on: onAction };
  return (
    <section className="k-root k-page k-me-page k-inv-page" aria-labelledby="member-title">
      <Head d={d} c={c} />
      <div className="k-f10d-body k-f10n-body">
        {notice}
        {d.suspended ? (
          <Band
            tone="wait"
            title="一時的に止まっています"
            sub={`入れなくなっていて、${d.short}のAI も止まっています。担当はそのままです`}
            acts={
              <Button variant="outlined" {...actOf("resume", c)}>
                戻す
              </Button>
            }
          />
        ) : null}
        <BelongCard d={d} company={company} toneOf={toneOf} acts={belong} also={actOf("also", c)} />
        <WorkCard d={d} />
        <div className="k-f10n-pair">
          <AvatarCard d={d} />
          <LoginCard d={d} />
        </div>
        <RecordCard d={d} off={recordsDisabled} onRecords={onRecords} />
      </div>
    </section>
  );
}

/** メンバーの 1 人の読み込み中（頭は棒と押せない形のボタン・区画の所だけ棒・K-1405） */
export function MemberLoading() {
  return (
    <section className="k-root k-page k-me-page k-inv-page" aria-labelledby="member-title">
      <Head d={null} c={null} />
      <div className="k-f10d-body">
        <LoadingBody shape="list" />
      </div>
    </section>
  );
}
