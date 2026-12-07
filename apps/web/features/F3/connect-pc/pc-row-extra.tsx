"use client";
// 「PC と使った量」の行の本文の最後に差す物の置き場（K-349）。
//   K-361 → K-368 → K-375 がこの順に分かれ道を足す。mine の見分け・この PC の口の読みもこの hook の中。
//   1 台ぶんの出す物を上から順に並べて返す。出す物が無い行は null（行は今の形のまま）
//   K-361：Claude Code の足りない物と直し方（claude-code.tsx）と、ログインが済んだ知らせ（区画が消えた後も行に残す）
//   K-368：AI が使うブラウザの選ぶ欄と一手（browser-row.tsx）。Claude Code の直し方が出ている行には出さない（先に直す物だけ・A-3）
//   K-375：Bridge が古い行（自己診断の fix=update の ✗）には入れ直す区画だけを出す（bridge-reinstall.tsx）。入れ直した後に上の 2 つが出る
//   K-1512（D-191.1）：一覧の usable で足す。old＝E-CONN-019 と入れ直す区画だけ・checking＝1 往復の進みを前の物の前に・
//     failed＝進み・Claude Code の直し方・「もう一度確かめる」（askDeviceProbe）・ほかの PC の切れた行＝開く場所の 1 行。
//     確かめ直すの状態（答えを待っている・失敗の文）は押す所（ProbeAgain）ごとに持つ（行と小窓で別に押せる・2 回押しで口は 1 回）
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { CATALOG } from "@kaname/errors/catalog";
import { Button } from "@/components/k";
import { PAGE_ERROR } from "@/components/k/error-of";
import { waitText } from "@/features/F1/sign-up/wait-text";
import { call } from "@/lib/api/call";
import { localChecks, type Check, type Where0 } from "@/lib/bridge-presence";
import { BridgeReinstallRow, isOutdated } from "./bridge-reinstall";
import { BrowserRow, browserOf } from "./browser-row";
import { ClaudeCodeFix, claudeFixOf, LOGGED_IN_TEXT } from "./claude-code";
import type { Device } from "./devices";
import { RowNote } from "./pc-row-parts";
import { OTHER_PC_LOST, stepsOf, usableOf } from "./usable";
import { VerifySteps } from "./verify-steps";

const CATALOG_IDS: Record<string, { message: string } | undefined> = CATALOG;
/** 目録の文（目録に無い番号は「読み込めませんでした」・画面で文を作らない） */
export const catalogText = (code: string): string =>
  (CATALOG_IDS[code] ?? CATALOG_IDS[PAGE_ERROR.loadFailed])?.message ?? code;

/** 「もう一度確かめる」（askDeviceProbe）。200 なら一覧を 1 回読み直す。失敗は目録の文・429 は待ちの文。401 は共通の決まり（入り直し） */
export function ProbeAgain({ id, reload }: { id: string; reload: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  /** 2 回押しでも口は 1 回（押せなくなる前の 2 回目の押しを止める） */
  const acting = useRef(false);
  const ask = async (): Promise<void> => {
    if (acting.current) return;
    acting.current = true;
    setBusy(true);
    setNote(null);
    const r = await call("askDeviceProbe", { params: { id }, body: {}, screenId: "bridge-setup" });
    acting.current = false;
    setBusy(false);
    if (r.ok) return reload();
    if (r.kind === "unauthenticated") return;
    setNote(r.kind === "rate_limited" ? waitText(r.retryAfterSec) : catalogText(r.code));
  };
  return (
    <>
      <div className="k-pc-part-acts">
        <Button variant="outlined" className="k-pc-btn" data-act="probe" loading={busy} onClick={() => void ask()}>
          もう一度確かめる
        </Button>
      </div>
      {note ? <RowNote tone="danger">{note}</RowNote> : null}
    </>
  );
}

/** 確かめが通らなかった PC の直し方（小窓の 3 段目に差す・Claude Code の直し方は自己診断が言うときだけ・mine＝true・local＝null） */
export function ProbeFix({ device, reload }: { device: Device; reload: () => Promise<void> }) {
  return (
    <>
      <ClaudeCodeFix device={device} mine local={null} onRecheck={reload} onLoggedIn={() => void reload()} />
      <ProbeAgain id={device.id} reload={reload} />
    </>
  );
}

export interface PcRowCtx {
  devices: Device[];
  where: Where0["where"];
  bridge: Where0["bridge"];
  reload: () => Promise<void>;
  /** この端末に Bridge を入れられるか（K-373：読む所は画面の hook use-connect-pc.ts の 1 つだけ） */
  canPair: boolean;
  /** この PC の id（/ping の device_id か覚えた id・K-1512）。切れた行の出し分けと 1 往復の進み（/ping の verify）に使う */
  thisId?: string | null;
}

export function usePcRowExtra(ctx: PcRowCtx): ((d: Device) => ReactNode) | undefined {
  const { where, bridge } = ctx;
  // この PC の行：この PC の Bridge の /ping の device_id と行の id が同じ（名前で見分けない・D-128.174）。
  //   useWhere は並べる側が 1 回だけ呼ぶ（ここで呼び直すと /ping の読みが二重になる）
  const thisId = (where === "installed" || where === "app") && bridge?.device_id ? bridge.device_id : null;
  const hasMine = thisId !== null && ctx.devices.some((d) => d.id === thisId);
  /** この PC の口の /check（undefined＝まだ読んでいない・null＝読めなかった） */
  const [checks, setChecks] = useState<Check[] | null | undefined>(undefined);
  /** ログインが済んだ PC の id（区画が消えた後も知らせを残す） */
  const [loggedIn, setLoggedIn] = useState<readonly string[]>([]);
  const recheck = useCallback(async (): Promise<void> => {
    setChecks(await localChecks());
  }, []);
  useEffect(() => {
    if (hasMine) void recheck(); // 開いたとき（mine の行があるときだけ）
  }, [hasMine, recheck]);
  const onLoggedIn = useCallback(
    (id: string): void => {
      setLoggedIn((xs) => (xs.includes(id) ? xs : [...xs, id]));
      void recheck();
    },
    [recheck],
  );

  if (where === "loading") return undefined; // どの行がこの PC か分かるまで出さない

  return (d: Device): ReactNode => {
    // Bridge が古い行は入れ直す区画だけ（古い Bridge には仕事を渡さないので、先に直す物だけ・眠っている行でも出す）
    if (isOutdated(d.health)) return <BridgeReinstallRow key={d.id} canInstall={ctx.canPair} />;
    const u = usableOf(d);
    // 確かめに答えられない古い Bridge（protocol 6 より前・K-1510）：E-CONN-019 と入れ直す区画だけ
    if (u === "old")
      return (
        <>
          <RowNote tone="danger">{catalogText("E-CONN-019")}</RowNote>
          <BridgeReinstallRow key={d.id} canInstall={ctx.canPair} />
        </>
      );
    const self = ctx.thisId != null && d.id === ctx.thisId;
    // 1 往復の進み。/ping の verify はこの PC の行にだけ効く（P27）
    const steps = stepsOf(d, self ? { verify: bridge?.verify } : undefined);
    const trip = steps ? <VerifySteps label="1 往復の確かめ" steps={steps} /> : null;
    const mine = d.id === thisId;
    // この PC の行は、この PC の口の新しい自己診断を先に使う（読む前は出さない・読めなければ一覧の health）
    const local = mine ? (checks ?? null) : null;
    const known = !mine || checks !== undefined;
    const needClaude = known && claudeFixOf(local ?? d.health) !== null;
    const claude = needClaude ? (
      <ClaudeCodeFix device={d} mine={mine} local={local} onRecheck={recheck} onLoggedIn={() => onLoggedIn(d.id)} />
    ) : null;
    // 確かめが通らなかった：進み・直し方・もう一度確かめる（ブラウザの欄は直してから）
    if (u === "failed")
      return (
        <>
          {trip}
          {claude}
          <ProbeAgain id={d.id} reload={ctx.reload} />
        </>
      );
    // ほかの PC の切れた行：この画面からは起こせないので、開く場所だけ（下絵 v105-lost-other）
    const away = u === "lost" && !self ? <RowNote>{OTHER_PC_LOST(d.device_label ?? "この PC")}</RowNote> : null;
    // 直し方が出ない行にだけ、ブラウザの欄（一覧に browser が無い行は BrowserRow が何も出さない）
    const browser = known && !needClaude && browserOf(d) ? <BrowserRow device={d} onReload={ctx.reload} /> : null;
    const done = loggedIn.includes(d.id) ? <RowNote tone="ok">{LOGGED_IN_TEXT}</RowNote> : null;
    if (!trip && !away && !claude && !browser && !done) return null;
    return (
      <>
        {trip}
        {away}
        {claude}
        {browser}
        {done}
      </>
    );
  };
}
