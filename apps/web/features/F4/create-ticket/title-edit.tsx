"use client";
// 詳細の題名をその場で直す（K-1458・R15・D-150.34）。見出し（頁 h1・窓 h2）の中の「題名」の欄（K-1450 の InlineTitle）に、送る動きを渡す。
//   決まりは作るときと同じ：前後の空白（全角も）だけ落とし、NFKC で整えない。字数は生の字（[...s].length）で 1〜200。
//   空・201 字以上は送らず題名の下に文（欄は開いたまま）。前と同じ字は送らない。送るのは updateTicket に { title } を 1 回（K-1456）・200 なら詳細を読み直す。
//   断り（items/prop-reject.ts）：422 の欄 title は題名の下・403 とほかは知らせを出して元の字に戻す。書けない人（can.actual が偽）は字だけ
import type { ReactNode } from "react";
import { notify } from "@/components/k";
import { InlineTitle, type CommitResult } from "@/features/F4/doc/notion/notion-parts";
import type { CallErr } from "@/lib/api/call";
import { rejectOf } from "@/features/F4/items/prop-reject";
import { usePropSave } from "@/features/F4/items/use-prop-save";

const TITLE_MAX = 200;
const TITLE_EMPTY = "題名を入れてください";
const TITLE_LONG = `題名は ${TITLE_MAX} 文字までです`;

const rejectTitle = (r: CallErr) => rejectOf(r, "title");

/** 書いた字の確かめ（作るときと同じ）。通れば null */
export function titleProblem(title: string): string | null {
  if (title === "") return TITLE_EMPTY;
  if ([...title].length > TITLE_MAX) return TITLE_LONG;
  return null;
}

export interface TitleEditProps {
  ticketId: string;
  /** 今の題名（getTicket の ticket.title） */
  title: string;
  /** 書けるか（getTicket の can.actual） */
  canEdit: boolean;
  reload: () => Promise<void>;
  /** 見出しの段（頁 1・窓 2） */
  level: 1 | 2;
  /** 見出しの id（区画の aria-labelledby が指す） */
  id: string;
  className?: string;
}

export function TitleEdit(p: TitleEditProps): ReactNode {
  const { save } = usePropSave(p.ticketId, p.reload, rejectTitle);
  const commit = async (raw: string): Promise<CommitResult> => {
    const title = raw.trim();
    const problem = titleProblem(title);
    if (problem) return { kind: "field", text: problem };
    if (title === p.title) return { kind: "ok", text: title };
    const r = await save({ title });
    if (r.kind === "ok") return { kind: "ok", text: title };
    if (r.kind === "field") return { kind: "field", text: r.text };
    // ほかの欄を送っている途中（送らなかった）：文は出さず欄を開いたままにする
    if (r.kind === "busy") return { kind: "field", text: "" };
    notify(r.text, { type: "error" });
    return { kind: "revert" };
  };
  return (
    <InlineTitle
      value={p.title}
      level={p.level}
      id={p.id}
      editable={p.canEdit}
      onCommit={commit}
      {...(p.className ? { className: p.className } : {})}
    />
  );
}
