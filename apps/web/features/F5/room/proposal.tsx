"use client";
// AI の案のカード（チケットを作る画面の右の会話・K-777）。AI がチケットの題・本文・確認項目の案を会話の中に出し、
//   人は［全部使う］か［選んで使う（欄ごとにチェック）］で左の欄に入れる。使った後は「欄に入りました」の印だけを残す。値を受け取って描くだけ
import { Badge, Button } from "@/components/k";
import "./room.css";

export interface ProposalItem {
  key: string;
  /** 欄の名前（題名・本文・確認項目） */
  label: string;
  /** 案の中身（1〜2 行） */
  preview: string;
  /** 選んで使うとき、最初からチェックが付いているか */
  checked?: boolean;
  /** 使い終わった後の状態：入った／使わなかった */
  result?: "in" | "skipped";
}

export interface Proposal {
  /** open＝まだ使っていない／select＝欄ごとに選んでいる／all＝全部使った／some＝選んで使った */
  mode: "open" | "select" | "all" | "some";
  items: readonly ProposalItem[];
}

const HEAD: Record<Proposal["mode"], string> = {
  open: "まだ欄には入っていません",
  select: "使う欄にチェックを付けてください",
  all: "全部の欄に入りました",
  some: "選んだ欄に入りました",
};

/** 丸・四角の選択と、その字の 1 行目を同じ高さの中心にそろえる 1 つの小さな部品（字は 1 行にする） */
export function ChoiceRow({ label, checked = false, kind = "checkbox" }: { label: string; checked?: boolean; kind?: "checkbox" | "radio" }) {
  return (
    <label className="k-room-choice">
      <input type={kind} defaultChecked={checked} />
      <span>{label}</span>
    </label>
  );
}

export function ProposalCard({ proposal }: { proposal: Proposal }) {
  const { mode, items } = proposal;
  const done = mode === "all" || mode === "some";
  const picked = items.filter((i) => i.checked).length;
  return (
    <article className="k-room-prop" aria-label="AI の案" data-mode={mode}>
      <header className="k-room-prop-head">
        <Badge tone="ai">案</Badge>
        <b>チケットの案</b>
        <span>{HEAD[mode]}</span>
      </header>
      <ul className="k-room-prop-list">
        {items.map((it) => (
          <li key={it.key} data-result={it.result}>
            {mode === "select" ? (
              <ChoiceRow label={it.label} checked={it.checked ?? false} />
            ) : (
              <span className="k-room-prop-name">
                {it.label}
                {done ? (
                  <small data-result={it.result}>{it.result === "in" ? "欄に入りました" : "使っていません"}</small>
                ) : null}
              </span>
            )}
            <p className="k-room-prop-val">{it.preview}</p>
          </li>
        ))}
      </ul>
      {done ? null : (
        <footer className="k-room-prop-acts">
          {mode === "select" ? (
            <>
              <Button size="sm" variant="primary">{`選んだ欄を使う（${picked} 件）`}</Button>
              <Button size="sm" variant="outlined">
                やめる
              </Button>
            </>
          ) : (
            <>
              <Button size="sm" variant="primary">
                全部使う
              </Button>
              <Button size="sm" variant="outlined">
                選んで使う
              </Button>
            </>
          )}
        </footer>
      )}
    </article>
  );
}
