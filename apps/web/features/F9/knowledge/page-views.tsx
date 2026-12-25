"use client";
// ナレッジのページ（右）。題名・1 行の説明・本文。印と操作は全部ページの上の帯か「…」に置く。
//   見た目だけ（値は props・口は呼ばない）
import { ArrowUpToLine, Copy, MoreHorizontal, Pencil, Share2, ShieldCheck } from "lucide-react";
import type { ReactNode } from "react";
import { Band, Button, Menu, MenuItem, MenuPopup, MenuTrigger, TextField } from "@/components/k";
import type { Doc } from "@kaname/contracts";
import { DocEditor, DocView } from "@/features/F4/doc/editor";
import type { MoreItem, PageAct, PagePlace } from "./types";
import "./knowledge.css";
import "./knowledge-fixed.css";

/** 見た目だけなので、本文を打っても何もしない（口を呼ばない。つなぐのは画面の葉） */
const noop = (): void => undefined;

// ---------------------------------------------------------------- ページの頭（場所・印・操作）
function Place({ place }: { place: PagePlace }) {
  return (
    <p className="k-f9-place">
      <span className="k-f9-shelfchip" data-shelf={place.shelf}>
        {place.shelf === "company" ? "会社" : place.shelf === "group" ? `グループ：${place.shelfName}` : "自分"}
      </span>
      {place.folders.map((f) => (
        <span key={f} className="k-f9-place-f">
          {f}
        </span>
      ))}
    </p>
  );
}

/** 「必ず守る」の切り替え（付いているときは押し込んだ形） */
export function MustToggle({
  on,
  disabled,
  onClick,
  inert,
}: {
  on: boolean;
  disabled?: string | undefined;
  onClick?: (() => void) | undefined;
  /** 動きがまだ無い（押せない形） */
  inert?: boolean | undefined;
}) {
  return (
    <button
      type="button"
      className="k-f9-must"
      aria-pressed={on}
      {...(disabled
        ? { "aria-disabled": true, tabIndex: -1, title: disabled }
        : inert
          ? { "aria-disabled": true }
          : onClick
            ? { onClick }
            : {})}
    >
      <ShieldCheck size={14} aria-hidden="true" />
      必ず守る
    </button>
  );
}

export type { PageAct, MoreItem } from "./types";

/** 帯の操作と「…」の項目ごとの動き。渡したときだけ、動きの無い操作を押せない形（aria-disabled）にする。
 *  acts の鍵は部品の読み（must-on＝いま付いている＝押すと外す） */
export interface PageHandlers {
  acts: Partial<Record<PageAct, () => void>>;
  more: Partial<Record<MoreItem, () => void>>;
}

/** 渡した動き（無ければ押せない形）。handlers を渡さないとき（下絵）は今の見た目のまま */
function wired(handlers: PageHandlers | undefined, fn: (() => void) | undefined) {
  if (!handlers) return {};
  return fn ? { onClick: fn } : { "aria-disabled": true as const };
}

/** ページの上の帯の操作。主ボタンは 1 つ（書ける人は「直す」・読むだけの人は「写して直す」） */
export function PageActs({
  acts,
  moreOpen = false,
  handlers,
  mustBlocked,
}: {
  acts: readonly PageAct[];
  moreOpen?: boolean;
  handlers?: PageHandlers | undefined;
  /** 「必ず守る」を付けられない訳（押せない形にする・K-691） */
  mustBlocked?: string | undefined;
}) {
  const has = (a: PageAct): boolean => acts.includes(a);
  const canEdit = has("edit");
  const act = (a: PageAct) => wired(handlers, handlers?.acts[a]);
  const item = (m: MoreItem) =>
    handlers ? (handlers.more[m] ? { onSelect: handlers.more[m] } : { disabled: true }) : {};
  const mustKey: PageAct = has("must-on") ? "must-on" : "must-off";
  return (
    <div className="k-f9-acts">
      {has("must-on") || has("must-off") ? (
        <MustToggle
          on={has("must-on")}
          disabled={mustBlocked}
          inert={Boolean(handlers) && !handlers?.acts[mustKey]}
          onClick={handlers?.acts[mustKey]}
        />
      ) : null}
      {has("raise") ? (
        <Button variant="outlined" size="sm" icon={<ArrowUpToLine size={14} />} {...act("raise")}>
          上の棚に上げる
        </Button>
      ) : null}
      {has("share") ? (
        <Button variant="outlined" size="sm" icon={<Share2 size={14} />} {...act("share")}>
          グループを選んで共有
        </Button>
      ) : null}
      {has("copy") ? (
        <Button variant={canEdit ? "outlined" : "primary"} size="sm" icon={<Copy size={14} />} {...act("copy")}>
          写して直す
        </Button>
      ) : null}
      {canEdit ? (
        <Button size="sm" icon={<Pencil size={14} />} {...act("edit")}>
          直す
        </Button>
      ) : null}
      <Menu defaultOpen={moreOpen}>
        <MenuTrigger label="このページのほかの操作" className="k-btn k-f9-more">
          <MoreHorizontal size={16} aria-hidden="true" />
        </MenuTrigger>
        <MenuPopup>
          <MenuItem {...item("versions")}>前の版を見る</MenuItem>
          <MenuItem {...item("copy-link")}>リンクをコピー</MenuItem>
          {canEdit ? <MenuItem {...item("move")}>別のフォルダへ動かす</MenuItem> : null}
          {canEdit ? <MenuItem {...item("delete")}>消す…</MenuItem> : null}
        </MenuPopup>
      </Menu>
    </div>
  );
}

// ---------------------------------------------------------------- ページ（読む）
export interface PageViewProps {
  place: PagePlace;
  title: string;
  /** 1 行の説明（AI に渡す目次になる） */
  desc: string;
  acts: readonly PageAct[];
  /** 「必ず守る」が付いている */
  must?: boolean;
  /** 題名の下の帯（承認待ち・断られた・写し・共有された） */
  bands?: ReactNode;
  /** 足元の 1 行（最後に直した人・AI が開いた数） */
  foot: string;
  /** 「…」メニューを開いた形（下絵 kn-more） */
  moreOpen?: boolean;
  /** 本文（段 5 の文書の木。読む形は DocView） */
  doc: Doc;
  /** 帯の操作と「…」の動き（画面の入れ物が渡す。下絵は渡さない） */
  handlers?: PageHandlers | undefined;
  /** 「必ず守る」を付けられない訳（つまみは押せない形・頭の下に 1 行・K-691） */
  mustBlocked?: string | undefined;
}

export function PageView({
  place,
  title,
  desc,
  acts,
  must = false,
  bands,
  foot,
  moreOpen = false,
  doc,
  handlers,
  mustBlocked,
}: PageViewProps) {
  return (
    <article className="k-f9-card" aria-labelledby="kn-title">
      {/* 棚の名前・操作・題名は、本文を送っても上に残る（K-1880） */}
      <div className="k-f9-pin">
        <header className="k-f9-phead">
          <Place place={place} />
          <PageActs acts={acts} moreOpen={moreOpen} handlers={handlers} mustBlocked={mustBlocked} />
        </header>
        {mustBlocked ? <p className="k-f9-note">{mustBlocked}</p> : null}
        <h1 id="kn-title" className="k-f9-title">
          {title}
        </h1>
      </div>
      <p className="k-f9-desc">
        <span className="k-f9-desc-l">1 行の説明</span>
        {desc}
      </p>
      {must ? (
        <p className="k-f9-mustline">
          <ShieldCheck size={14} aria-hidden="true" />
          必ず守る：AI に毎回このページを全部渡します。チケットの確認項目にも入ります。
        </p>
      ) : null}
      {bands ? <div className="k-f9-bands">{bands}</div> : null}
      {/* 名前「本文」は region（section）の 1 つだけ。中の DocView には名前を付けない（同じ名前が 2 つになり、getByLabel が 1 つに決まらない・K682-UI-008） */}
      <section aria-label="本文">
        <DocView doc={doc} ariaLabel="" />
      </section>
      <footer className="k-f9-pfoot">{foot}</footer>
    </article>
  );
}

// ---------------------------------------------------------------- ページ（書いている）
/** 題名と 1 行の説明の上限（口も同じ・超えると 422） */
export const EDIT_FIELD_MAX = 200;

export interface PageEditProps {
  place: PagePlace;
  title: string;
  desc: string;
  saved: string;
  /** 本文（段 5 の文書の木。書く形は DocEditor） */
  doc: Doc;
  /** 以下は画面の葉（K-683）が渡す。渡さなければ今の形（下絵＝欄は読むだけ） */
  onTitle?: ((v: string) => void) | undefined;
  onDesc?: ((v: string) => void) | undefined;
  onDoc?: ((doc: Doc) => void) | undefined;
  onCancel?: (() => void) | undefined;
  onFinish?: (() => void) | undefined;
  /** 書き終えるの答えを待つ間 */
  busy?: boolean | undefined;
  /** 印の形（failed＝保存できなかった） */
  savedKind?: string | undefined;
  /** 題名の欄の下の文 */
  titleError?: string | null | undefined;
  /** 書き終えるを押せない（別の人が下書き中） */
  doneDisabled?: boolean | undefined;
  /** 赤い箱・帯を入れる所（頭の下） */
  notice?: ReactNode;
}

/** 書いている所。枠に色は付けない。道具の帯・自動保存・「やめる」「書き終える」だけ（段 5 の本文と同じ書き心地） */
export function PageEdit({
  place,
  title,
  desc,
  saved,
  doc,
  onTitle,
  onDesc,
  onDoc,
  onCancel,
  onFinish,
  busy = false,
  savedKind,
  titleError,
  doneDisabled = false,
  notice,
}: PageEditProps) {
  const field = (on: ((v: string) => void) | undefined) =>
    on
      ? { onChange: (e: { target: { value: string } }) => on(e.target.value), maxLength: EDIT_FIELD_MAX }
      : { readOnly: true };
  return (
    // DOM の並び＝Tab の順（題名 → 説明 → 本文の道具 → 本文 → やめる → 書き終える）。見た目の並びは下絵のまま（操作は頭の右・knowledge.css の order）
    <article className="k-f9-card k-f9-editcard" aria-label="ページを書いている">
      <header className="k-f9-phead">
        <Place place={place} />
      </header>
      {notice}
      <div className="k-f9-editfields">
        <TextField
          label="題名"
          name="kn_title"
          aria-label="題名"
          value={title}
          required
          error={titleError}
          {...(titleError ? { "aria-invalid": true } : {})}
          {...field(onTitle)}
        />
        <TextField
          label="1 行の説明"
          name="kn_desc"
          aria-label="1 行の説明"
          value={desc}
          {...field(onDesc)}
          description="AI は毎回、題名とこの 1 行だけを読み、要るときにページを開きます。何が書いてあるページかを 1 行で。"
        />
      </div>
      <DocEditor doc={doc} onChange={onDoc ?? noop} />
      <div className="k-f9-acts">
        <span className="k-f9-saved" role="status" {...(savedKind ? { "data-kind": savedKind } : {})}>
          {saved}
        </span>
        <Button variant="outlined" size="sm" {...(onCancel ? { onClick: onCancel } : {})}>
          やめる
        </Button>
        <Button size="sm" loading={busy} disabled={doneDisabled} {...(onFinish ? { onClick: onFinish } : {})}>
          書き終える
        </Button>
      </div>
    </article>
  );
}

// ---------------------------------------------------------------- ページの帯
/** 帯の中のボタンの動き（渡したときだけ、動きの無いボタンを押せない形にする） */
export interface BandHandlers {
  live: true;
  withdraw?: (() => void) | undefined;
  dismiss?: (() => void) | undefined;
  redo?: (() => void) | undefined;
  openOriginal?: (() => void) | undefined;
}
const bandBtn = (h: BandHandlers | undefined, fn: (() => void) | undefined, busy = false) =>
  h ? (fn ? { onClick: fn, disabled: busy } : { "aria-disabled": true as const }) : {};

/** 上の棚に上げるのを頼んだ（承認待ち） */
export function WaitingBand({
  to,
  who,
  at,
  handlers,
  canWithdraw = true,
  busy = false,
}: {
  to: string;
  who: string;
  at: string;
  handlers?: BandHandlers | undefined;
  /** 取り下げられる人か（false ならボタンを出さない・K-692） */
  canWithdraw?: boolean | undefined;
  /** 口の答えを待つ間（ボタンは押せない・K-692） */
  busy?: boolean | undefined;
}) {
  return (
    <Band
      tone="wait"
      title={`${to}の棚に上げるのを頼んでいます`}
      sub={`${who}の承認を待っています ・ ${at} に頼んだ`}
      acts={
        canWithdraw ? (
          <Button variant="outlined" size="sm" {...bandBtn(handlers, handlers?.withdraw, busy)}>
            取り下げる
          </Button>
        ) : undefined
      }
    />
  );
}

/** 断られた（理由つき） */
export function DeclinedBand({
  to,
  who,
  at,
  reason,
  handlers,
  busy = false,
}: {
  to: string;
  who: string;
  at: string;
  reason: string;
  handlers?: BandHandlers | undefined;
  /** 口の答えを待つ間（ボタンは押せない・K-692） */
  busy?: boolean | undefined;
}) {
  return (
    <Band
      tone="danger"
      title={`${to}の棚に上げるのを断られました`}
      sub={`${who} ・ ${at}`}
      acts={
        <>
          <Button variant="outlined" size="sm" {...bandBtn(handlers, handlers?.dismiss, busy)}>
            このお知らせを消す
          </Button>
          <Button variant="outlined" size="sm" {...bandBtn(handlers, handlers?.redo)}>
            直してもう一度頼む
          </Button>
        </>
      }
    >
      <p className="k-f9-reason">
        <b>理由</b>
        {reason}
      </p>
    </Band>
  );
}

/** 写し（どのページの写しかを出す。必ず守るのページは写しても上が効く）。
 *  upper（上が効く棚の名前・既定「会社」）・gone（元が消えた・見えない：題を替え「元のページを開く」を出さない）は画面の葉（K-693）が渡す */
export function CopyBand({
  from,
  must,
  handlers,
  upper = "会社",
  gone = false,
}: {
  from: string;
  must: boolean;
  handlers?: BandHandlers | undefined;
  upper?: string | undefined;
  gone?: boolean | undefined;
}) {
  return (
    <Band
      tone="info"
      title={gone ? "元のページは消えました" : `${from}の写しです`}
      sub="自分用に直せます。直しても、元のページは変わりません。"
      acts={
        gone ? undefined : (
          <Button variant="outlined" size="sm" {...bandBtn(handlers, handlers?.openOriginal)}>
            元のページを開く
          </Button>
        )
      }
    >
      {must ? (
        <p className="k-f9-reason">
          <b>上が効きます</b>
          元のページは「必ず守る」です。この写しと食い違う所は、{upper}のページが効きます。
        </p>
      ) : null}
    </Band>
  );
}

/** ほかのグループから共有されたページ（読むだけ） */
export function SharedBand({ from, writer }: { from: string; writer: string }) {
  return (
    <Band
      tone="plain"
      title={`${from}から共有されたページです`}
      sub={`元は 1 つです。${from}で直すと、ここにも同じ内容が出ます。直せるのは${writer}です。`}
    />
  );
}
