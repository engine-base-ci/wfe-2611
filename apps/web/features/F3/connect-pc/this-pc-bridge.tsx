// この PC の Bridge のカード（K-1512・下絵 parts-v105.tsx の ThisPcBridge を移し、押す手を足した）。
//   どの形を出すかは usable.ts の thisPcKindOf・値と押した結果は use-this-pc.ts。字・クラス名・data 属性・並びは下絵と同じ（突き合わせのセレクタが両方で当たる）
import type { ReactNode } from "react";
import { Button } from "@/components/k";
import type { Os } from "./connect-dialog";
import { RowNote } from "./pc-row-parts";
import { devMetaText, type CheckStep, type DevTarget, type ThisPcKind } from "./usable";
import { VerifySteps } from "./verify-steps";

/** 壊れた Bridge を入れ直す手順（OS ごと）。消すのは Bridge の本体だけで、Kaname に書いたことと預けたログイン情報は残る */
const BROKEN_STEPS: Record<Os, readonly string[]> = {
  mac: [
    "画面上のメニューバーの Kaname の印 →「終了」で Bridge を止める",
    "「アプリケーション」の Kaname Bridge をゴミ箱に入れる",
    "下のボタンで最新を受け取り、開いてアプリケーションに入れる",
    "この画面に戻ると、自分で気づいてつなぎます",
  ],
  win: [
    "画面右下の Kaname の印を右クリック →「終了」で Bridge を止める",
    "「設定」→「アプリ」→ Kaname Bridge →「アンインストール」",
    "下のボタンで最新を受け取り、開いて入れる",
    "この画面に戻ると、自分で気づいてつなぎます",
  ],
};

export interface ThisPcBridgeProps {
  kind: ThisPcKind;
  /** この PC の Bridge の版（読めなければ null） */
  version: string | null;
  /** 最新の版（版の比べの口の答え） */
  latest: string | null;
  /** 比べが同じ（「最新」と言ってよいか） */
  isLatest: boolean;
  os: Os;
  /** 置き換えの進み（updating） */
  steps: readonly CheckStep[];
  /** 答えを待っている間（押せる物は loading） */
  busy: boolean;
  /** update-failed の置き換えの失敗の文 */
  note: string | null;
  /** 受け取り（受け取る・手で入れ直す）の失敗の文（update-failed では置き換えの失敗の文の下に 2 つ目として出す） */
  takeNote: string | null;
  /** 開発用のカードの補足 */
  target: DevTarget;
  onConnect: () => void;
  onReplace: () => void;
  onTake: () => void;
  onOpen: () => void;
  onSwitch: () => void;
}

function Acts({ children }: { children: ReactNode }) {
  return <div className="k-pc-this-acts">{children}</div>;
}

function body(p: ThisPcBridgeProps): ReactNode {
  const take = p.os === "mac" ? "Mac 用を受け取る" : "Windows 用を受け取る";
  const latest = p.latest ?? p.version;
  const failNote = p.note ? <RowNote tone="danger">{p.note}</RowNote> : null;
  const takeNote = p.takeNote ? <RowNote tone="danger">{p.takeNote}</RowNote> : null;
  switch (p.kind) {
    case "same":
    case "same-unknown":
      return (
        <>
          <p className="k-pc-this-text">
            {p.kind === "same"
              ? `この PC に Bridge v${p.version} が入っています（最新）。`
              : `この PC に Bridge が入っています（${p.version ? `v${p.version}` : "版はまだ分かりません"}）。`}
            コードを打たずに、ボタン 1 つでつなげます。
          </p>
          <Acts>
            <Button className="k-pc-btn" loading={p.busy} onClick={p.onConnect}>
              この PC の Bridge につなぐ
            </Button>
          </Acts>
        </>
      );
    case "old":
      return (
        <>
          <p className="k-pc-this-text">
            この PC の Bridge は v{p.version} で、最新は v{latest} です。最新に置き換えてからつなぎます。
          </p>
          <p className="k-v105-meta">
            置き換えの間（1 分ほど）Bridge は止まります。書いたことと預けたログイン情報はそのまま残ります
          </p>
          <Acts>
            <Button className="k-pc-btn" loading={p.busy} onClick={p.onReplace}>
              最新に置き換えてつなぐ
            </Button>
          </Acts>
        </>
      );
    case "updating":
      return (
        <>
          <p className="k-pc-this-text">
            v{p.version} を v{latest} に置き換えています。この画面を開いたまま待ってください。
          </p>
          <VerifySteps label="置き換えの進み" steps={p.steps} />
          <Acts>
            <Button className="k-pc-btn" loading>
              置き換えています…
            </Button>
          </Acts>
        </>
      );
    case "update-failed":
      return (
        <>
          <p className="k-pc-this-text">
            この PC の Bridge は v{p.version} のままです（最新は v{latest}）。
          </p>
          {failNote}
          {takeNote}
          <Acts>
            <Button className="k-pc-btn" loading={p.busy} onClick={p.onReplace}>
              もう一度置き換える
            </Button>
            <Button variant="outlined" className="k-pc-btn" onClick={p.onTake}>
              {take}（手で入れ直す）
            </Button>
          </Acts>
        </>
      );
    case "broken":
      return (
        <>
          <p className="k-pc-this-text">
            Bridge は見つかりましたが、正しく動いていません。入れ直すと直ります。Kaname
            に書いたことと預けたログイン情報は消えません。
          </p>
          <ol className="k-v105-howto" aria-label="入れ直しの手順">
            {BROKEN_STEPS[p.os].map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ol>
          {takeNote}
          <Acts>
            <Button className="k-pc-btn" onClick={p.onTake}>
              {take}
            </Button>
          </Acts>
        </>
      );
    case "closed":
      return (
        <>
          <p className="k-pc-this-text">この PC で前に Bridge を見ましたが、いま開いていません。</p>
          <Acts>
            <Button className="k-pc-btn" onClick={p.onOpen}>
              Bridge を開く
            </Button>
          </Acts>
          <p className="k-v105-meta">開くと、この画面が自分で気づきます。開かないときは入れ直してください</p>
        </>
      );
    case "other-account":
      return (
        <>
          <p className="k-pc-this-text">
            この PC の Bridge（v{p.version}
            {p.isLatest ? "・最新" : ""}）は、別のアカウントとつながっています。
          </p>
          <Acts>
            <Button
              variant="danger"
              className="k-pc-btn"
              data-act="switch-account"
              loading={p.busy}
              onClick={p.onSwitch}
            >
              このアカウントに切り替える
            </Button>
          </Acts>
        </>
      );
    case "dev":
      return (
        <>
          <p className="k-pc-this-text">
            この PC に開発用の Bridge v{p.version} が入っています。本番の Bridge
            とは口とつなぎ先を分けて、別に動きます。
          </p>
          <p className="k-v105-meta">{devMetaText(p.target)}</p>
          <Acts>
            <Button className="k-pc-btn" loading={p.busy} onClick={p.onConnect}>
              開発用の Bridge につなぐ
            </Button>
          </Acts>
        </>
      );
  }
}

export function ThisPcBridge(p: ThisPcBridgeProps) {
  return (
    <section className="k-pc-card k-pc-this" aria-labelledby="pc-this-title" data-this-pc={p.kind}>
      <h2 id="pc-this-title">
        この PC の Bridge
        {p.kind === "dev" ? (
          <span className="k-pc-pill k-v105-tag" data-tone="progress">
            開発用
          </span>
        ) : null}
      </h2>
      {body(p)}
    </section>
  );
}
