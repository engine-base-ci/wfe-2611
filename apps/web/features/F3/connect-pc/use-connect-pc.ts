"use client";
// 「PC と使った量」の画面の状態と処理（K-349 で connect-pc.tsx から書いた順のまま移した）。
//   状態・effect・処理の順は移す前の ConnectPc と同じ。足したのは、受け取りに成功した所で onTaken を呼ぶ 1 行と、一覧を 1 回読み直す reload だけ
//   K-1512（D-191.1）：見続けて切れた行（lostNow）・小窓を開いた後に出た新しい行（fresh＝アプリがコードを受け取った）・
//     小窓は新しい行が使えるになったら閉じる（usable が無ければ前のとおり live）・受け取りの失敗は 1 段目の中（takeError）・
//     端末の OS（受け取るボタン）・一覧が読めない（listProblem）・前に Bridge を見た PC では小窓を自分で開かない（閉じている Bridge のカード）
import { useCallback, useEffect, useRef, useState } from "react";
import { PAGE_ERROR, errorText } from "@/components/k/error-of";
import { call, type CallErr } from "@/lib/api/call";
import { getToken } from "@/lib/api/client";
import { getInstaller, pairViaLocal, rememberedDevice, seenBefore, useWhere } from "@/lib/bridge-presence";
import { pollDevices, type Device } from "./devices";
import type { Os } from "./connect-dialog";
import { codeWait } from "./code-wait";
import { canPairHere, pairHintsOf } from "./pair-device";
import { safeFrom } from "./safe-from";
import { deviceOf, lostNow, thisPcIdOf, usableOf, type Device3 } from "./usable";
import { CATALOG } from "@kaname/errors/catalog";

const CATALOG_IDS: Record<string, unknown> = CATALOG;

const SELF = "/setup/bridge";

/** この PC がもうつながっているか：id が分かれば一覧のこの PC の行が live か、分からなければこの PC の /ping の connected
 *  （ほかの PC の行は見ない。つないでいない 2 台目の PC は /ping の device_id も覚えた id も無い・K1512-UI-033） */
const thisLive = (devices: readonly Device[], thisId: string | null, ping: { connected?: boolean } | null): boolean =>
  thisId ? devices.some((d) => d.id === thisId && d.state === "live") : ping?.connected === true;

type Code = { code: string; expiresAt: number };
export type Problem =
  { kind: "expired" } | { kind: "forbidden" } | { kind: "wait"; sec: number } | { kind: "code"; code: string };

export function useConnectPc(from: string | null, opts: { onTaken?: (os: Os) => void } = {}) {
  const back = safeFrom(from);
  const here = back ? `${SELF}?from=${encodeURIComponent(back)}` : SELF;
  const [ready, setReady] = useState(false);
  const { where, bridge } = useWhere();
  const [code, setCode] = useState<Code | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<Problem | null>(null);
  /** 受け取りの失敗の文（小窓の 1 段目の中）と、本文の知らせ（この PC の Bridge に渡した結果） */
  const [takeError, setTakeError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [received, setReceived] = useState(false);
  const [otherAccount, setOtherAccount] = useState(false);
  const [devices, setDevices] = useState<Device[] | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const autoTried = useRef(false);
  /** この端末に Bridge を入れられるか（K-373・開いたとき 1 回だけ読む・null＝まだ読んでいない）。読む所はここだけ（行の区画にも渡す） */
  const [pairable, setPairable] = useState<boolean | null>(null);
  /** 受け取るボタンを選ぶ端末の OS（開いたとき 1 回） */
  const [device, setDevice] = useState<Device3>("unknown");
  useEffect(() => {
    setPairable(canPairHere(pairHintsOf(navigator)));
    setDevice(deviceOf(pairHintsOf(navigator)));
  }, []);
  /** 一覧が読めない（まだ一覧が無いときだけ画面に出す・読めたら消す） */
  const [listProblem, setListProblem] = useState<string | null>(null);
  /** 見続けていて切れた行の id（上の知らせ）。前の読みは ref に持つ */
  const [lostIds, setLostIds] = useState<readonly string[]>([]);
  const prevDevices = useRef<readonly Device[] | null>(null);
  /** 小窓を開いた時に在った行の id（後から出た行＝アプリがコードを受け取った行） */
  const openIds = useRef<ReadonlySet<string>>(new Set());

  /** 一覧の新しい読み：切れた行を足し、lost でなくなった行・無くなった行を外す */
  const take = useCallback((next: Device[]) => {
    const gone = lostNow(prevDevices.current, next).map((d) => d.id);
    prevDevices.current = next;
    setListProblem(null);
    setDevices(next);
    setLostIds((xs) => {
      const still = xs.filter((id) => next.some((d) => d.id === id && usableOf(d) === "lost"));
      const add = gone.filter((id) => !still.includes(id));
      return add.length || still.length !== xs.length ? [...still, ...add] : xs;
    });
  }, []);

  // ログインしていなければログインへ。入ったらこの画面に戻る（戻す先は中の道だけ）
  useEffect(() => {
    if (!getToken()) window.location.replace(`/login?next=${encodeURIComponent(here)}`);
    else setReady(true);
  }, [here]);

  const fail = useCallback((r: CallErr) => {
    if (r.kind === "unauthenticated") setProblem({ kind: "expired" });
    else if (r.kind === "forbidden") setProblem({ kind: "forbidden" });
    else if (r.kind === "rate_limited") setProblem({ kind: "wait", sec: r.retryAfterSec ?? 60 });
    else setProblem({ kind: "code", code: r.code in CATALOG_IDS ? r.code : PAGE_ERROR.loadFailed });
  }, []);

  const newCode = useCallback(async (): Promise<string | null> => {
    setBusy(true);
    try {
      const r = await call("createPairingCode", { body: {}, screenId: "bridge-setup" });
      if (!r.ok) {
        fail(r);
        return null;
      }
      setProblem(null);
      setCode({ code: r.data.code ?? "", expiresAt: new Date(r.data.expires_at ?? Date.now()).getTime() });
      return r.data.code ?? null;
    } finally {
      setBusy(false);
    }
  }, [fail]);

  // 生きている知らせを見続ける（眠っている PC が起きたら、画面が自分で「つながっています」に戻る）
  useEffect(() => {
    if (!ready) return;
    return pollDevices(
      (d) => take(d),
      (r) => fail(r),
      undefined,
      (r) => setListProblem(r.code in CATALOG_IDS ? r.code : PAGE_ERROR.loadFailed),
    );
  }, [ready, fail, take]);

  const live = devices?.find((d) => d.state === "live") ?? null;
  const known = devices?.some((d) => d.state === "live" || d.state === "asleep") ?? false;

  const connectLocal = useCallback(
    async (allowSwitch = false) => {
      const c = await newCode();
      if (!c) return;
      const r = await pairViaLocal(c, allowSwitch);
      if (r.ok) {
        setOtherAccount(false);
        // Bridge の窓の中は「使えるかを確かめています…」を画面が出す（本文の下の知らせは出さない）
        setNote(where === "app" ? null : "この PC の Bridge にコードを渡しました。アプリからの返事を待っています…");
      } else {
        setOtherAccount(Boolean(r.otherAccount));
        // 別のアカウント：この PC のカード（other-account）が言うので、本文の下の知らせは出さない（下絵 v105-installed-other-account）
        //   Bridge の窓の中はカードが出ない（thisPcKindOf の ⓪）ので、答えの文を本文の下に出す（K1512-UI-031）
        setNote(r.otherAccount && where !== "app" ? null : r.message);
      }
    },
    [newCode, where],
  );

  // 開いた最初の 1 回：ブラウザ（Bridge なし）で、つながっている・切れている PC が無ければ、つなぐ小窓を開いてコードを出す。
  //   Bridge の窓の中は開いた時点で自分でつながる。「あとで」と × で閉じたら、読み直しても開き直さない。
  //   Bridge を入れられない端末（スマホ・タブレット・K-373）では小窓を開かず、コードも作らない。見分けを読み終えてから決める
  //   この PC で前に Bridge を見た（閉じている Bridge のカードが出る・K-1512）なら小窓は開かない
  //   Bridge の窓の中で自分でつながないのは、この PC の行がもう live の時だけ（ほかの PC が live でも、この PC はつなぐ。
  //   つながずに「つなぎました・確かめています」を出したままにしない）。この PC の id が分からない時は /ping の connected で決める
  useEffect(() => {
    if (!ready || autoTried.current || devices === null || where === "loading" || pairable === null) return;
    autoTried.current = true;
    if (where === "web" && !known) {
      if (!pairable || seenBefore()) return;
      openIds.current = new Set(devices.map((d) => d.id));
      setDialogOpen(true);
      void newCode();
    } else if (where === "app" && !thisLive(devices, thisPcIdOf(bridge, rememberedDevice()), bridge))
      void connectLocal();
  }, [ready, where, bridge, devices, known, pairable, newCode, connectLocal]);

  // 小窓を閉じたら（「あとで」・×・Esc・つながって自分で閉じた）コードを消す。閉じている間は使える鍵を作らない
  const closeDialog = useCallback(() => {
    setDialogOpen(false);
    setCode(null);
  }, []);

  // 小窓を開いた後に出た行（アプリがコードを受け取った）。小窓はこの行の 2 段目・3 段目を見せる
  const fresh = dialogOpen ? (devices?.find((d) => !openIds.current.has(d.id)) ?? null) : null;
  const freshUsable = fresh ? usableOf(fresh) : null;
  /** 新しい行が使える（usable が無い前の答えは live）になった */
  const freshDone = fresh !== null && (freshUsable === "ready" || (freshUsable === null && fresh.state === "live"));

  // 新しい行が使えるになった・この PC で Bridge が見つかったら、小窓は自分で閉じる（後ろの行・この PC の Bridge のカードに戻る）
  useEffect(() => {
    if (dialogOpen && (freshDone || where === "installed" || where === "app")) closeDialog();
  }, [dialogOpen, freshDone, where, closeDialog]);

  // 期限が来たら、画面が自分で新しいコードに替える（10 分・1 回だけ）。替えるのは小窓が開いている間だけ。
  //   待ちは setTimeout の上限で頭打ち（口が遠い期限を返しても、すぐ取り直しを繰り返さない）
  useEffect(() => {
    if (!code || !dialogOpen || where !== "web") return;
    const t = setTimeout(() => void newCode(), codeWait(code.expiresAt, Date.now()));
    return () => clearTimeout(t);
  }, [code, dialogOpen, where, newCode]);

  // 開き直したら、前のコードを出さずに新しいコードを取る
  const openDialog = () => {
    openIds.current = new Set((devices ?? []).map((d) => d.id));
    setCode(null);
    setDialogOpen(true);
    void newCode();
  };

  const download = async (os: Os) => {
    setTakeError(null);
    // 置き場が外なら署名 URL を普通のリンクとして開く・手元なら中身を保存させる（D-128.153）
    const r = await getInstaller(os);
    if (!r.ok) {
      if (r.status === 401) return setProblem({ kind: "expired" });
      return setTakeError(errorText(r.code in CATALOG_IDS ? r.code : PAGE_ERROR.loadFailed).entry.message);
    }
    // 受け取りに成功したときだけ 1 段目を済にする（失敗で ✓ にしない）。知らせと越え方は受け取る段の差す物（take-help.tsx）
    setReceived(true);
    opts.onTaken?.(os);
  };

  // 一覧を 1 回だけ読み直す（K-349・後の葉が、PC を外した後などに呼ぶ）。失敗は何もしない（次の 5 秒の読みで追いつく）。時計は挟まない
  const reload = useCallback(async (): Promise<void> => {
    const r = await call("listMyDevices", { screenId: "bridge-setup" });
    if (r.ok) take(r.data as unknown as Device[]);
  }, [take]);

  return {
    back,
    here,
    ready,
    where,
    bridge,
    code,
    busy,
    problem,
    takeError,
    note,
    received,
    otherAccount,
    devices,
    dialogOpen,
    live,
    device,
    listProblem,
    /** この PC の id（/ping の device_id を先に、無ければ覚えた id・use-this-pc.ts の thisId と同じ値） */
    thisId: thisPcIdOf(bridge, rememberedDevice()),
    /** 見続けていて切れた行（上の知らせ） */
    lostRows: (devices ?? []).filter((d) => lostIds.includes(d.id)),
    /** 小窓を開いた後に出た行（小窓が開いている間だけ） */
    fresh,
    /** 一覧に並べる行。小窓が開いている間、後から出た行（usable の在る答え）は小窓が受け持つので並べない（下絵 v105-web-verifying の後ろは空） */
    listed:
      dialogOpen && where === "web"
        ? (devices ?? []).filter((d) => openIds.current.has(d.id) || usableOf(d) === null)
        : (devices ?? []),
    /** 読むまでは true（描き直しの食い違いを出さない） */
    canPair: pairable ?? true,
    newCode,
    connectLocal,
    openDialog,
    closeDialog,
    setDialogOpen,
    download,
    reload,
  };
}
