"use client";
// この PC の Bridge のカードの状態と処理（K-1512・D-191.2）。どの形かは usable.ts の thisPcKindOf、描くのは this-pc-bridge.tsx。
//   版の比べ：/ping が届いて版が在れば getLatestBridgeRelease?version= を版ごとに 1 回（同じ版で読み直さない）。失敗・配っていないは unknown。
//   置き換え：つないでいなければ接続コードを作ってこの PC の口 POST /update に渡す（コードの口が失敗したら /update は呼ばない）。
//     つないでいれば本文なし（Bridge は claim しない・K1511-BRG-047）。202 の後は 1 秒ごとに GET /update-progress を読み、
//     Bridge が止まって読めない間は前の進みのまま。置き換えの後にこの PC の行が使えるになったら置き換えの流れを消す
//     （始めた時にもう使えるの行＝つないでいる PC の古い Bridge では、Bridge の 2 段が済むか、行が一度使えるでなくなってから）。
//   受け取り（壊れた・置き換えの失敗の手で入れ直す）は端末の OS。分からない（Linux・ChromeOS）は mac に倒す（P39）
import { useCallback, useEffect, useRef, useState } from "react";
import { call } from "@/lib/api/call";
import {
  getInstaller,
  localUpdate,
  localUpdateProgress,
  rememberedDevice,
  seenBefore,
  type Ping,
  type Where,
} from "@/lib/bridge-presence";
import type { Os } from "./connect-dialog";
import type { Device } from "./devices";
import { pairHintsOf } from "./pair-device";
import { catalogText } from "./pc-row-extra";
import {
  UPDATE_FAILED_PREFIX,
  compareOf,
  deviceOf,
  thisPcIdOf,
  thisPcKindOf,
  updateResultOf,
  updateStepsOf,
  usableOf,
  type CheckStep,
  type Compare,
  type ThisPcKind,
  type UpdateView,
} from "./usable";

const PROGRESS_EVERY_MS = 1_000;

interface Known {
  compare: Compare;
  latest: string | null;
}

export interface ThisPcInputs {
  where: Where;
  bridge: Ping | null;
  devices: readonly Device[];
  /** 接続コードを作る（use-connect-pc.ts の newCode・失敗は画面の知らせに出る） */
  newCode: () => Promise<string | null>;
  channel: "prod" | "dev";
  /** この PC の Bridge につないだら別のアカウントと言われた（use-connect-pc.ts の connectLocal） */
  pairedOtherAccount: boolean;
}

export interface ThisPc {
  kind: ThisPcKind | null;
  /** この PC の id（/ping の device_id か覚えた id） */
  thisId: string | null;
  version: string | null;
  latest: string | null;
  isLatest: boolean;
  steps: CheckStep[];
  /** 置き換えの失敗の文（update-failed） */
  note: string | null;
  /** 受け取り（手で入れ直す）の失敗の文。置き換えの失敗の文とは別に出す */
  takeNote: string | null;
  busy: boolean;
  os: Os;
  replace: () => Promise<void>;
  takeManual: () => Promise<void>;
}

/** 版の比べの答え（compare と最新の版） */
const knownOf = (data: unknown): Known => {
  const v = typeof data === "object" && data !== null ? (data as { version?: unknown }).version : null;
  return { compare: compareOf(data), latest: typeof v === "string" ? v : null };
};

export function useThisPc({ where, bridge, devices, newCode, channel, pairedOtherAccount }: ThisPcInputs): ThisPc {
  const [known, setKnown] = useState<Readonly<Record<string, Known>>>({});
  const asked = useRef<Set<string>>(new Set());
  /** Bridge が「もう最新」と言った版（比べを same として扱う・比べの口は読み直さない・P39） */
  const [latestSaid, setLatestSaid] = useState<string | null>(null);
  const [otherAccount, setOtherAccount] = useState(false);
  const [update, setUpdate] = useState<UpdateView | null>(null);
  const [busy, setBusy] = useState(false);
  const [takeNote, setTakeNote] = useState<string | null>(null);
  /** 置き換えを始めた時の版と最新（Bridge が止まって /ping が読めない間もカードの字に使う） */
  const [from, setFrom] = useState<{ version: string | null; latest: string | null } | null>(null);
  const [os, setOs] = useState<Os>("mac");
  useEffect(() => {
    setOs(deviceOf(pairHintsOf(navigator)) === "win" ? "win" : "mac");
  }, []);

  const version = bridge?.version ?? "";
  // 版ごとに 1 回だけ比べる（ブラウザで /ping が届くときだけ・Bridge の窓の中はカードを出さない）
  useEffect(() => {
    if (where !== "installed" || !version || asked.current.has(version)) return;
    asked.current.add(version);
    void call("getLatestBridgeRelease", { query: { version }, screenId: "bridge-setup" }).then((r) =>
      setKnown((k) => ({ ...k, [version]: r.ok ? knownOf(r.data) : { compare: "unknown", latest: null } })),
    );
  }, [where, version]);

  const thisId = thisPcIdOf(bridge, rememberedDevice());
  const mine = thisId ? (devices.find((d) => d.id === thisId) ?? null) : null;
  const linked = Boolean(bridge?.connected && bridge.device_id && devices.some((d) => d.id === bridge.device_id));

  // 置き換えの後にこの PC の行が使えるになったら置き換えの流れを消す（usable の無い前の答えは生きている知らせで）。
  //   始めた時にもう使えるの行では消さない：Bridge の 2 段が済んだ後か、置き換えの間に行が一度使えるでなくなった後だけ
  const mineDone = mine !== null && (usableOf(mine) === "ready" || (usableOf(mine) === null && mine.state === "live"));
  const bridgeDone =
    update?.phase === "updating" &&
    updateStepsOf(update, mine)
      .slice(0, 2)
      .every((s) => s.state === "done");
  const leftReady = useRef(false);
  useEffect(() => {
    if (update?.phase !== "updating") leftReady.current = false;
    else if (!mineDone) leftReady.current = true;
  }, [update?.phase, mineDone]);
  useEffect(() => {
    if (update?.phase === "updating" && mineDone && (bridgeDone || leftReady.current)) {
      setUpdate(null);
      setFrom(null);
    }
  }, [update?.phase, mineDone, bridgeDone]);

  // 置き換えの間は 1 秒ごとに進みを読む（読めない間＝Bridge が止まっている間は前の進みのまま）。カードが消えたら止める
  const updating = update?.phase === "updating";
  useEffect(() => {
    if (!updating) return;
    let alive = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const look = async (): Promise<void> => {
      const p = await localUpdateProgress();
      if (!alive) return;
      if (p) {
        const failed = p.steps.some((s) => s.state === "failed");
        setUpdate((u) => {
          if (!u || u.phase !== "updating") return u;
          const steps = p.steps.length ? p.steps : u.steps;
          return failed
            ? { phase: "failed", steps, message: `${UPDATE_FAILED_PREFIX}${p.message ?? ""}` }
            : { phase: "updating", steps, message: null };
        });
        if (failed) return;
      }
      timer = setTimeout(() => void look(), PROGRESS_EVERY_MS);
    };
    void look();
    return () => {
      alive = false;
      if (timer) clearTimeout(timer);
    };
  }, [updating]);

  // 別のアカウントと言われた後に、このアカウントでつながったら印を消す
  useEffect(() => {
    if (linked && otherAccount) setOtherAccount(false);
  }, [linked, otherAccount]);

  const replace = useCallback(async (): Promise<void> => {
    if (busy) return;
    setBusy(true);
    setTakeNote(null);
    setFrom((f) => f ?? { version: version || null, latest: known[version]?.latest ?? null });
    try {
      // つないでいなければコードを作る。作れなければ置き換えに進まない（失敗は画面の知らせ・カードはそのまま押し直せる）
      const code = linked ? null : await newCode();
      if (!linked && !code) return;
      const res = updateResultOf(await localUpdate(code));
      if (res.kind === "updating") setUpdate({ phase: "updating", steps: [], message: null });
      else if (res.kind === "latest") {
        setLatestSaid(version);
        setUpdate(null);
        setFrom(null);
      } else if (res.kind === "other-account") {
        setOtherAccount(true);
        setUpdate(null);
        setFrom(null);
      } else setUpdate((u) => ({ phase: "failed", steps: u?.steps ?? [], message: res.message }));
    } finally {
      setBusy(false);
    }
  }, [busy, linked, newCode, version, known]);

  // 手で入れ直す（受け取りの口）。失敗は目録の文を takeNote に出す（update-failed でも置き換えの失敗の文と並べる）。401 は受け取りの呼び手が入り直しへ送る
  const takeManual = useCallback(async (): Promise<void> => {
    setTakeNote(null);
    const r = await getInstaller(os);
    if (!r.ok && r.status !== 401) setTakeNote(catalogText(r.code));
  }, [os]);

  const k = known[version];
  const compare: Compare = latestSaid !== null && latestSaid === version ? "same" : (k?.compare ?? "unknown");
  // 比べの答えを待つ間は、置き換えの流れの中でなければカードを出さない（違う形を一瞬出さない）
  const pending = where === "installed" && !!version && !k && latestSaid !== version;
  const kind = thisPcKindOf({
    where,
    ping: bridge,
    compare,
    devices,
    otherAccount: otherAccount || pairedOtherAccount,
    update,
    channel,
    seen: seenBefore(),
    thisId,
  });
  const shown = pending && kind !== "updating" && kind !== "update-failed" && kind !== "other-account" ? null : kind;
  const during = update !== null && from !== null;
  return {
    kind: shown,
    thisId,
    version: during ? from.version : bridge?.version || null,
    latest: during ? (from.latest ?? k?.latest ?? null) : (k?.latest ?? null),
    isLatest: compare === "same",
    steps: update ? updateStepsOf(update, mine) : [],
    note: update?.phase === "failed" ? update.message : null,
    takeNote,
    busy,
    os,
    replace,
    takeManual,
  };
}
