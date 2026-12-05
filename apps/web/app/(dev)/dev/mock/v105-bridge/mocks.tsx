"use client";
// v1.0.5 の下絵「自分の PC をつなぐ」（scope T3・画面 bridge-setup・道 /setup/bridge・下絵の係 mk1）。
//   すり合わせ surimawase-2026-12-05.md の 1 と代表の答え answer=f2c71ff2f154（Mac は署名と公証・Windows は署名なし）から。
//   足した 5 つ：①「使える」は 1 往復の確かめが通ってから ②確かめ続けて切れたら知らせとつなぎ直し ③もう入っている PC は版で 3 つに分ける
//   ④開発用と本番の Bridge を分けて見せる ⑤受け取るは OS と Mac のチップで 1 つを選ぶ・Windows は警告の越え方を出す。
//   本番の部品（components/k・features/F3/connect-pc）と、本番にまだ無い下絵の部品（./parts.tsx・共通の部品の候補）で組む。
//   1 つの id ＝ 1 つの状態。状態の並びは { id, screen, label, ticket, leaf } の順と引用符を崩さない（機械が読む）
import type { ReactNode } from "react";
import { Button, Callout, ErrorState, Loading, MeSub, Shell, Toaster } from "@/components/k";
import { PAGE_ERROR, errorText } from "@/components/k/error-of";
import "@/features/F3/connect-pc/connect-pc.css";
import { Usage } from "@/features/F3/connect-pc/pc-cards";
import { AddPcButton, AddPcReason, ClaudeCodeFix, PcMoreMenu, RowNote } from "@/features/F3/connect-pc/pc-row-parts";
import type { Theme } from "@/lib/theme";
import {
  ConnectDialogV105,
  StatePill,
  ThisPcBridge,
  VerifySteps,
  roundTrip,
  type PcState,
} from "./parts";

export interface MockEntry {
  id: string;
  screen: "bridge-setup";
  label: string;
  ticket: string;
  leaf: string;
}

// prettier-ignore
export const MOCKS: readonly MockEntry[] = [
  { id: "v105-web-first-mac", screen: "bridge-setup", label: "はじめて・Mac（Apple シリコンと見分けた）：受け取るボタン 1 つ", ticket: "T3", leaf: "T3" },
  { id: "v105-web-first-unknown", screen: "bridge-setup", label: "はじめて・Mac（チップが分からない：Safari など）：2 つから選ぶ", ticket: "T3", leaf: "T3" },
  { id: "v105-web-first-win", screen: "bridge-setup", label: "はじめて・Windows：受け取るボタン 1 つ", ticket: "T3", leaf: "T3" },
  { id: "v105-web-taken-mac", screen: "bridge-setup", label: "受け取った・Mac（署名と公証済み：警告の案内は出さない）", ticket: "T3", leaf: "T3" },
  { id: "v105-web-taken-win", screen: "bridge-setup", label: "受け取った・Windows（署名なし：警告の越え方を開いて出す）", ticket: "T3", leaf: "T3" },
  { id: "v105-web-take-error", screen: "bridge-setup", label: "受け取れなかった（まだ配布していない）", ticket: "T3", leaf: "T3" },
  { id: "v105-web-verifying", screen: "bridge-setup", label: "アプリがコードを受け取った：1 往復を確かめている", ticket: "T3", leaf: "T3" },
  { id: "v105-web-verify-failed", screen: "bridge-setup", label: "確かめが通らなかった（自分の AI が動かない）：直し方ともう一度", ticket: "T3", leaf: "T3" },
  { id: "v105-installed-same", screen: "bridge-setup", label: "もう入っている・版が同じ：ボタン 1 つでつなぐ", ticket: "T3", leaf: "T3" },
  { id: "v105-installed-old", screen: "bridge-setup", label: "もう入っている・古い：最新に置き換えてつなぐ", ticket: "T3", leaf: "T3" },
  { id: "v105-installed-updating", screen: "bridge-setup", label: "置き換えている（進み）", ticket: "T3", leaf: "T3" },
  { id: "v105-installed-update-failed", screen: "bridge-setup", label: "置き換えられなかった：もう一度・手で入れ直す", ticket: "T3", leaf: "T3" },
  { id: "v105-installed-broken", screen: "bridge-setup", label: "もう入っている・壊れている（Mac）：入れ直しの手順", ticket: "T3", leaf: "T3" },
  { id: "v105-installed-broken-win", screen: "bridge-setup", label: "もう入っている・壊れている（Windows）：入れ直しの手順", ticket: "T3", leaf: "T3" },
  { id: "v105-installed-closed", screen: "bridge-setup", label: "前に入っていたが今は開いていない：Bridge を開く", ticket: "T3", leaf: "T3" },
  { id: "v105-installed-other-account", screen: "bridge-setup", label: "別のアカウントとつながっている：切り替える", ticket: "T3", leaf: "T3" },
  { id: "v105-env-dev", screen: "bridge-setup", label: "開発用の Kaname（localhost）で開いた：開発用の Bridge だけを見る", ticket: "T3", leaf: "T3" },
  { id: "v105-app-checking", screen: "bridge-setup", label: "Bridge のアプリの中で開いた：自分でつなぎ、1 往復を確かめている", ticket: "T3", leaf: "T3" },
  { id: "v105-ready", screen: "bridge-setup", label: "使える（1 往復が通った）", ticket: "T3", leaf: "T3" },
  { id: "v105-lost", screen: "bridge-setup", label: "見続けていて切れた（この PC）：上の知らせとつなぎ直す", ticket: "T3", leaf: "T3" },
  { id: "v105-reconnecting", screen: "bridge-setup", label: "つなぎ直している（1 往復を確かめ直す）", ticket: "T3", leaf: "T3" },
  { id: "v105-lost-other", screen: "bridge-setup", label: "見続けていて切れた（ほかの PC）：その PC で開く", ticket: "T3", leaf: "T3" },
  { id: "v105-failed-row", screen: "bridge-setup", label: "見続けていて確かめが通らなくなった（つながっているが自分の AI が動かない）：使えない", ticket: "T3", leaf: "T3" },
  { id: "v105-loading", screen: "bridge-setup", label: "読み込み中", ticket: "T3", leaf: "T3" },
  { id: "v105-error", screen: "bridge-setup", label: "一覧を読めなかった", ticket: "T3", leaf: "T3" },
  { id: "v105-phone", screen: "bridge-setup", label: "スマホで開いた：PC をつなぐは押せず理由の 1 行", ticket: "T3", leaf: "T3" },
];

interface MockPc {
  id: string;
  name: string;
  state: PcState;
  detail: string;
}
const MAC: MockPc = { id: "d1", name: "高本の MacBook", state: "ready", detail: "12/06 14:02 に確かめた ・ Bridge v1.0.5" };
const MINI: MockPc = {
  id: "d2",
  name: "事務所の Mac mini",
  state: "ready",
  detail: "12/06 13:58 に確かめた ・ Bridge v1.0.5",
};

function PcIcon() {
  return (
    <span className="k-pc-icon" aria-hidden="true">
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
        <rect x="3" y="4" width="18" height="12" rx="2" />
        <path d="M8 20h8M12 16v4" />
      </svg>
    </span>
  );
}

/** pc-cards.tsx の Row と同じクラスと並び。札だけ StatePill（使える・確かめています・使えない を足した形） */
function MockRow({ pc, first, extra }: { pc: MockPc; first: boolean; extra?: ReactNode }) {
  return (
    <li className="k-pc-row" data-state={pc.state} data-device={pc.id}>
      <PcIcon />
      <section className="k-pc-main" aria-label={pc.name}>
        <span className="k-pc-name">
          <span className="k-pc-label">{pc.name}</span> <StatePill state={pc.state} />
          {first ? (
            <>
              {" "}
              <span className="k-pc-pill k-pc-pill-off" data-tone="neutral" aria-disabled="true">
                いつも使う
              </span>
            </>
          ) : null}
        </span>
        <span className="k-pc-detail">{pc.detail}</span>
        {extra}
      </section>
      <PcMoreMenu name={pc.name} />
    </li>
  );
}

interface RowSpec {
  pc: MockPc;
  extra?: ReactNode;
}

interface PageProps {
  theme: Theme;
  rows?: readonly RowSpec[];
  above?: ReactNode;
  dialog?: ReactNode;
  /** 見出しの行の「＋ PC をつなぐ」。null＝出さない（この PC の Bridge のカードを出すとき・本番と同じ） */
  add?: { canPair: boolean } | null;
  /** 本文を丸ごと替える（読み込み中・失敗） */
  body?: ReactNode;
  usage?: boolean;
  connected?: boolean;
}

function Page({ theme, rows = [], above, dialog, add = { canPair: true }, body, usage = false, connected = true }: PageProps) {
  return (
    <Toaster>
      <Shell
        role="R1"
        screen="bridge-setup"
        crumbs={[{ label: "自分の設定", disabled: true }, { label: "PC と使った量" }]}
        workspace={{ name: "ENGINE BASE", initial: "E" }}
        member={{ name: "高本", initial: "高" }}
        bridgeConnected={connected}
        theme={theme}
      >
        <div className="k-me-wrap">
          <MeSub current="bridge" />
          <section className="k-page k-me-page" aria-labelledby="connect-pc-title">
            <header className="k-page-head">
              <h1 id="connect-pc-title">PC と使った量</h1>
              <p className="k-desc">分身はあなたの PC で動く。どのワークスペースの分身も同じ PC を使う</p>
            </header>
            {body ?? (
              <>
                {above}
                <section className="k-pc-card" aria-labelledby="pc-list-title">
                  <div className="k-pc-card-head">
                    <h2 id="pc-list-title">つないでいる PC</h2>
                    {add ? <AddPcButton canPair={add.canPair} /> : null}
                  </div>
                  {add ? <AddPcReason canPair={add.canPair} /> : null}
                  {rows.length ? (
                    <ul className="k-pc-list">
                      {rows.map((r, i) => (
                        <MockRow key={r.pc.id} pc={r.pc} first={i === 0} extra={r.extra} />
                      ))}
                    </ul>
                  ) : (
                    <p className="k-pc-empty">まだありません</p>
                  )}
                </section>
                {usage ? <Usage /> : null}
              </>
            )}
          </section>
        </div>
      </Shell>
      {dialog}
    </Toaster>
  );
}

const UPDATE_STEPS = [
  { text: "最新（v1.0.5）を受け取る", state: "done" as const, meta: "12 秒" },
  { text: "置き換えて開き直す", state: "now" as const },
  { text: "つなぐ", state: "todo" as const },
  { text: "1 往復を確かめる", state: "todo" as const },
];

/** 確かめが通らなかった行の中身：何が通らなかったか（Claude Code の直し方は前の段の部品のまま）ともう一度 */
const failedFix = (
  <>
    <VerifySteps label="1 往復の確かめ" steps={roundTrip(1, true)} />
    <ClaudeCodeFix fix="login" mine />
    <div className="k-pc-part-acts">
      <Button variant="outlined" className="k-pc-btn">
        もう一度確かめる
      </Button>
    </div>
  </>
);

const LOST_TEXT = "14:20 から返事がありません。PC が眠ったか、Bridge が閉じたかもしれません。";

export function MockView({ id, theme }: { id: string; theme: Theme }) {
  const blank = (dialog: ReactNode) => <Page theme={theme} rows={[]} dialog={dialog} connected={false} />;
  const thisPc = (card: ReactNode, rows: readonly RowSpec[] = []) => (
    <Page theme={theme} rows={rows} above={card} add={null} connected={rows.some((r) => r.pc.state === "ready")} />
  );
  switch (id) {
    case "v105-web-first-mac":
      return blank(<ConnectDialogV105 device="mac-arm" />);
    case "v105-web-first-unknown":
      return blank(<ConnectDialogV105 device="mac-unknown" />);
    case "v105-web-first-win":
      return blank(<ConnectDialogV105 device="win" />);
    case "v105-web-taken-mac":
      return blank(<ConnectDialogV105 device="mac-arm" taken="mac" />);
    case "v105-web-taken-win":
      return blank(<ConnectDialogV105 device="win" taken="win" />);
    case "v105-web-take-error":
      return blank(<ConnectDialogV105 device="mac-arm" takeError={errorText("E-CONN-014").entry.message} />);
    case "v105-web-verifying":
      return blank(
        <ConnectDialogV105 device="mac-arm" taken="mac" paired check={roundTrip(1, false, ["2 秒", "8 秒"])} />,
      );
    case "v105-web-verify-failed":
      return blank(
        <ConnectDialogV105
          device="mac-arm"
          taken="mac"
          paired
          check={roundTrip(1, true)}
          checkFix={
            <>
              <ClaudeCodeFix fix="login" mine />
              <div className="k-pc-part-acts">
                <Button variant="outlined" className="k-pc-btn">
                  もう一度確かめる
                </Button>
              </div>
            </>
          }
        />,
      );
    case "v105-installed-same":
      return thisPc(<ThisPcBridge kind="same" version="1.0.5" />);
    case "v105-installed-old":
      return thisPc(<ThisPcBridge kind="old" version="0.9.4" />);
    case "v105-installed-updating":
      return thisPc(<ThisPcBridge kind="updating" version="0.9.4" steps={UPDATE_STEPS} />);
    case "v105-installed-update-failed":
      return thisPc(<ThisPcBridge kind="update-failed" version="0.9.4" />);
    case "v105-installed-broken":
      return thisPc(<ThisPcBridge kind="broken" version={null} os="mac" />);
    case "v105-installed-broken-win":
      return thisPc(<ThisPcBridge kind="broken" version={null} os="win" />);
    case "v105-installed-closed":
      return thisPc(<ThisPcBridge kind="closed" version={null} />);
    case "v105-installed-other-account":
      return thisPc(<ThisPcBridge kind="other-account" version="1.0.5" />);
    case "v105-env-dev":
      return thisPc(<ThisPcBridge kind="dev" version="1.0.5-dev" />);
    case "v105-app-checking":
      return (
        <Page
          theme={theme}
          add={null}
          connected={false}
          rows={[
            {
              pc: { ...MAC, state: "checking", detail: "この PC ・ Bridge v1.0.5" },
              extra: <VerifySteps label="1 往復の確かめ" steps={roundTrip(2, false, ["1 秒", "6 秒"])} />,
            },
          ]}
          above={
            <p role="status" className="k-pc-note">
              この PC の Bridge とつなぎました。使えるかを確かめています…
            </p>
          }
        />
      );
    case "v105-ready":
      return <Page theme={theme} rows={[{ pc: MAC }, { pc: MINI }]} usage />;
    case "v105-lost":
      return (
        <Page
          theme={theme}
          connected={false}
          above={
            <Callout tone="warn" title="高本の MacBook と切れました">
              {LOST_TEXT}
            </Callout>
          }
          rows={[
            {
              pc: { ...MAC, state: "asleep", detail: "最後に確かめた 12/06 14:18 ・ Bridge v1.0.5" },
              extra: (
                <div className="k-pc-part-acts">
                  <Button className="k-pc-btn">つなぎ直す</Button>
                </div>
              ),
            },
            { pc: MINI },
          ]}
        />
      );
    case "v105-reconnecting":
      return (
        <Page
          theme={theme}
          connected={false}
          rows={[
            {
              pc: { ...MAC, state: "checking", detail: "つなぎ直しています ・ Bridge v1.0.5" },
              extra: <VerifySteps label="1 往復の確かめ" steps={roundTrip(1, false, ["2 秒"])} />,
            },
            { pc: MINI },
          ]}
        />
      );
    case "v105-lost-other":
      return (
        <Page
          theme={theme}
          above={
            <Callout tone="warn" title="事務所の Mac mini と切れました">
              {LOST_TEXT}
            </Callout>
          }
          rows={[
            { pc: MAC },
            {
              pc: { ...MINI, state: "asleep", detail: "最後に確かめた 12/06 14:18 ・ Bridge v1.0.5" },
              extra: (
                <RowNote>
                  この画面からはつなぎ直せません。事務所の Mac mini を起こして Bridge を開くと、自分でつなぎ直します
                </RowNote>
              ),
            },
          ]}
        />
      );
    case "v105-loading":
      return <Page theme={theme} body={<Loading shape="list" />} />;
    case "v105-error":
      return <Page theme={theme} body={<ErrorState code={PAGE_ERROR.loadFailed} acts={[() => undefined]} />} />;
    case "v105-phone":
      return <Page theme={theme} add={{ canPair: false }} rows={[{ pc: MAC }, { pc: MINI }]} />;
    case "v105-failed-row":
      return <Page theme={theme} rows={[{ pc: { ...MAC, state: "failed", detail: "12/06 14:20 の確かめが通らなかった ・ Bridge v1.0.5" }, extra: failedFix }]} />;
    default:
      return <p>この状態はありません：{id}</p>;
  }
}
