"use client";
// ワークスペースを消す小窓（キャンバス EdDeleteWs）。消えるものを出す・先に書き出せる・名前を打って確かめる・本人確認・14 日は取り消せる。
//   値を受け取って描くだけ（口は呼ばない）。名前が合うまで足の主ボタンは押せない
import { Button, Dialog } from "@/components/k";
import "@/features/F10/invite/invite.css";
import "./ws.css";

export function DeleteWsDialog({ name, typed }: { name: string; typed: string }) {
  const matched = typed === name;
  return (
    <Dialog
      open
      title="ワークスペースを消す"
      subtitle={`${name} を消す ・ 消すと戻せません`}
      actions={
        <>
          <Button variant="outlined">やめる</Button>
          <Button variant="danger" disabled={!matched}>
            本人確認して消す手続きをする
          </Button>
        </>
      }
    >
      <div className="k-dialog-stack">
        <div className="k-dialog-caution">
          <p>消えるもの</p>
          <p>
            チケット 69 件・ナレッジ 24 ページ・取引先 4 社と先方の人・記録・預けたログイン情報・メンバー 5
            人の分身の記憶（このワークスペースの分）
          </p>
        </div>
        <ul className="k-f10w-bullets">
          <li>
            消す前に <a href="#export">すべてを書き出す</a>（チケット・ナレッジ・記録を zip で）
          </li>
          <li>先方の人（クライアントの場所）にも、使えなくなったことを知らせる</li>
          <li>メンバーのアカウントは消えない（ほかのワークスペースはそのまま）</li>
          <li>消す手続きから 14 日は取り消せる。そのあと完全に消える</li>
        </ul>
        <label className="k-field">
          <span className="k-label">確かめのため、ワークスペースの名前を打ってください</span>
          <input
            className="k-input"
            value={typed}
            placeholder={name}
            readOnly
            aria-invalid={typed !== "" && !matched ? true : undefined}
          />
          <span className="k-inv-sub">{matched ? "名前が合いました" : "名前が合うと押せる"}</span>
        </label>
      </div>
    </Dialog>
  );
}
