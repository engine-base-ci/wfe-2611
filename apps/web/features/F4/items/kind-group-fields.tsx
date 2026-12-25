"use client";
// 詳細の属性の「種別」「グループ」「マイルストーン」の選ぶ欄（K-1458・R15・D-128.205・マイルストーンは D-128.211）。どれも KSelect で、書ける人（can.actual が真）だけ欄・ほかは顔の字。
//   種別：選び肢は listTicketKinds を欄を初めて開いたときに 1 回だけ読む（頁を開いたときは読まない・開くまでは今の種別 1 つ）。選ぶと { kind_id }（K-1457）
//   グループ：選び肢は外枠の答え（getShell の groups・SCOPES_KEY）のうち書けるグループだけ（口を足さない）。名前は「名前（頭字）」。選ぶと { scope_id }（K-1457）
//   マイルストーン：選び肢は先頭に「マイルストーンなし」（null）と listTicketMilestones（K-1490）の答え。開いたときに 1 回だけ読む。選ぶと { milestone_id }（K-1492）。
//     404（無い・消したマイルストーン）は知らせ「マイルストーンを選び直してください」で元に戻し、持っている一覧を捨てる（次に開くと読み直す）
//   一覧の口が失敗したときは選び肢は今の値のまま（知らせは出さない）・次に開くと読み直す。
//   送るのと断りの振り分けは use-prop-save.ts と prop-reject.ts。送っている間は欄が disabled。前と同じ値は送らない
//   K-1501：グループは子（詳細の child_count）が 1 以上なら送らずに確かめの小窓（move-children-confirm.tsx）を開き、移し方を選んでから 1 回送る
import { useQuery } from "@tanstack/react-query";
import { useCallback, useRef, useState, type ReactNode } from "react";
import { KSelect, colorOf, notify, type KOption } from "@/components/k";
import { Face, type Look } from "@/components/k/chip";
import { call, type CallErr } from "@/lib/api/call";
import { ONCE, SCOPES_KEY, readScopes } from "@/features/F4/create-ticket/ticket-shell";
import { rejectOf } from "./prop-reject";
import { MoveChildrenConfirm, type MoveMode } from "./move-children-confirm";
import { usePropSave, type PropBody } from "./use-prop-save";

/** 「マイルストーンなし」の選び肢の値（KSelect の値は字なので、null の代わり） */
const NO_MILESTONE = "none";

export interface KindNow {
  id: string;
  name: string;
  /** 色の鍵（画面は colorOf で読む・K-1623） */
  color_key?: string | null;
}
export interface MilestoneNow {
  id: string;
  name: string;
  due_on?: string | null;
  color_key?: string | null;
}
interface Common {
  ticketId: string;
  /** 書けるか（getTicket の can.actual） */
  canEdit: boolean;
  reload: () => Promise<void>;
}

/** 期日 YYYY-MM-DD → MM/DD（マイルストーンの顔の期日） */
const monthDay = (ymd: string | null | undefined): string | undefined =>
  ymd ? ymd.slice(5, 10).replace("-", "/") : undefined;

const kindOption = (k: KindNow): KOption => ({
  value: k.id,
  label: k.name,
  look: { kind: "kind", name: k.name, color: colorOf(k) },
});
const milestoneLook = (m: MilestoneNow): Look => {
  const due = monthDay(m.due_on);
  return { kind: "milestone", name: m.name, color: colorOf(m), ...(due ? { due } : {}) };
};
const NONE_OPTION: KOption = {
  value: NO_MILESTONE,
  label: "マイルストーンなし",
  look: { kind: "plain", name: "マイルストーンなし" },
};

/** 欄を初めて開いたときに 1 回だけ読む一覧。失敗・捨てた後は次に開いたときに読み直す */
function useOpenList<T>(read: () => Promise<T[] | null>): { rows: T[] | null; open: () => void; drop: () => void } {
  const [rows, setRows] = useState<T[] | null>(null);
  const state = useRef<"none" | "loading" | "done">("none");
  const open = useCallback(() => {
    if (state.current !== "none") return;
    state.current = "loading";
    const settle = (r: T[] | null) => {
      state.current = r ? "done" : "none";
      setRows(r);
    };
    // 網の失敗（call が投げた）も口の断りと同じ扱い：選び肢は今の値のまま・知らせは出さない・次に開くと読み直す（K-1458 の決め）
    void read().then(settle, () => settle(null));
  }, [read]);
  const drop = useCallback(() => {
    state.current = "none";
    setRows(null);
  }, []);
  return { rows, open, drop };
}

async function readKinds(): Promise<KindNow[] | null> {
  const r = await call("listTicketKinds", { screenId: "tickets" });
  if (!r.ok) return null;
  return r.data.flatMap((k) => (k.id && k.name ? [{ id: k.id, name: k.name, color_key: k.color_key ?? null }] : []));
}

async function readMilestones(): Promise<MilestoneNow[] | null> {
  const r = await call("listTicketMilestones", { screenId: "tickets" });
  if (!r.ok) return null;
  return r.data.flatMap((m) =>
    m.id && m.name ? [{ id: m.id, name: m.name, due_on: m.due_on ?? null, color_key: m.color_key ?? null }] : [],
  );
}

/** 欄を押す・キーで開く手前で一覧を読み始める（KSelect は開いたことを外に知らせないので、引き金の手前で拾う） */
export function OpenWatch({ onOpen, children }: { onOpen: () => void; children: ReactNode }) {
  return (
    <span className="k-prop-pick" onPointerDownCapture={onOpen} onKeyDownCapture={onOpen}>
      {children}
    </span>
  );
}

interface PickProps extends Common {
  label: string;
  name: string;
  options: readonly KOption[];
  value: string;
  /** 選んだ値 → 送る体（同じ値・送らない値は null） */
  bodyOf: (v: string) => PropBody | null;
  reject: (r: CallErr) => ReturnType<typeof rejectOf>;
  onOpen?: () => void;
  /** 送る前に止める（真を返すと送らない・K-1501 の小窓を開く） */
  hold?: (v: string) => boolean;
}

/** 選ぶ欄 1 つ：選ぶと 1 回送り、断りは知らせを出す（値は詳細の答えのまま＝断れば元の値） */
function PickField(p: PickProps): ReactNode {
  const { save, busy } = usePropSave(p.ticketId, p.reload, p.reject);
  const [error, setError] = useState<string | null>(null);
  const pick = async (v: string | null) => {
    const body = v === null || v === p.value ? null : p.bodyOf(v);
    if (busy || !body || !v || p.hold?.(v)) return;
    setError(null);
    const r = await save(body);
    if (r.kind === "field") setError(r.text);
    if (r.kind === "toast" || r.kind === "gone") notify(r.text, { type: "error" });
  };
  const field = (
    <KSelect
      label={p.label}
      labelHidden
      name={p.name}
      size="row"
      placeholder=""
      options={p.options}
      value={p.options.some((o) => o.value === p.value) ? p.value : null}
      disabled={busy}
      error={error}
      onChange={(v) => void pick(v)}
    />
  );
  return p.onOpen ? <OpenWatch onOpen={p.onOpen}>{field}</OpenWatch> : field;
}

const rejectKind = (r: CallErr) => rejectOf(r, "kind");
const rejectScope = (r: CallErr) => rejectOf(r, "scope");

/** 属性「種別」 */
export function KindField({ kind, ...c }: Common & { kind: KindNow | null }): ReactNode {
  const list = useOpenList(readKinds);
  if (!kind) return null;
  if (!c.canEdit) return <Face look={kindOption(kind).look} />;
  const rows = list.rows ?? [];
  const options = rows.some((k) => k.id === kind.id)
    ? rows.map(kindOption)
    : [kindOption(kind), ...rows.map(kindOption)];
  return (
    <PickField
      {...c}
      label="種別"
      name="prop-kind"
      options={options}
      value={kind.id}
      bodyOf={(v) => ({ kind_id: v })}
      reject={rejectKind}
      onOpen={list.open}
    />
  );
}

/** 「名前（頭字）」 */
const groupLabel = (g: { name: string; ticket_prefix?: string | null }): string =>
  g.ticket_prefix ? `${g.name}（${g.ticket_prefix}）` : g.name;

/** 移し方の小窓で 1 回送る：with は { scope_id, with_children: true }・only は { scope_id }。答えが来たら閉じ、断りは知らせ */
function useMoveChildren(c: Common): {
  target: string | null;
  setTarget: (v: string | null) => void;
  busy: boolean;
  pick: (mode: MoveMode) => Promise<void>;
} {
  const { save, busy } = usePropSave(c.ticketId, c.reload, rejectScope);
  const [target, setTarget] = useState<string | null>(null);
  const pick = async (mode: MoveMode) => {
    if (!target) return;
    const body: PropBody = mode === "with" ? { scope_id: target, with_children: true } : { scope_id: target };
    const r = await save(body);
    if (r.kind === "busy") return;
    setTarget(null);
    if (r.kind !== "ok") notify(r.text, { type: "error" });
  };
  return { target, setTarget, busy, pick };
}

/** 属性「グループ」 */
export function GroupField({
  scopeId,
  childCount,
  ...c
}: Common & { scopeId: string | null; childCount: number }): ReactNode {
  const shell = useQuery({ queryKey: SCOPES_KEY, queryFn: () => readScopes("tickets"), ...ONCE });
  const move = useMoveChildren(c);
  // 移し方の小窓を閉じたら焦点をグループの欄に戻す（開く前の焦点は選ぶ欄の項目で、閉じた時には消えている・K1501-UI-004）。
  //   欄の箱を属性の値の直下に保つため包まず、直前の目印から同じ値の所の欄を引く
  const mark = useRef<HTMLSpanElement>(null);
  const backToField = useCallback(
    () => mark.current?.parentElement?.querySelector<HTMLElement>('[role="combobox"]') ?? true,
    [],
  );
  const scopes = shell.data;
  const now = scopes?.rows.find((g) => g.id === scopeId) ?? null;
  if (!now) return null;
  const look = (g: { name: string; ticket_prefix?: string | null }): Look => ({ kind: "plain", name: groupLabel(g) });
  if (!c.canEdit) return <Face look={look(now)} />;
  const writable = new Set(scopes?.writable ?? []);
  const options: KOption[] = (scopes?.rows ?? [])
    .filter((g) => writable.has(g.id))
    .map((g) => ({ value: g.id, label: groupLabel(g), look: look(g) }));
  // 今のグループが書けない（選び肢に無い）ときも、今の値の顔は出す（選べない形）
  const all = options.some((o) => o.value === now.id)
    ? options
    : [{ value: now.id, label: groupLabel(now), look: look(now), disabled: true }, ...options];
  const hold =
    childCount > 0
      ? (v: string) => {
          move.setTarget(v);
          return true;
        }
      : undefined;
  return (
    <>
      <span ref={mark} hidden />
      <PickField
        {...c}
        label="グループ"
        name="prop-group"
        options={all}
        value={now.id}
        bodyOf={(v) => ({ scope_id: v })}
        reject={rejectScope}
        hold={hold}
      />
      <MoveChildrenConfirm
        open={move.target !== null}
        count={childCount}
        busy={move.busy}
        onPick={(mode) => void move.pick(mode)}
        onCancel={() => move.setTarget(null)}
        finalFocus={backToField}
      />
    </>
  );
}

/** 属性「マイルストーン」 */
export function MilestoneField({ milestone, ...c }: Common & { milestone: MilestoneNow | null }): ReactNode {
  const list = useOpenList(readMilestones);
  const { drop } = list;
  const reject = useCallback(
    (r: CallErr) => {
      // 選んだマイルストーンが無かった：持っている一覧を捨てる（次に開くと読み直す）
      if (r.status === 404) drop();
      return rejectOf(r, "milestone");
    },
    [drop],
  );
  if (!c.canEdit) return milestone ? <Face look={milestoneLook(milestone)} /> : null;
  const rows = list.rows ?? [];
  const toOption = (m: MilestoneNow): KOption => ({ value: m.id, label: m.name, look: milestoneLook(m) });
  const listed = rows.map(toOption);
  const options =
    milestone && !rows.some((m) => m.id === milestone.id)
      ? [NONE_OPTION, toOption(milestone), ...listed]
      : [NONE_OPTION, ...listed];
  return (
    <PickField
      {...c}
      label="マイルストーン"
      name="prop-milestone"
      options={options}
      value={milestone?.id ?? NO_MILESTONE}
      bodyOf={(v) => ({ milestone_id: v === NO_MILESTONE ? null : v })}
      reject={reject}
      onOpen={list.open}
    />
  );
}
