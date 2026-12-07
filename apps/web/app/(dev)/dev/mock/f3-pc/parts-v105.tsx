"use client";
// v1.0.5 の Bridge の下絵で足す部品（scope T3・下絵の係 mk1 が作り rd1 が前の下絵 f3-pc に移した）。本番の部品（components/k・features/F3/connect-pc）だけで組む。
//   ここに在る物は本番にまだ無い。作る段で features/F3/connect-pc/ に入れる（共通の部品の候補・印は result.md）：
//     VerifySteps      … 確かめの進み（1 往復の確かめ・置き換えの進み）。前の段の Claude Code を入れる途中（K-359 の install-progress の行）・
//                        ブラウザの確かめ（K-368 の BrowserFix の checking）と同じ「進みの行」なので共通の部品にする〔R-156〕
//     StatePill        … PC の札。今の 3 つ（つながっている・切れている・返事を待っています）に「確かめています」「使える」「使えない」を足す
//     ThisPcBridge     … この PC の Bridge のカード（今の ThisPcCard を版の比べで分ける：同じ／古い／置き換え中／置き換え失敗／壊れた／開いていない／開発用）
//     InstallerPick    … つなぐ小窓の 1 段目の受け取る（OS を見て 1 つを選ぶ・Mac は Universal 1 本・OS が分からなければ両方）
//     WinGuide         … 署名の無い Windows 用を開くときの警告の越え方（Windows の分。Mac は本番の OsWarning をそのまま使う・Mac もまだ署名なし answer=8ea5aef1bf4b・旧：Mac は署名と公証で警告が出ない）
//     ConnectDialogV105 … 今の ConnectDialog の 1 段目と 3 段目の中身を替えた形（題・幅・足・2 段目は今のまま）
import type { ReactNode } from "react";
import { Button, Dialog } from "@/components/k";
import { OsWarning, RowNote } from "@/features/F3/connect-pc/pc-row-parts";
import "./parts-v105.css";

/* ---------------- 確かめの進み ---------------- */

export type StepState = "done" | "now" | "todo" | "fail";
export interface CheckStep {
  text: string;
  state: StepState;
  /** 右に添える小さな字（かかった秒・版） */
  meta?: string;
}
const STEP_WORD: Record<StepState, string> = {
  done: "済み",
  now: "いま確かめています",
  todo: "まだ",
  fail: "通りませんでした",
};

export function VerifySteps({ steps, label }: { steps: readonly CheckStep[]; label: string }) {
  return (
    <ol className="k-v105-steps" aria-label={label}>
      {steps.map((s) => (
        <li key={s.text} data-state={s.state}>
          <span className="k-v105-mark" aria-hidden="true">
            {s.state === "done" ? "✓" : s.state === "fail" ? "!" : s.state === "now" ? <span className="k-spin" /> : ""}
          </span>
          <span>
            <span className="sr-only">{STEP_WORD[s.state]}：</span>
            {s.text}
            {s.meta ? <span className="k-v105-step-meta">{s.meta}</span> : null}
          </span>
        </li>
      ))}
    </ol>
  );
}

/** 1 往復の確かめの 3 つ（T1 の確かめの仕事）。at＝どこまで済んだか（0〜3）・fail＝その段で通らなかった */
export function roundTrip(at: 0 | 1 | 2 | 3, fail = false, metas: readonly (string | undefined)[] = []): CheckStep[] {
  const texts = ["Bridge が返事をした", "この PC で自分の AI が動く", "確かめの仕事が 1 往復した"];
  return texts.map((text, i) => {
    const state: StepState = i < at ? "done" : i === at ? (fail ? "fail" : "now") : "todo";
    const meta = metas[i];
    return meta ? { text, state, meta } : { text, state };
  });
}

/* ---------------- PC の札 ---------------- */

export type PcState = "checking" | "ready" | "asleep" | "failed" | "waiting";
const PILL: Record<PcState, { tone: string; text: string }> = {
  checking: { tone: "progress", text: "確かめています" },
  ready: { tone: "success", text: "使える" },
  asleep: { tone: "warning", text: "切れている" },
  failed: { tone: "danger", text: "使えない" },
  waiting: { tone: "neutral", text: "返事を待っています" },
};
export function StatePill({ state }: { state: PcState }) {
  return (
    <span className="k-pc-pill" data-tone={PILL[state].tone}>
      {PILL[state].text}
    </span>
  );
}

/* ---------------- この PC の Bridge のカード ---------------- */

export type ThisPcKind = "same" | "old" | "updating" | "update-failed" | "broken" | "closed" | "other-account" | "dev";
export type Os = "mac" | "win";

const LATEST = "1.0.5";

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
  os?: Os;
  /** 置き換えの進み（updating） */
  steps?: readonly CheckStep[];
}

export function ThisPcBridge({ kind, version, os = "mac", steps }: ThisPcBridgeProps) {
  const take = os === "mac" ? "Mac 用を受け取る" : "Windows 用を受け取る";
  let body: ReactNode = null;
  switch (kind) {
    case "same":
      body = (
        <>
          <p className="k-pc-this-text">
            この PC に Bridge v{version} が入っています（最新）。コードを打たずに、ボタン 1 つでつなげます。
          </p>
          <div className="k-pc-this-acts">
            <Button className="k-pc-btn">この PC の Bridge につなぐ</Button>
          </div>
        </>
      );
      break;
    case "old":
      body = (
        <>
          <p className="k-pc-this-text">
            この PC の Bridge は v{version} で、最新は v{LATEST} です。最新に置き換えてからつなぎます。
          </p>
          <p className="k-v105-meta">
            置き換えの間（1 分ほど）Bridge は止まります。書いたことと預けたログイン情報はそのまま残ります
          </p>
          <div className="k-pc-this-acts">
            <Button className="k-pc-btn">最新に置き換えてつなぐ</Button>
          </div>
        </>
      );
      break;
    case "updating":
      body = (
        <>
          <p className="k-pc-this-text">
            v{version} を v{LATEST} に置き換えています。この画面を開いたまま待ってください。
          </p>
          <VerifySteps label="置き換えの進み" steps={steps ?? []} />
          <div className="k-pc-this-acts">
            <Button className="k-pc-btn" loading>
              置き換えています…
            </Button>
          </div>
        </>
      );
      break;
    case "update-failed":
      body = (
        <>
          <p className="k-pc-this-text">
            この PC の Bridge は v{version} のままです（最新は v{LATEST}）。
          </p>
          <RowNote tone="danger">
            置き換えられませんでした。受け取りが途中で切れました。もう一度押すか、手で入れ直してください
          </RowNote>
          <div className="k-pc-this-acts">
            <Button className="k-pc-btn">もう一度置き換える</Button>
            <Button variant="outlined" className="k-pc-btn">
              {take}（手で入れ直す）
            </Button>
          </div>
        </>
      );
      break;
    case "broken":
      body = (
        <>
          <p className="k-pc-this-text">
            Bridge は見つかりましたが、正しく動いていません。入れ直すと直ります。Kaname
            に書いたことと預けたログイン情報は消えません。
          </p>
          <ol className="k-v105-howto" aria-label="入れ直しの手順">
            {BROKEN_STEPS[os].map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ol>
          <div className="k-pc-this-acts">
            <Button className="k-pc-btn">{take}</Button>
          </div>
        </>
      );
      break;
    case "closed":
      body = (
        <>
          <p className="k-pc-this-text">この PC で前に Bridge を見ましたが、いま開いていません。</p>
          <div className="k-pc-this-acts">
            <Button className="k-pc-btn">Bridge を開く</Button>
          </div>
          <p className="k-v105-meta">開くと、この画面が自分で気づきます。開かないときは入れ直してください</p>
        </>
      );
      break;
    case "other-account":
      body = (
        <>
          <p className="k-pc-this-text">この PC の Bridge（v{version}・最新）は、別のアカウントとつながっています。</p>
          <div className="k-pc-this-acts">
            <Button variant="danger" className="k-pc-btn" data-act="switch-account">
              このアカウントに切り替える
            </Button>
          </div>
        </>
      );
      break;
    case "dev":
      body = (
        <>
          <p className="k-pc-this-text">
            この PC に開発用の Bridge v{version} が入っています。本番の Bridge とは口とつなぎ先を分けて、別に動きます。
          </p>
          <p className="k-v105-meta">つなぎ先 localhost:3000 ・ 口 38618 ・ 本番の Bridge（口 38617）には触りません</p>
          <div className="k-pc-this-acts">
            <Button className="k-pc-btn">開発用の Bridge につなぐ</Button>
          </div>
        </>
      );
      break;
  }
  return (
    <section className="k-pc-card k-pc-this" aria-labelledby="pc-this-title" data-this-pc={kind}>
      <h2 id="pc-this-title">
        この PC の Bridge
        {kind === "dev" ? (
          <span className="k-pc-pill k-v105-tag" data-tone="progress">
            開発用
          </span>
        ) : null}
      </h2>
      {body}
    </section>
  );
}

/* ---------------- 受け取る（1 段目） ---------------- */

/** 見分けた端末。Mac は Universal 1 本（Apple シリコンも Intel も同じ 1 本・D-191.4）なのでチップは見ない。unknown＝OS が分からない（Linux など） */
export type Device = "mac" | "win" | "unknown";

export function InstallerPick({ device, busy = false }: { device: Device; busy?: boolean }) {
  if (device === "unknown")
    return (
      <>
        <div className="k-v105-take">
          <Button variant="outlined" className="k-pc-btn" data-take="mac">
            Mac 用
          </Button>
          <Button variant="outlined" className="k-pc-btn" data-take="win">
            Windows 用
          </Button>
        </div>
        <p className="k-v105-take-meta">この PC の種類が分からないので、使う PC に合う方を選んでください</p>
      </>
    );
  const label = device === "win" ? "Windows 用を受け取る" : "Mac 用を受け取る";
  const meta =
    device === "mac"
      ? "Apple シリコンと Intel のどちらの Mac でも動きます"
      : "Windows 10・11（64 ビット）用を選びました";
  return (
    <>
      <div className="k-v105-take">
        <Button className="k-pc-btn" data-take={device} loading={busy}>
          {label}
        </Button>
      </div>
      <p className="k-v105-take-meta">
        {meta} ・{" "}
        <button type="button" className="k-v105-link">
          ほかの PC 用
        </button>
      </p>
    </>
  );
}

/* ---------------- Windows の警告の越え方 ---------------- */

export function WinGuide({ open = true }: { open?: boolean }) {
  return (
    <details className="k-pc-os-warning" data-os-warning open={open}>
      <summary>「一般的にダウンロードされていません」「PC が保護されました」と出たとき</summary>
      <div className="k-pc-os-warning-body">
        <p>
          Windows 用はまだ署名が無いため、初めて開くときに 2 回止められます。<b>中身の問題ではありません。</b>1
          回越えれば次からは出ません。
        </p>
        <div data-os-warning-os="win">
          <b className="k-pc-os-warning-os">ブラウザ（「一般的にダウンロードされていません」）</b>
          <ol>
            <li>ダウンロードの行の「…」→「保存」を押す（Edge は続けて「保持する」）</li>
          </ol>
        </div>
        <div data-os-warning-os="win">
          <b className="k-pc-os-warning-os">Windows（「Windows によって PC が保護されました」）</b>
          <ol>
            <li>「詳細情報」を押す</li>
            <li>「実行」を押す</li>
          </ol>
        </div>
      </div>
    </details>
  );
}

/* ---------------- つなぐ小窓（1 段目と 3 段目を替えた形） ---------------- */

type Dot = "done" | "now" | "todo";
function Step({ n, state, title, children }: { n: number; state: Dot; title: string; children: ReactNode }) {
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

export interface ConnectDialogV105Props {
  device: Device;
  /** 受け取った OS（1 段目を済にする） */
  taken?: Os | null;
  /** 受け取りの失敗の文 */
  takeError?: string | null;
  /** アプリがコードを受け取った（2 段目を済にする） */
  paired?: boolean;
  /** 1 往復の確かめの進み（無ければ 3 段目はまだ） */
  check?: readonly CheckStep[] | null;
  /** 3 段目の下に差す物（通らなかったときの直し方） */
  checkFix?: ReactNode;
}

const MOCK_CODE = "K7Q2MX";

export function ConnectDialogV105({
  device,
  taken = null,
  takeError,
  paired = false,
  check,
  checkFix,
}: ConnectDialogV105Props) {
  const step1: Dot = taken ? "done" : "now";
  const step2: Dot = paired ? "done" : "now";
  const step3: Dot = check ? "now" : "todo";
  return (
    <Dialog
      open
      onOpenChange={() => undefined}
      size="connect"
      titleLevel={1}
      title="PC をつなぐ"
      subtitle="分身はこの PC で動く。3 分ほど"
      actions={
        <Button variant="outlined" className="k-pc-btn">
          あとで
        </Button>
      }
    >
      <ol className="k-steps">
        <Step n={1} state={step1} title="常駐アプリを入れる">
          Mac・Windows に入れる小さなアプリ。ブラウザを動かし、預けたログイン情報を入れる役目
          {taken === "mac" ? (
            <>
              <RowNote tone="ok">
                受け取りました。ダウンロードの中の Kaname Bridge を開き、アプリケーションに入れてください
              </RowNote>
              {/* Mac もまだ署名と公証が無い（Apple Developer に今は入らない・answer=8ea5aef1bf4b）：本番の OsWarning の Mac の越え方をそのまま出す */}
              <OsWarning os="mac" defaultOpen />
            </>
          ) : taken === "win" ? (
            <>
              <RowNote tone="ok">受け取りました。ダウンロードの中の Kaname-Bridge-Setup を開いてください</RowNote>
              <WinGuide />
            </>
          ) : (
            <InstallerPick device={device} />
          )}
          {takeError ? <RowNote tone="danger">{takeError}</RowNote> : null}
        </Step>
        <Step n={2} state={step2} title="アプリにこのコードを入れる">
          {paired ? (
            <RowNote tone="ok">アプリがコードを受け取りました</RowNote>
          ) : (
            <>
              <span className="k-code" aria-label="接続コード">
                {[...MOCK_CODE].map((c, i) => (
                  <span key={i} className="k-code-cell">
                    {c}
                  </span>
                ))}
              </span>
              <span className="k-code-foot">
                <span>10 分で切れる ・ この PC 専用の鍵が作られ、ほかの PC からは使えない</span>
                <button type="button" className="k-pc-text-btn" data-act="new-code">
                  新しいコード
                </button>
              </span>
              <span className="k-pc-wait-line">
                <span className="k-pc-wait">
                  <span className="k-wait-dot" aria-hidden="true" />
                  アプリからの返事を待っています…
                </span>
              </span>
            </>
          )}
        </Step>
        <Step n={3} state={step3} title="確かめる（1 往復）">
          自分の AI がこの PC で動き、確かめの仕事を 1 往復できたら「使える」になる
          {check ? <VerifySteps label="1 往復の確かめ" steps={check} /> : null}
          {checkFix}
        </Step>
      </ol>
      <div className="k-pc-shared-note">
        <b aria-hidden="true">!</b>
        <span>つなぐ PC は、あなたしか使わないものにする。共用の PC だと、ほかの人があなたの分身の作業を見られる</span>
      </div>
    </Dialog>
  );
}
