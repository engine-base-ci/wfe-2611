"use client";
// 日の小窓（キャンバス CalDay・K-481）：その日のチケットの一覧と、その日が期限のチケットを作る行。
//   一覧は開いた時に読む（K-1679：読み込み中・失敗・「もっと見る」は共通の部品。読むのは day-panel.tsx）。
//   期限を動かすときは理由が必須（D-151.11）：各行の「日を動かす」を開くと、動かす先と理由の欄が出る（案）。理由は変更の 1 行に残り、担当者に知らせが出る。
//   形は共通の小窓（components/k の Dialog）。開閉・戻り先は Dialog が持つ
import {
  Button,
  ColorTag,
  Dialog,
  ErrorState,
  LoadingBody,
  NoticeBox,
  TextArea,
  TextField,
  type ColorKey,
} from "@/components/k";
import { useState } from "react";
import "../../F4/ticket-list/ticket-list.css";
import "./calendar.css";
import { openItemClick } from "./calendar-grid";
import { MoreRow, type MoreRowProps } from "./more-row";

export interface DayItem {
  number: string;
  title: string;
  /** 種別の名前と色の鍵（colorOf の答え・K-1624） */
  kind: string;
  kindColor: ColorKey;
  /** 状態の名前と色の鍵 */
  stage: string;
  stageColor: ColorKey;
  /** 担当者の名前（理由の補足「担当の〇〇さんに知らせる」） */
  owner: string;
  href?: string;
}

/** 開いている「日を動かす」 */
export interface DayMove {
  number: string;
  /** 動かす先（input[type=date] の値） */
  to: string;
  reason: string;
  /** 理由が空などの誤り（欄の赤い字） */
  reasonError?: string | null;
  /** 動かす先の誤り（今日より前・欄の赤い字） */
  toError?: string | null;
  /** 口が断った・落ちた（editor の上の赤い箱） */
  notice?: string | null;
  /** 送っている間（押し直しを止める） */
  busy?: boolean;
  /** 「動かす」を押せない訳（aria-disabled・title） */
  submitDisabled?: string | undefined;
}

/** 日を動かす editor の動き（無ければ描くだけ＝モック） */
export interface DayMoveActs {
  onMoveOpen: (number: string) => void;
  onTo: (to: string) => void;
  onReason: (reason: string) => void;
  onSubmit: () => void;
  onCancel: () => void;
}

export interface DayDialogProps {
  open: boolean;
  onOpenChange?: (open: boolean) => void;
  /** 「11/5（木）」 */
  title: string;
  /** その日のマイルストーンなど（「セイコー様の締め」） */
  note?: string;
  items: readonly DayItem[];
  /** その日の一覧を読んでいる（K-1679） */
  loading?: boolean;
  /** その日の一覧が読めなかった */
  failed?: { code: string; onRetry: () => void };
  /** 続きがある・続きが読めなかった */
  more?: MoreRowProps;
  moving?: DayMove;
  /** 日を動かす editor の動き（本番の画面が渡す） */
  acts?: DayMoveActs;
  /** 項目を押した（番号・窓で開く・修飾キーつきは href のまま・K-1412） */
  onOpenItem?: (number: string) => void;
  /** 「この日が期限のチケットを作る」の動き（K-1961・無ければ押せない形＝モック） */
  create?: DayCreate;
}

/** 下の「作る」の行：押すと題名を渡す。off は押せない訳（過ぎた日） */
export interface DayCreate {
  onCreate: (title: string) => void;
  off?: string | undefined;
}

const NEW_LABEL = "この日が期限のチケットを作る";
function NewRow({ create }: { create?: DayCreate | undefined }) {
  const [title, setTitle] = useState("");
  const live = create && !create.off ? create : null;
  return (
    <form
      className="k-f7-calendar-day-new"
      onSubmit={(e) => {
        e.preventDefault();
        live?.onCreate(title);
      }}
    >
      <input
        className="k-input"
        name="title"
        aria-label={NEW_LABEL}
        placeholder={NEW_LABEL}
        {...(live ? { value: title, onChange: (e) => setTitle(e.target.value) } : { disabled: true })}
      />
      <Button
        type="submit"
        variant="outlined"
        {...(live ? {} : { "aria-disabled": true })}
        {...(create?.off ? { title: create.off } : {})}
      >
        作る
      </Button>
    </form>
  );
}

function MoveEditor({ item, move, acts }: { item: DayItem; move: DayMove; acts?: DayMoveActs | undefined }) {
  const off = move.submitDisabled;
  return (
    <div className="k-f7-calendar-move">
      {move.notice ? <NoticeBox>{move.notice}</NoticeBox> : null}
      <TextField
        name="to"
        label="動かす先"
        type="date"
        error={move.toError ?? null}
        {...(acts ? { value: move.to, onChange: (e) => acts.onTo(e.target.value) } : { defaultValue: move.to })}
      />
      <TextArea
        name="reason"
        label="理由"
        required
        {...(item.owner ? { hint: `やり取りに残り、担当の${item.owner}さんに知らせる` } : {})}
        error={move.reasonError ?? null}
        rows={2}
        {...(acts
          ? { value: move.reason, onChange: (e) => acts.onReason(e.target.value) }
          : { defaultValue: move.reason })}
      />
      <div className="k-f7-calendar-move-acts">
        <Button variant="outlined" size="sm" {...(acts ? { onClick: acts.onCancel } : {})}>
          やめる
        </Button>
        <Button
          size="sm"
          loading={Boolean(move.busy)}
          {...(off ? { "aria-disabled": true, title: off } : {})}
          {...(acts ? { onClick: () => !off && acts.onSubmit() } : {})}
        >
          動かす
        </Button>
      </div>
    </div>
  );
}

/** 1 件の行：種別のタグ・題名（押すと窓で開く）・状態のタグ・日を動かす */
export function DayRow({
  item: i,
  expanded = false,
  onMoveOpen,
  onOpenItem,
}: {
  item: DayItem;
  /** この行の「日を動かす」を開いているか */
  expanded?: boolean;
  onMoveOpen?: (number: string) => void;
  onOpenItem?: (number: string) => void;
}) {
  return (
    <div className="k-f7-calendar-day-row">
      {i.kind ? (
        <ColorTag color={i.kindColor} size="sm">
          {i.kind}
        </ColorTag>
      ) : null}
      <a className="k-f7-calendar-day-main" href={i.href ?? "#"} {...openItemClick(i.number, onOpenItem)}>
        <span className="k-list-dim">{i.number}</span> {i.title}
      </a>
      {i.stage ? (
        <ColorTag color={i.stageColor} size="sm">
          {i.stage}
        </ColorTag>
      ) : null}
      <button
        type="button"
        className="k-list-tool"
        aria-expanded={expanded}
        aria-label={`${i.number} の日を動かす`}
        {...(onMoveOpen ? { onClick: () => onMoveOpen(i.number) } : {})}
      >
        日を動かす
      </button>
    </div>
  );
}

export function DayDialog({
  open,
  onOpenChange,
  title,
  note,
  items,
  loading,
  failed,
  more,
  moving,
  acts,
  onOpenItem,
  create,
}: DayDialogProps) {
  return (
    <Dialog open={open} onOpenChange={(o) => onOpenChange?.(o)} title={title} {...(note ? { subtitle: note } : {})}>
      <ul className="k-f7-calendar-day-list">
        {items.map((i) => (
          <li key={i.number}>
            <DayRow
              item={i}
              expanded={moving?.number === i.number}
              {...(acts ? { onMoveOpen: acts.onMoveOpen } : {})}
              {...(onOpenItem ? { onOpenItem } : {})}
            />
            {moving?.number === i.number ? <MoveEditor item={i} move={moving} acts={acts} /> : null}
          </li>
        ))}
      </ul>
      {loading ? <LoadingBody shape="lines" /> : null}
      {failed ? <ErrorState code={failed.code} acts={[failed.onRetry]} /> : null}
      {more ? <MoreRow {...more} /> : null}
      <NewRow create={create} />
      <p className="k-f7-calendar-day-hint">チケットをほかの日へつかんで動かすと、期限が変わる（確かめる小窓が出る）</p>
    </Dialog>
  );
}
