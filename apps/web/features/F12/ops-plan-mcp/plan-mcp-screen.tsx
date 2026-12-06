"use client";
// 配るもの › プラン › Claude から使う（/ops/skills/plans/mcp・K-1518）の入れ物。getOpsMcpPlanCaps を 1 回読み → 部品 PlanMcpPage に表と押したときの関数を渡す。
//   トグルはその場で表だけを変え（口を呼ばない）、「確かめて保存する…」で影響の口を 1 回 → 確かめの小窓 → 保存の口（理由・本人確認・版）。
//   403 STEP_UP_REQUIRED → 取り直し → 同じ体で 1 回だけやり直す。409 E-OPS-027 は上書きせず先の人と時刻を出す（帯の「元に戻す」で読み直す）。
//   送っている間は 2 回目を送らない。「配るもの」の無い運営の人（can_edit が偽）は見るだけ。書きかけで離れるときは共通の確かめ
import { useQueryClient } from "@tanstack/react-query";
import type { Route } from "next";
import { usePathname, useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { StepUp } from "@/features/F1/security/step-up";
import { useLeaveGuard } from "@/components/k";
import { PlansFallback, openProposals, plansHrefs, useRelogin } from "@/features/F12/ops2/plans-screen";
import { useOpsPlans } from "@/features/F12/ops2/use-ops-plans";
import {
  changeRows,
  closedOf,
  conflictText,
  countChanged,
  gridOf,
  happenings,
  impactView,
  isCaps,
  isImpact,
  revertGrid,
  savedText,
  toggleCell,
  type McpCaps,
  type McpGrid,
  type McpImpact,
} from "./plan-mcp-shape";
import { CAPS_KEY, previewCaps, saveCaps, useMcpCaps, type SaveCapsBody } from "./use-plan-mcp";
import { McpSaveConfirm, PlanMcpPage, type McpNotice } from "./plan-mcp-views";

const READONLY_NOTE = "「配るもの」ができる運営の人だけが変えられます";
const SAVING_NOTE = "保存しています";
const STEP_UP_REASON = "Claude から使える物を変える前に、本人か確かめます";
const SAVE_FAILED = "保存できませんでした。何も変わっていません。もう一度押してください";
const CONFLICT_PLAIN = "ほかの運営の人が先に変えました。読み直してから、もう一度変えてください";

type Msg = Exclude<McpNotice, { kind: "readonly" } | { kind: "empty" }>;

/** 409 の detail（by_name・at）を読む。形が違えば null */
function detailOf(body: Record<string, unknown>): { by_name: string | null; at: string } | null {
  const d = body["detail"];
  if (d === null || typeof d !== "object") return null;
  const { by_name, at } = d as { by_name?: unknown; at?: unknown };
  if (typeof at !== "string" || Number.isNaN(Date.parse(at))) return null;
  return { by_name: typeof by_name === "string" ? by_name : null, at };
}
const metaNum = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) ? v : 0);

export function PlanMcpScreen() {
  const caps = useMcpCaps();
  const plans = useOpsPlans(); // 変える案の札の数と行き先だけ（可否と同時に読む）
  useRelogin(caps.data?.kind === "login");

  if (caps.data?.kind === "login") return null;
  if (caps.data?.kind === "forbidden") return <PlansFallback title="Claude から使える物" kind="forbidden" />;
  const open = plans.data?.kind === "ok" ? openProposals(plans.data.data) : { count: 0, first: null };
  const frame = { hrefs: plansHrefs(open.first), proposals: open.count };
  if (caps.isPending) return <PlanMcpPage load="loading" groups={[]} plans={[]} grid={{}} notice={null} {...frame} />;
  if (caps.data?.kind !== "ok")
    return (
      <PlanMcpPage
        load="error"
        groups={[]}
        plans={[]}
        grid={{}}
        notice={null}
        onRetry={() => void caps.refetch()}
        {...frame}
      />
    );
  return <PlanMcpEditor data={caps.data.data} reread={() => void caps.refetch()} {...frame} />;
}

function PlanMcpEditor({
  data,
  reread,
  hrefs,
  proposals,
}: {
  data: McpCaps;
  reread: () => void;
  hrefs: ReturnType<typeof plansHrefs>;
  proposals: number;
}) {
  const qc = useQueryClient();
  const router = useRouter();
  const pathname = usePathname();
  // 表は読んだ値（src）ごとに持つ。読み直した・保存した値が来たら、その値から作り直す
  const [edit, setEdit] = useState<{ src: McpCaps; grid: McpGrid } | null>(null);
  const grid = edit && edit.src === data ? edit.grid : gridOf(data);
  const [msg, setMsg] = useState<Msg | null>(null);
  const [impact, setImpact] = useState<McpImpact | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [saveErr, setSaveErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [stepUp, setStepUp] = useState(false);
  const previewing = useRef(false);
  const sending = useRef(false);
  const needStepUp = useRef(false);
  const pending = useRef<SaveCapsBody | null>(null);

  const count = countChanged(grid);
  const guard = useLeaveGuard(count > 0 && !busy);
  const toLogin = () => router.replace(`/ops/login?next=${encodeURIComponent(pathname)}` as Route);
  const closeConfirm = () => {
    setConfirmOpen(false);
    setSaveErr(null);
  };
  /** 読み直す（表は新しい値から作り直す） */
  const refresh = () => {
    setEdit(null);
    reread();
  };

  const lockedNote = !data.can_edit ? READONLY_NOTE : busy ? SAVING_NOTE : undefined;
  const notice: McpNotice | null = !data.can_edit
    ? { kind: "readonly" }
    : (msg ?? (data.plans.length > 0 && data.plans.every((p) => p.active_places === 0) ? { kind: "empty" } : null));

  const onToggle = (plan: string, group: string) => {
    if (lockedNote !== undefined) return;
    setEdit({ src: data, grid: toggleCell(grid, plan, group) });
    if (msg?.kind === "saved") setMsg(null);
  };
  const onRevert = () => {
    if (lockedNote !== undefined) return;
    if (msg?.kind === "conflict") {
      setMsg(null);
      refresh(); // 先の人の値を読み直す（あなたの変えは消える）
      return;
    }
    setEdit({ src: data, grid: revertGrid(grid) });
  };

  const onOpenConfirm = async () => {
    if (previewing.current || confirmOpen || lockedNote !== undefined || count === 0) return;
    previewing.current = true;
    try {
      let r: Awaited<ReturnType<typeof previewCaps>> | null;
      try {
        r = await previewCaps(closedOf(grid, data.groups));
      } catch {
        r = null; // 網が切れた：下で「影響を読み込めませんでした」を出す（飲み込まない）
      }
      if (r?.ok && isImpact(r.data)) {
        if (msg?.kind === "preview_failed") setMsg(null);
        setImpact(r.data);
        setReason("");
        setSaveErr(null);
        setConfirmOpen(true);
        return;
      }
      if (r && !r.ok && r.status === 401) return toLogin();
      if (r && !r.ok && r.status === 403) return refresh();
      setMsg({ kind: "preview_failed" });
    } finally {
      previewing.current = false;
    }
  };

  const put = async (body: SaveCapsBody, retried: boolean): Promise<void> => {
    if (!retried && needStepUp.current) {
      pending.current = body;
      setStepUp(true);
      return;
    }
    let r: Awaited<ReturnType<typeof saveCaps>>;
    try {
      r = await saveCaps(body);
    } catch {
      setSaveErr(SAVE_FAILED); // 網が切れた
      return;
    }
    if (r.ok || r.kind !== "step_up") needStepUp.current = false;
    if (r.ok) {
      closeConfirm();
      setMsg({
        kind: "saved",
        ...savedText(impact?.changes ?? [], {
          notified_places: metaNum(r.meta["notified_places"]),
          notified_people: metaNum(r.meta["notified_people"]),
        }),
      });
      setEdit(null);
      if (isCaps(r.data)) qc.setQueryData(CAPS_KEY, { kind: "ok", data: r.data });
      else reread();
      return;
    }
    if (r.kind === "step_up" && !retried) {
      pending.current = body;
      needStepUp.current = true;
      setStepUp(true);
      return;
    }
    if (r.status === 401) return toLogin();
    if (r.status === 409) {
      closeConfirm();
      const d = detailOf(r.body);
      setMsg({ kind: "conflict", text: d ? conflictText(d) : CONFLICT_PLAIN });
      return;
    }
    if (r.status === 403) {
      closeConfirm();
      return refresh();
    }
    setSaveErr(SAVE_FAILED);
  };

  const send = async (body: SaveCapsBody, retried = false) => {
    if (sending.current) return;
    sending.current = true;
    setBusy(true);
    try {
      await put(body, retried);
    } finally {
      sending.current = false;
      setBusy(false);
    }
  };
  const onSave = () => {
    if (sending.current || reason.trim() === "") return;
    setSaveErr(null);
    void send({ closed: closedOf(grid, data.groups), version: data.version, reason });
  };

  const view = impact ? impactView(impact, data.groups, data.plans) : null;
  return (
    <>
      <PlanMcpPage
        load="ready"
        groups={data.groups}
        plans={data.plans}
        grid={grid}
        notice={notice}
        lockedNote={lockedNote}
        hrefs={hrefs}
        proposals={proposals}
        guard={guard.confirmLeave}
        onToggle={onToggle}
        onRevert={onRevert}
        onOpenConfirm={() => void onOpenConfirm()}
      />
      {impact && view ? (
        <McpSaveConfirm
          open={confirmOpen && !stepUp}
          changes={changeRows(impact.changes, data.groups)}
          impact={view}
          places={impact.places}
          steps={happenings(impact.places)}
          reason={reason}
          onReason={setReason}
          busy={busy}
          error={saveErr}
          onConfirm={onSave}
          onCancel={closeConfirm}
        />
      ) : null}
      <StepUp
        open={stepUp}
        reason={STEP_UP_REASON}
        screenId="ops-skills"
        onDone={() => {
          setStepUp(false);
          const again = pending.current;
          pending.current = null;
          if (again) void send(again, true); // 同じ体で 1 回だけやり直す
        }}
        onCancel={() => {
          setStepUp(false);
          pending.current = null; // やめた：何も送らない（確かめの小窓は開いたまま）
        }}
      />
      {guard.dialog}
    </>
  );
}
