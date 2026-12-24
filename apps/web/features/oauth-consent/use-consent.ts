"use client";
// K-1515 許可の画面の動き：頼みとログインを読む（2 本を同時に 1 回ずつ）・ワークスペースを選ぶ・許す／断る・取り直し・戻り先へ移る。
//   口は契約の getOAuthConsent・decideOAuthConsent・getMe（K-1514）と signOut（@/lib/auth）。401 は共通の入り直し（ApiProvider）
import { useCallback, useEffect, useRef, useState } from "react";
import { CATALOG } from "@kaname/errors/catalog";
import { PAGE_ERROR } from "@/components/k/error-of";
import { call } from "@/lib/api/call";
import { signOut } from "@/lib/auth";
import {
  AGAIN_TEXT,
  DCR_TEXT,
  DEFAULT_MODE,
  DENY_FAILED_TEXT,
  FAILED_TEXT,
  isConfirmMode,
  isRequestId,
  offOf,
  pickDefault,
  readConsent,
  safeRedirect,
  type CapOff,
  type ConfirmMode,
  type ConsentData,
  type ConsentWorkspace,
} from "./caps";
import type { Who } from "./views";

const SCREEN = "login";
type Decision = "allow" | "deny";

export type ConsentView =
  | { kind: "checking" }
  | { kind: "bad" }
  | { kind: "expired" }
  | { kind: "readFailed"; message: string }
  | { kind: "noWs"; data: ConsentData }
  | { kind: "ready"; data: ConsentData; who: Who }
  | { kind: "done"; clientName: string; allowed: boolean; to: string };

const catalogText = (code: string): string | null => CATALOG[code]?.message ?? null;
const readFailedText = (): string => catalogText(PAGE_ERROR.down) ?? "";

function readWho(data: unknown): Who | null {
  const m = (data as { member?: Record<string, unknown> } | null | undefined)?.member;
  if (!m || typeof m["id"] !== "string" || typeof m["name"] !== "string" || typeof m["email"] !== "string") return null;
  return { id: m["id"], name: m["name"], email: m["email"] };
}

/** 頼みと自分を読んで、出す形を決める（401 は入り直しへ移るので確かめている形のまま） */
async function load(request: string): Promise<ConsentView> {
  const [c, me] = await Promise.all([
    call("getOAuthConsent", { query: { request }, screenId: SCREEN }),
    call("getMe", { screenId: SCREEN }),
  ]);
  if (!c.ok && c.status === 401) return { kind: "checking" };
  if (!me.ok && me.status === 401) return { kind: "checking" };
  if (!c.ok) {
    if (c.status === 404) return { kind: "expired" };
    if (c.status === 422) return { kind: "bad" };
    return { kind: "readFailed", message: readFailedText() };
  }
  const data = readConsent(c.data);
  if (!data) return { kind: "bad" };
  const who = me.ok ? readWho(me.data) : null;
  if (!who) return { kind: "readFailed", message: readFailedText() };
  if (data.workspaces.length === 0) return { kind: "noWs", data };
  return { kind: "ready", data, who };
}

export interface ConsentState {
  view: ConsentView;
  selected: ConsentWorkspace | null;
  off: CapOff;
  /** 確かめのしかた（K-1601・既定は ask＝毎回確かめる） */
  mode: ConfirmMode;
  notes: string[];
  busy: Decision | null;
  error: string | null;
  stepUp: boolean;
  pick: (id: string) => void;
  pickMode: (v: string) => void;
  decide: (d: Decision) => void;
  reload: () => void;
  stepUpDone: () => void;
  stepUpCancel: () => void;
  switchAccount: () => void;
  goBack: () => void;
  openHome: () => void;
}

export function useConsent(request: string | null, error: string | null): ConsentState {
  const usable = !error && isRequestId(request);
  const [view, setView] = useState<ConsentView>(usable ? { kind: "checking" } : { kind: "bad" });
  const [pickedId, setPickedId] = useState<string | null>(null);
  const [mode, setMode] = useState<ConfirmMode>(DEFAULT_MODE);
  const [busy, setBusy] = useState<Decision | null>(null);
  const [banner, setBanner] = useState<string | null>(null);
  const [stepUp, setStepUp] = useState(false);
  /** 押し直しの印は許すと断るで 1 つ（答え待ちの間はどちらを押しても送らない） */
  const sending = useRef(false);
  /** 読みの番（古い読みの答えは捨てる・StrictMode の 2 度目の効果でも読みは 1 回） */
  const loads = useRef(0);
  const assigned = useRef(false);

  const read = useCallback(() => {
    if (!isRequestId(request)) return;
    const n = ++loads.current;
    setView({ kind: "checking" });
    load(request)
      .catch((): ConsentView => ({ kind: "readFailed", message: readFailedText() }))
      .then((v) => {
        if (n !== loads.current) return;
        if (v.kind === "ready") setPickedId(pickDefault(v.data.workspaces));
        setView(v);
      });
  }, [request]);

  useEffect(() => {
    if (!usable || loads.current > 0) return;
    read();
  }, [usable, read]);

  // 許した・断った：戻り先へ 1 回だけ移る
  useEffect(() => {
    if (view.kind !== "done" || assigned.current) return;
    assigned.current = true;
    window.location.assign(view.to);
  }, [view]);

  const data = view.kind === "ready" || view.kind === "noWs" ? view.data : null;
  const selected = data?.workspaces.find((w) => w.id === pickedId) ?? data?.workspaces[0] ?? null;
  const off = selected ? offOf(selected.role, selected.closedGroups) : {};
  const notes = [...(data?.client.kind === "dcr" ? [DCR_TEXT] : []), ...(selected?.connected ? [AGAIN_TEXT] : [])];

  const send = useCallback(
    async (d: Decision) => {
      if (!data || !isRequestId(request) || sending.current) return;
      if (d === "allow" && !selected) return;
      sending.current = true;
      setBusy(d);
      setBanner(null);
      const failed = d === "allow" ? FAILED_TEXT : DENY_FAILED_TEXT;
      const body =
        d === "allow"
          ? { request, decision: d, workspace_id: selected!.id, confirm_mode: mode }
          : { request, decision: d };
      try {
        const r = await call("decideOAuthConsent", { body, screenId: SCREEN });
        if (r.ok) {
          const to = safeRedirect((r.data as { redirect_to?: unknown } | undefined)?.redirect_to);
          setView(to ? { kind: "done", clientName: data.client.name, allowed: d === "allow", to } : { kind: "bad" });
          return;
        }
        if (r.status === 401) return; // 入り直しへ移る（ApiProvider）
        if (r.status === 404) return setView({ kind: "expired" });
        if (r.kind === "step_up" && d === "allow") return setStepUp(true);
        if (r.status === 403 && r.code === "E-AUTH-025")
          return setBanner(r.message ?? catalogText("E-AUTH-025") ?? failed);
        setBanner(failed);
      } catch {
        setBanner(failed); // 網が切れた（口に届かない）：押し直せる
      } finally {
        sending.current = false;
        setBusy(null);
      }
    },
    [data, request, selected, mode],
  );

  const toLogin = useCallback(async () => {
    const next = `${window.location.pathname}${window.location.search}`;
    await signOut();
    window.location.assign(`/login?next=${encodeURIComponent(next)}`);
  }, []);

  return {
    view,
    selected,
    off,
    mode,
    notes,
    busy,
    error: banner,
    stepUp,
    pick: (id) => {
      setPickedId(id);
      setBanner(null);
    },
    pickMode: (v) => {
      if (isConfirmMode(v)) setMode(v);
    },
    decide: (d) => void send(d),
    reload: read,
    stepUpDone: () => {
      setStepUp(false);
      void send("allow");
    },
    stepUpCancel: () => setStepUp(false),
    switchAccount: () => void toLogin(),
    goBack: () => {
      if (view.kind === "done") window.location.assign(view.to);
    },
    openHome: () => window.location.assign("/"),
  };
}
