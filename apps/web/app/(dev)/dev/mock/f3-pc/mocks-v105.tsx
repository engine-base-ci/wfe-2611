"use client";
// v1.0.5 で足す状態の描き方（scope T3・画面 bridge-setup・行は ./mocks.tsx の MOCKS_V105）。
//   前の下絵（f3-pc）の外枠と行（mocks.tsx の Page・MockRow：Shell・MeSub・つないでいる PC のカード・行の形と直し方の箱）をそのまま使い、
//   足す所だけを ./parts-v105.tsx の部品で差す（札・1 往復の確かめ・この PC の Bridge のカード・つなぐ小窓の 1 段目と 3 段目）。
//   中身（状態・字・決め）は v1.0.5 の下絵 v105-bridge（下絵の係 mk1・v105-bridge-result.md）と代表の答え（scope-v105.md）から。
//   Page は引数でもらう（mocks.tsx と互いに読み込まない・型だけ読む）
import type { ComponentType, ReactNode } from "react";
import { Button, Callout, ErrorState, Loading } from "@/components/k";
import { PAGE_ERROR, errorText } from "@/components/k/error-of";
import { Usage } from "@/features/F3/connect-pc/pc-cards";
import { ClaudeCodeFix, RowNote } from "@/features/F3/connect-pc/pc-row-parts";
import type { Theme } from "@/lib/theme";
import type { MockPc, PageProps, RowSpec } from "./mocks";
import { ConnectDialogV105, StatePill, ThisPcBridge, VerifySteps, roundTrip, type PcState } from "./parts-v105";

/** v1.0.5 の PC（名前は前の下絵と同じ・札は StatePill・補足は確かめた時刻と Bridge の版） */
const pc = (base: { id: string; name: string }, state: PcState, detail: string): MockPc => ({
  ...base,
  state: state === "asleep" ? "asleep" : "live",
  detail,
  pill: <StatePill state={state} />,
});
const MAC_ID = { id: "d1", name: "高本の MacBook" };
const MINI_ID = { id: "d2", name: "事務所の Mac mini" };
const MAC = pc(MAC_ID, "ready", "12/06 14:02 に確かめた ・ Bridge v1.0.5");
const MINI = pc(MINI_ID, "ready", "12/06 13:58 に確かめた ・ Bridge v1.0.5");

const UPDATE_STEPS = [
  { text: "最新（v1.0.5）を受け取る", state: "done" as const, meta: "12 秒" },
  { text: "置き換えて開き直す", state: "now" as const },
  { text: "つなぐ", state: "todo" as const },
  { text: "1 往復を確かめる", state: "todo" as const },
];

const again = (
  <div className="k-pc-part-acts">
    <Button variant="outlined" className="k-pc-btn">
      もう一度確かめる
    </Button>
  </div>
);

/** 確かめが通らなかった行の中身：何が通らなかったか（Claude Code の直し方は前の段の部品のまま）ともう一度 */
const failedFix = (
  <>
    <VerifySteps label="1 往復の確かめ" steps={roundTrip(1, true)} />
    <ClaudeCodeFix fix="login" mine />
    {again}
  </>
);

const LOST_TEXT = "14:20 から返事がありません。PC が眠ったか、Bridge が閉じたかもしれません。";

/** この PC の切れた行の直し方の箱のボタン（前の「Bridge を起こす」を替える） */
const RECONNECT = (
  <Button className="k-pc-btn k-pc-wake" data-act="reconnect">
    つなぎ直す
  </Button>
);

export function V105View({ id, theme, Page }: { id: string; theme: Theme; Page: ComponentType<PageProps> }) {
  const blank = (dialog: ReactNode) => (
    <Page theme={theme} rows={[]} add={{ canPair: true }} dialog={dialog} connected={false} />
  );
  const thisPc = (card: ReactNode, rows: readonly RowSpec[] = []) => (
    <Page theme={theme} rows={rows} above={card} add={null} connected={false} />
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
              {again}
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
          above={
            <p role="status" className="k-pc-note">
              この PC の Bridge とつなぎました。使えるかを確かめています…
            </p>
          }
          rows={[
            {
              pc: pc(MAC_ID, "checking", "この PC ・ Bridge v1.0.5"),
              extra: <VerifySteps label="1 往復の確かめ" steps={roundTrip(2, false, ["1 秒", "6 秒"])} />,
            },
          ]}
        />
      );
    case "v105-ready":
      return <Page theme={theme} rows={[{ pc: MAC }, { pc: MINI }]} below={<Usage />} />;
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
            { pc: pc(MAC_ID, "asleep", "最後に確かめた 12/06 14:18 ・ Bridge v1.0.5"), wake: RECONNECT },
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
              pc: pc(MAC_ID, "checking", "つなぎ直しています ・ Bridge v1.0.5"),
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
              pc: pc(MINI_ID, "asleep", "最後に確かめた 12/06 14:18 ・ Bridge v1.0.5"),
              // ほかの PC は起こせないので直し方の箱にボタンを出さず、開く場所だけ（v105-bridge-result.md の印）
              wake: null,
              extra: (
                <RowNote>
                  この画面からはつなぎ直せません。事務所の Mac mini を起こして Bridge を開くと、自分でつなぎ直します
                </RowNote>
              ),
            },
          ]}
        />
      );
    case "v105-failed-row":
      return (
        <Page
          theme={theme}
          rows={[
            {
              pc: pc(MAC_ID, "failed", "12/06 14:20 の確かめが通らなかった ・ Bridge v1.0.5"),
              extra: failedFix,
            },
          ]}
        />
      );
    case "v105-loading":
      return <Page theme={theme} rows={[]} body={<Loading shape="list" />} />;
    case "v105-error":
      return (
        <Page theme={theme} rows={[]} body={<ErrorState code={PAGE_ERROR.loadFailed} acts={[() => undefined]} />} />
      );
    case "v105-phone":
      return <Page theme={theme} add={{ canPair: false }} rows={[{ pc: MAC }, { pc: MINI }]} />;
    default:
      return <p>この状態はありません：{id}</p>;
  }
}
