"use client";
// 配るもの › プラン › いまのプラン（/ops/skills/plans・K-991）。listOpsPlans を 1 回読み → 部品 PlansPage に箱の値と押したときの関数を渡す。
//   決めた・差し戻した後は一覧に戻り、知らせ（role=status）を 1 回出す。403 は「この権限では見えない」・読めないは「もう一度」
import type { Route } from "next";
import { usePathname, useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { CATALOG } from "@kaname/errors/catalog";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { PAGE_ERROR, errorCodeOf } from "@/components/k/error-of";
import { ErrorState, NoAccess, PageBody, PageHeader, PageLoading } from "@/components/k";
import { FALLBACKS } from "@/lib/nav";
import type { CallErr } from "@/lib/api/call";
import { addBody, addBox, addErrors, emptyAddForm, waitingAdds, type PlanAddForm } from "./plan-add-shape";
import { planBox, type PlanOps } from "./plans-shape";
import {
  PLANS_KEY,
  PROPOSALS_KEY,
  clearFlash,
  peekFlash,
  proposePlanAdd,
  useOpsPlans,
  usePlanProposals,
} from "./use-ops-plans";
import { PlanAddDialog } from "./views-add";
import { PlansPage, type PlansHrefs } from "./views-plans";

export const PLANS_PATH = "/ops/skills/plans";
export const proposalPath = (id: string) => `${PLANS_PATH}/proposals/${encodeURIComponent(id)}`;
/** 配るものの中の行き先・プランの見方の札（本番の道） */
export function plansHrefs(open: string | null): PlansHrefs {
  return {
    nav: { ops: "/ops/skills/operations", templates: "/ops/skills/templates", plans: PLANS_PATH },
    chips: {
      now: PLANS_PATH,
      log: `${PLANS_PATH}/history`,
      mcp: `${PLANS_PATH}/mcp`,
      ...(open ? { proposal: proposalPath(open) } : {}),
    },
  };
}
/** 開いている案（下書き・待っている）の数と最初の 1 つ */
export function openProposals(plans: readonly PlanOps[]): { count: number; first: string | null } {
  const ids = plans.flatMap((p) => (p.proposal ? [p.proposal.id] : []));
  return { count: ids.length, first: ids[0] ?? null };
}

/** 入り直し（401）なら運営のログインへ移す */
export function useRelogin(need: boolean) {
  const router = useRouter();
  const pathname = usePathname();
  useEffect(() => {
    if (need) router.replace(`/ops/login?next=${encodeURIComponent(pathname)}` as Route);
  }, [need, router, pathname]);
}

/** 読めない・見えないときの頁（見出しと中身だけ） */
export function PlansFallback({
  title,
  kind,
  retry,
}: {
  title: string;
  kind: "forbidden" | "failed" | "missing";
  retry?: () => void;
}): ReactNode {
  return (
    <PageBody labelledBy="oq-plans-fallback">
      <PageHeader
        id="oq-plans-fallback"
        title={title}
        {...(kind === "forbidden" ? { sub: FALLBACKS.forbidden.title } : {})}
      />
      {kind === "forbidden" ? (
        <NoAccess />
      ) : kind === "missing" ? (
        <ErrorState code={PAGE_ERROR.notFound} acts={[PLANS_PATH]} />
      ) : (
        <ErrorState code={PAGE_ERROR.loadFailed} acts={retry ? [retry] : []} />
      )}
    </PageBody>
  );
}

const ADDED = "新しいプランの案を出しました。「値段を決める」ができる別の人が決めると増えます";
const NAME_TAKEN = "同じ名前のプランか、決める人を待っている同じ名前の案がもうあります。名前を変えてください";
const textOf = (code: string): string => CATALOG[code]?.message ?? "";
/** 出せなかったときの文。同じ名前（409 E-OPS-019）はこの小窓の字で出す（一覧の字は「このプランにはもう変える案があります」で合わない） */
const addFailText = (r: CallErr): string =>
  r.code === "E-OPS-019"
    ? NAME_TAKEN
    : textOf(r.code) || r.message || textOf(errorCodeOf(r)) || textOf(PAGE_ERROR.loadFailed);

/** ［プランを足す］の小窓の値と送り（K-1935）。送っている間は 2 回目を送らない。401 は運営のログインへ */
function usePlanAdd(firstBase: string, onDone: () => void) {
  const qc = useQueryClient();
  const [form, setForm] = useState<PlanAddForm | null>(null);
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [login, setLogin] = useState(false);
  const sending = useRef(false);
  const open = () => {
    setTried(false);
    setError(null);
    setForm(emptyAddForm(firstBase));
  };
  const close = () => setForm(null);
  const submit = async () => {
    if (!form || sending.current) return;
    setTried(true);
    const body = addBody(form);
    if (!body) return;
    sending.current = true;
    setBusy(true);
    setError(null);
    try {
      const r = await proposePlanAdd(body);
      if (r.ok) {
        setForm(null);
        await Promise.all([
          qc.invalidateQueries({ queryKey: PLANS_KEY }),
          qc.invalidateQueries({ queryKey: PROPOSALS_KEY }),
          qc.invalidateQueries({ queryKey: ["k991", "history"] }),
        ]);
        onDone();
      } else if (r.status === 401) setLogin(true);
      else setError(addFailText(r));
    } catch {
      setError(textOf(PAGE_ERROR.offline)); // 網が切れた（口に届かない）
    } finally {
      sending.current = false;
      setBusy(false);
    }
  };
  return { form, setForm, errors: form && tried ? addErrors(form) : {}, busy, error, login, open, close, submit };
}

export function PlansScreen() {
  const router = useRouter();
  const list = useOpsPlans();
  const proposals = usePlanProposals(); // 待っている新しいプランの案の箱（K-1935）。読めなくても頁は出す（箱を出さないだけ）
  const [status, setStatus] = useState(() => peekFlash());
  useEffect(() => clearFlash(), []);
  const firstBase = list.data?.kind === "ok" ? (list.data.data[0]?.plan_key ?? "") : "";
  const add = usePlanAdd(firstBase, () => setStatus(ADDED));
  useRelogin(list.data?.kind === "login" || add.login);

  if (list.data?.kind === "login") return null;
  // 答えを待つ間：まっさらにせず、どの頁とも同じ読み込み中の形（K-1576）
  if (list.isPending) return <PageLoading />;
  const res = list.data;
  if (res?.kind === "forbidden") return <PlansFallback title="プラン" kind="forbidden" />;
  if (res?.kind !== "ok") return <PlansFallback title="プラン" kind="failed" retry={() => void list.refetch()} />;

  const open = openProposals(res.data);
  const adds = proposals.data?.kind === "ok" ? waitingAdds(proposals.data.data) : [];
  return (
    <>
      <PlansPage
        plans={res.data.map((p) => ({ ...planBox(p), key: p.plan_key }))}
        onPropose={(key) => router.push(`${PLANS_PATH}/new?plan=${encodeURIComponent(key)}` as Route)}
        hrefs={plansHrefs(open.first)}
        proposals={open.count}
        status={status}
        onAdd={add.open}
        adds={adds.map((p) => ({ ...addBox(p), href: proposalPath(p.id) }))}
      />
      {add.form ? (
        <PlanAddDialog
          form={add.form}
          onChange={add.setForm}
          errors={add.errors}
          bases={res.data.map((p) => ({ value: p.plan_key, label: p.name }))}
          busy={add.busy}
          error={add.error}
          onClose={add.close}
          onSubmit={() => void add.submit()}
        />
      ) : null}
    </>
  );
}
