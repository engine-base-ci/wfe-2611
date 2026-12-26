"use client";
// PC をつなぐ（K-57・画面 bridge-setup・道 /setup/bridge）。キャンバスの EdPC（①常駐アプリを入れる ②アプリにこのコードを入れる ③試しに動かす）と MePC（つないでいる PC）。
//   出し分け（D-089）：①ブラウザで Bridge が入っていない＝受け取る道＋コード ②ブラウザで Bridge が入っている＝ボタン 1 つで渡す ③Bridge の窓の中＝開いた時点で自分でつながる
//   「つながっています」は、最初の生きている知らせが届いてから（D-090）。眠っていれば「切れています」（E-CONN-001）と起こすボタン
//   外枠（K-220・D-144.6）：新しい外枠（TicketShell）の中に、自分の設定の第 2 ナビ（MeSub）と本文の箱を並べる（キャンバス MePC）。どの状態も外枠の中に出す。
//     見出しはキャンバスどおり「PC と使った量」。左のメニューの PC の状態は、この画面が読み続ける一覧の答えを渡す（外枠は読み直さない）。
//     PC の一覧を読み終えるまでは、見出しの行の下に読み込み中（3 秒たっても終わらないときだけ文・D-144.8）
//   中身（K-230・キャンバス EdPC・MePC・MePCInstalled）：PC が無いときは開いた最初の 1 回だけ「PC をつなぐ」の小窓（580px・3 段・コードの箱）を開き、
//     つないだ PC は白いカードの行で出す（成功を青い知らせで出さない）。この PC に Bridge が入っていれば「この PC の Bridge」のカード
//   口は契約の口だけ（createPairingCode・listMyDevices・downloadBridgeRelease）。文言は正本（errors.json）から
//   K-1512（D-191.1〜D-191.4・下絵 v105-*）：札と補足は一覧の usable・この PC の Bridge のカードは版で 8 形（this-pc-bridge.tsx・use-this-pc.ts）・
//     見続けて切れた行は上に知らせ・小窓は端末の OS の受け取る 1 つと 1 往復の確かめ・一覧が読めないときは「読めませんでした」だけ
//   区画（K-349）：状態と処理は use-connect-pc.ts・外枠は pc-frame.tsx・本文の下は pc-foot.tsx・行と小窓に差す物は pc-row-extra.tsx・pc-row-more.tsx・take-help.tsx。ここは並べるだけ
import { Callout, ErrorState, Loading, NoAccess } from "@/components/k";
import { PAGE_ERROR } from "@/components/k/error-of";
import { WEB_ENV } from "@/lib/env";
import { wake } from "@/lib/bridge-presence";
import { waitText } from "@/features/F1/sign-up/wait-text";
import { ConnectDialog } from "./connect-dialog";
import { PcList, Usage } from "./pc-cards";
import { PcFrame } from "./pc-frame";
import { PcFoot } from "./pc-foot";
import { ProbeFix, usePcRowExtra } from "./pc-row-extra";
import { usePcRowMore } from "./pc-row-more";
import { useTakeHelp } from "./take-help";
import { ThisPcBridge } from "./this-pc-bridge";
import { useConnectPc } from "./use-connect-pc";
import { useThisPc } from "./use-this-pc";
import { useUsage } from "./use-usage";
import { APP_CHECKING, devTargetOf, lostText, stepsOf, usableOf } from "./usable";
import "./connect-pc.css";

export { safeFrom } from "./safe-from";

export function ConnectPc({ from }: { from: string | null }) {
  const takeHelp = useTakeHelp();
  const s = useConnectPc(from, { onTaken: takeHelp.onTaken });
  const rowExtra = usePcRowExtra({
    devices: s.devices ?? [],
    where: s.where,
    bridge: s.bridge,
    reload: s.reload,
    canPair: s.canPair,
    thisId: s.thisId,
  });
  const rowMore = usePcRowMore({ reload: s.reload });
  const thisPc = useThisPc({
    where: s.where,
    bridge: s.bridge,
    devices: s.devices ?? [],
    newCode: s.newCode,
    channel: WEB_ENV.bridgeChannel,
    pairedOtherAccount: s.otherAccount,
  });
  // 使った量の箱を出すか：全部の行が使える（usable の無い前の答えは 1 台でも生きている）・Bridge を入れられる端末（下絵 v105-ready・v105-phone）
  const listed = s.devices ?? [];
  const usage = listed.every((d) => usableOf(d) !== null)
    ? s.canPair && listed.length > 0 && listed.every((d) => usableOf(d) === "ready")
    : s.live !== null;
  // 使った量の値（K-1960）：箱を出す時だけ読む
  const used = useUsage(s.ready && s.devices !== null && usage);

  if (!s.ready)
    return (
      <PcFrame back={s.back} bridgeConnected={s.devices === null ? null : s.live !== null}>
        <Loading shape="list" />
      </PcFrame>
    );
  if (s.problem?.kind === "forbidden")
    return (
      <PcFrame back={s.back} bridgeConnected={s.devices === null ? null : s.live !== null}>
        <NoAccess acts={[s.back ?? "/"]} />
      </PcFrame>
    );
  if (s.problem?.kind === "expired")
    return (
      <PcFrame back={s.back} bridgeConnected={s.devices === null ? null : s.live !== null}>
        <ErrorState code={PAGE_ERROR.sessionExpired} acts={[`/login?next=${encodeURIComponent(s.here)}`]} />
      </PcFrame>
    );
  // 一覧が読めない（まだ一覧が無い）：「読めませんでした」とやり直すだけ（この PC のカードと小窓は出さない・下絵 v105-error）
  if (s.devices === null && s.listProblem)
    return (
      <PcFrame back={s.back} bridgeConnected={null}>
        <ErrorState code={s.listProblem} acts={[() => void s.reload()]} />
      </PcFrame>
    );

  // PC の一覧を読み終えるまで（失敗の知らせが無いあいだ）は読み込み中
  if (s.devices === null && !s.problem)
    return (
      <PcFrame back={s.back} bridgeConnected={s.devices === null ? null : s.live !== null}>
        <Loading shape="list" />
      </PcFrame>
    );

  const devices = s.devices ?? [];
  const kind = thisPc.kind;
  const mine = devices.find((d) => d.id === s.thisId) ?? null;
  const problemNote =
    s.problem?.kind === "wait" ? (
      <Callout tone="warn" title="少し待ってください">
        {waitText(s.problem.sec)}
      </Callout>
    ) : s.problem?.kind === "code" ? (
      // 「やり直す」：Bridge の窓の中はコードを取り直して POST /pair まで進む（newCode だけだとつながずに「つなぎました」が出る・K1512-UI-032）。
      //   窓の外（小窓・この PC の Bridge のカード）はコードを取り直すだけ（渡すのはカードのボタン）
      <ErrorState
        code={s.problem.code}
        acts={[s.where === "app" ? () => void s.connectLocal(false) : () => void s.newCode()]}
      />
    ) : null;

  return (
    <PcFrame back={s.back} bridgeConnected={s.devices === null ? null : s.live !== null}>
      {kind ? (
        <ThisPcBridge
          kind={kind}
          version={thisPc.version}
          latest={thisPc.latest}
          isLatest={thisPc.isLatest}
          os={thisPc.os}
          steps={thisPc.steps}
          busy={s.busy || thisPc.busy}
          note={thisPc.note}
          takeNote={thisPc.takeNote}
          target={devTargetOf(s.bridge)}
          onConnect={() => void s.connectLocal(false)}
          onReplace={() => void thisPc.replace()}
          onTake={() => void thisPc.takeManual()}
          onOpen={() => wake()}
          onSwitch={() => void s.connectLocal(true)}
        />
      ) : null}
      {/* Bridge の窓の中の「つなぎました・確かめています」は、つなぐのが失敗していない間だけ（K1512-UI-031）。
          POST /pair の失敗（別のアカウント・届かない・ほか）は本文の下の知らせ（s.note）が言い、コードの口の失敗は problemNote が言う。
          窓の中で s.note が入るのは connectLocal の失敗の枝だけ（成功の枝は null）・problem（wait・code）が入るのはコードの口の失敗だけ。
          コードの口の失敗の「やり直す」は connectLocal（POST /pair まで進む）なので、problem が消えた後は POST /pair の結果どおりになる */}
      {s.where === "app" && !s.note && !s.problem && (!mine || usableOf(mine) !== "ready") ? (
        <p role="status" className="k-pc-note">
          {APP_CHECKING}
        </p>
      ) : null}
      {/* 小窓の外の失敗（この PC の Bridge に渡すとき）は本文に出す */}
      {!s.dialogOpen ? problemNote : null}
      {/* 見続けていて切れた行（開いた時にもう切れている行には出さない・行が戻るか無くなれば消える） */}
      {s.lostRows.map((d) => {
        const t = lostText(d);
        return (
          <Callout key={d.id} tone="warn" title={t.title}>
            {t.body}
          </Callout>
        );
      })}

      {/* 行が消えた後も出す物（K-363 の帯など）は、つないでいる PC のカードのすぐ上（K-349・pc-row-more.tsx） */}
      {rowMore.above}
      <PcList
        devices={s.listed}
        onAdd={kind === null && s.where !== "app" ? s.openDialog : undefined}
        onWake={() => wake()}
        thisId={s.thisId}
        onReconnect={() => wake()}
        renderExtra={rowExtra}
        renderMore={rowMore.more}
        canPair={s.canPair}
      />
      {usage ? <Usage usage={used.view} failed={used.failed} /> : null}

      <PcFoot note={s.note} />

      <ConnectDialog
        open={s.dialogOpen && s.where === "web"}
        onOpenChange={(o) => (o ? s.setDialogOpen(true) : s.closeDialog())}
        code={s.code?.code ?? null}
        busy={s.busy}
        received={s.received}
        onTake={(os) => void s.download(os)}
        onNewCode={() => void s.newCode()}
        notice={problemNote}
        takeHelp={takeHelp.node}
        device={s.device}
        takeError={s.takeError}
        paired={s.fresh !== null}
        check={s.fresh ? stepsOf(s.fresh) : null}
        checkFix={s.fresh && usableOf(s.fresh) === "failed" ? <ProbeFix device={s.fresh} reload={s.reload} /> : null}
      />
    </PcFrame>
  );
}
