"use client";
// 本文の道具の小さな画面の下絵（段 5・K-567・K-568）：リンクの入力・文字の色のメニュー・表の道具・貼れなかったときの知らせ。
//   見た目だけ（値は props・口は呼ばない）。帯は本物の下絵の DocBar（画像は押せない形）。置く物は作る面の本文の欄に差し込む
import type { ReactNode } from "react";
import { Button, TextField } from "@/components/k";
import { BillTable, DocBar } from "./views";
import "./extra.css";

export type EditorPiece = "base" | "link" | "link-error" | "color" | "table" | "paste-fail";

const BAD_LINK = "http・https・mailto のリンクだけ使えます";
const COLORS: readonly { c: "red" | "teal" | "amber" | "none"; label: string }[] = [
  { c: "red", label: "赤" },
  { c: "teal", label: "青緑" },
  { c: "amber", label: "黄" },
  { c: "none", label: "色を外す" },
];

function LinkPop({ bad }: { bad: boolean }) {
  return (
    <div role="dialog" aria-label="リンク" className="k-f4d-pop k-f4d-pop-link" data-at="end">
      <p className="k-f4d-pop-title">リンク</p>
      <TextField
        label="リンク先"
        name="link_href"
        value={bad ? "javascript:alert(1)" : "https://www.seiko-shoji.example/invoice"}
        readOnly
        error={bad ? BAD_LINK : undefined}
      />
      <div className="k-f4d-pop-acts">
        <Button variant="ghost" size="sm">
          リンクを外す
        </Button>
        <Button size="sm">付ける</Button>
      </div>
    </div>
  );
}

function ColorMenu() {
  return (
    <div role="menu" aria-label="文字の色" className="k-f4d-pop k-f4d-menu" data-at="start">
      {COLORS.map((x, i) => (
        <button key={x.c} type="button" role="menuitem" data-active={i === 0}>
          <span className="k-f4d-dot" data-c={x.c} aria-hidden="true" />
          {x.label}
        </button>
      ))}
    </div>
  );
}

/** 表の中にいるときだけ出る『表の道具』。見出し行にいるので『行を消す』は押せない */
function TableBar() {
  return (
    <div role="toolbar" aria-label="表の道具" className="k-f4d-tbar">
      <Button variant="outlined" size="sm">
        行を足す
      </Button>
      <Button variant="outlined" size="sm" disabled>
        行を消す
      </Button>
      <Button variant="outlined" size="sm">
        列を足す
      </Button>
      <Button variant="outlined" size="sm">
        列を消す
      </Button>
      <Button variant="outlined" size="sm">
        表を消す
      </Button>
    </div>
  );
}

function Doc({ piece }: { piece: EditorPiece }) {
  const sel = (t: string): ReactNode => (piece === "color" || piece === "link" || piece === "link-error" ? <span className="k-f4d-sel">{t}</span> : t);
  return (
    <>
      <h2>目的</h2>
      <p>セイコー商事に 11 月分の請求を間違いなく届ける。</p>
      <h2>前提と制約</h2>
      <p>
        <b>支払期日は 12/15</b>。{piece === "color" ? sel("月末の締めを過ぎると翌月分になる") : "月末の締めを過ぎると翌月分になる"}ので、今週中に送る。
      </p>
      <BillTable caret={piece === "table"} />
      <h2>参考</h2>
      <p>{piece === "link" || piece === "link-error" ? sel("先月の請求書の見本") : "先月の請求書の見本"}を見て書式をそろえる。</p>
    </>
  );
}

/** 作る面の本文の欄に差し込む（本文の道具の小さな画面を開いた形） */
export function EditorDemo({ piece }: { piece: EditorPiece }) {
  const active = piece === "link" || piece === "link-error" ? "リンク" : piece === "color" ? "文字の色" : piece === "table" ? "表" : undefined;
  return (
    <div className="k-f4d-ed2">
      <div className="k-f4d-editor">
        <div className="k-f4d-barwrap">
          <DocBar note="Markdown を貼ると変換します" imageOff {...(active ? { active } : {})} />
          {piece === "link" || piece === "link-error" ? <LinkPop bad={piece === "link-error"} /> : null}
          {piece === "color" ? <ColorMenu /> : null}
        </div>
        {piece === "table" ? <TableBar /> : null}
        <div className="k-f4d-doc" aria-label="本文">
          <div className="k-f4d-big">
            <Doc piece={piece} />
          </div>
        </div>
        {piece === "paste-fail" ? (
          <p role="status" className="k-f4d-editnote">
            貼る文が大きすぎるか入れ子が深すぎるため、貼れませんでした
          </p>
        ) : null}
      </div>
    </div>
  );
}
