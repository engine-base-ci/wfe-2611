"use client";
// PC をつなぐの小窓（K-230・キャンバス EdPC）。小窓の型（components/k/dialog.tsx）を使う：置き場（上から 60px）・影・余白は型のまま、
//   幅は size="connect"（580）・題は h1（小窓が開くと後ろが読み上げの木から外れ、読み上げの h1 を小窓の題 1 つにする）・頭の補足は subtitle。
//   本文は 3 段（丸・題・説明）と共用の PC の注意、足は「あとで」だけ。開いたときのフォーカスは足の最初のボタン（「あとで」）。
//   待っている印（橙の点と「アプリからの返事を待っています…」）は 2 段目（コードの段）の「10 分で切れる…新しいコード」の下に状態の 1 行で出す
//   （代表の答え answer=8d3ada64dcbd・2026-11-20：足の帯ではない。待っているのはアプリがこのコードを受け取ること・K-374）
//   接続コードの 1 字ずつの箱は inline の箱で並べる（innerText を改行の無い 6 字にする・staging と m2 が読む）
//   takeHelp：受け取る段（1 段目）に受け取った後に差す物（受け取りの知らせと OS の警告の越え方・take-help.tsx）。受け取る前は受け取るボタン（InstallerPick）
//   K-1512（下絵 v105-web-*）：1 段目は端末の OS を見た受け取るボタン（字のリンクを替えた）。2 段目はアプリがコードを受け取ったら ✓。
//   3 段目は「確かめる（1 往復）」の進み（check）と、通らなかったときの直し方（checkFix）
import { useState, type ReactNode } from "react";
import { Button, Dialog } from "@/components/k";
import { InstallerPick } from "./installer-pick";
import { RowNote } from "./pc-row-parts";
import { PAIRED_TEXT, type CheckStep, type Device3 } from "./usable";
import { VerifySteps } from "./verify-steps";

export type Os = "mac" | "win";

interface StepProps {
  n: number;
  /** done＝済（緑の ✓）・now＝今の段（紺の番号）・todo＝まだ（灰） */
  state: "done" | "now" | "todo";
  title: string;
  children: ReactNode;
}
function Step({ n, state, title, children }: StepProps) {
  return (
    <li>
      <span className="k-step-dot" data-state={state} aria-hidden="true">
        {state === "done" ? "✓" : n}
      </span>
      <div className="k-step-main">
        <h2 className="k-step-title">{title}</h2>
        <div className="k-step-desc">{children}</div>
      </div>
    </li>
  );
}

export interface ConnectDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** 今の接続コード（まだ無ければ null） */
  code: string | null;
  /** 新しいコードの答えを待っている間 */
  busy: boolean;
  /** 受け取りに成功した（1 段目を済にする） */
  received: boolean;
  onTake: (os: Os) => void;
  onNewCode: () => void;
  /** 小窓の中に出す知らせ（受け取りの結果・待って・失敗） */
  notice?: ReactNode;
  /** 受け取る段の中に差す物（受け取った後の知らせと OS の警告の越え方・K-374・K-1512） */
  takeHelp?: ReactNode;
  /** 端末の OS（受け取るボタンを 1 つにする・分からなければ 2 つ） */
  device?: Device3;
  /** 受け取りの失敗の文（1 段目の中に出す） */
  takeError?: string | null;
  /** アプリがコードを受け取った（2 段目を済にする） */
  paired?: boolean;
  /** 1 往復の確かめの進み（無ければ 3 段目はまだ） */
  check?: readonly CheckStep[] | null;
  /** 3 段目の下に差す物（通らなかったときの直し方ともう一度確かめる） */
  checkFix?: ReactNode;
}

/** 橙の点つきの「アプリからの返事を待っています…」 */
function Wait() {
  return (
    <span className="k-pc-wait">
      <span className="k-wait-dot" aria-hidden="true" />
      アプリからの返事を待っています…
    </span>
  );
}

export function ConnectDialog({
  open,
  onOpenChange,
  code,
  busy,
  received,
  onTake,
  onNewCode,
  notice,
  takeHelp,
  device = "unknown",
  takeError = null,
  paired = false,
  check = null,
  checkFix,
}: ConnectDialogProps) {
  /** 「ほかの PC 用」を押した（2 つの形に替える） */
  const [other, setOther] = useState(false);
  const pick: Device3 = other ? "unknown" : device;
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      size="connect"
      titleLevel={1}
      title="PC をつなぐ"
      subtitle="分身はこの PC で動く。3 分ほど"
      actions={
        <>
          <Button variant="outlined" className="k-pc-btn" onClick={() => onOpenChange(false)}>
            あとで
          </Button>
        </>
      }
    >
      <ol className="k-steps">
        <Step n={1} state={received ? "done" : "now"} title="常駐アプリを入れる">
          Mac・Windows に入れる小さなアプリ。ブラウザを動かし、預けたログイン情報を入れる役目
          {received ? (
            takeHelp
          ) : (
            <InstallerPick device={pick} busy={busy} onTake={onTake} onOther={() => setOther(true)} />
          )}
          {takeError ? <RowNote tone="danger">{takeError}</RowNote> : null}
        </Step>
        <Step n={2} state={paired ? "done" : "now"} title="アプリにこのコードを入れる">
          {paired ? (
            <RowNote tone="ok">{PAIRED_TEXT}</RowNote>
          ) : (
            <CodeStep code={code} busy={busy} onNewCode={onNewCode} />
          )}
        </Step>
        <Step n={3} state={check ? "now" : "todo"} title="確かめる（1 往復）">
          自分の AI がこの PC で動き、確かめの仕事を 1 往復できたら「使える」になる
          {check ? <VerifySteps label="1 往復の確かめ" steps={check} /> : null}
          {checkFix}
        </Step>
      </ol>
      <div className="k-pc-shared-note">
        <b aria-hidden="true">!</b>
        <span>つなぐ PC は、あなたしか使わないものにする。共用の PC だと、ほかの人があなたの分身の作業を見られる</span>
      </div>
      {notice}
    </Dialog>
  );
}

/** 2 段目の中身：接続コードの 1 字ずつの箱・新しいコード・待っている印 */
function CodeStep({ code, busy, onNewCode }: { code: string | null; busy: boolean; onNewCode: () => void }) {
  return (
    <>
      {code ? (
        <span className="k-code" data-testid="pairing-code" aria-label="接続コード">
          {[...code].map((c, i) => (
            <span key={i} className="k-code-cell">
              {c}
            </span>
          ))}
        </span>
      ) : null}
      <span className="k-code-foot">
        <span>10 分で切れる ・ この PC 専用の鍵が作られ、ほかの PC からは使えない</span>
        <button
          type="button"
          className="k-pc-text-btn"
          data-act="new-code"
          disabled={busy}
          aria-busy={busy || undefined}
          onClick={onNewCode}
        >
          新しいコード
        </button>
      </span>
      <span className="k-pc-wait-line">
        <Wait />
      </span>
    </>
  );
}
