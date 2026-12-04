"use client";
// チケットの設定「節目」の入れ物（K-1493・読む口 K-1490・書く口 K-1491）：一覧・直す行（1 行だけ）・足す（小窓）・消す（移す／外す）・つまみで並べ替える。
//   見た目は milestone-panel.tsx（下絵 /dev/mock/v104-controls/milestones と同じ部品）に値と動きを渡すだけ。つまみの動きは共通の useGripOrder（K-1426）。
//   出し分け：入力の確かめと 409 E-MIL-001 は名前の欄の下／保存・並べ替えの断りと失敗は一覧の上の帯（赤い箱）／
//   足すの E-MIL-002 は小窓の中の赤字・そのほかの失敗は小窓の中の赤い箱／消すの E-MIL-004・005 は小窓の中の赤字・そのほかは小窓の中の赤い箱。
//   どれも書いた中身は残し、押し直せる
import { useEffect, useMemo, useRef, useState } from "react";
import { CATALOG } from "@kaname/errors/catalog";
import { Button, ErrorState, NoticeBox, useNotify } from "@/components/k";
import type { CallErr } from "@/lib/api/call";
import { failureCode, type SettingsPanelProps } from "./kinds-container";
import { trimName } from "./kinds-shape";
import {
  MilestoneAddDialog,
  MilestoneDeleteDialog,
  MilestonesPanel,
  type MilestoneDraftLive,
  type MilestonesLive,
} from "./milestone-panel";
import {
  MILESTONE_LIMIT,
  deletePlan,
  milestoneDraftOf,
  milestonePatch,
  milestoneProblems,
  shapeMilestones,
  type DeleteHow,
  type MilestoneAnswer,
  type MilestoneDraft,
  type MilestoneProblems,
} from "./milestones-shape";
import { moveRow } from "./stages-shape";
import { useUnsaved } from "./unsaved-guard";
import { useGripOrder } from "./use-grip-order";
import { SCREEN } from "./use-kinds";
import {
  useCreateMilestone,
  useDeleteMilestone,
  useReorderMilestones,
  useSaveMilestone,
  useTicketMilestones,
} from "./use-milestones";
import { SettingsLoading } from "./views";

const RETRY = "もう一度読む";
const LOAD_FAILED = "節目を読めませんでした";
const NAME_TAKEN = "E-MIL-001";
const ADD_INLINE = "E-MIL-002";
const IN_USE = "E-MIL-004";
const MOVE_GONE = "E-MIL-005";
const JST_MS = 9 * 60 * 60 * 1000;
const EMPTY: MilestoneDraft = { name: "", due: "", description: "" };

const msgOf = (code: string): string => CATALOG[code]?.message ?? "";
const failureText = (err: CallErr | null): string => msgOf(failureCode(err));
const todayJst = (): string => new Date(Date.now() + JST_MS).toISOString().slice(0, 10);
/** 節目の並べ替えはどこへでも動かせる */
const anyWhere = (to: number, size: number): boolean => to >= 0 && to < size;
const usedOf = (err: CallErr | null): number | undefined => {
  const n = (err?.body["detail"] as { ticket_count?: unknown } | undefined)?.ticket_count;
  return typeof n === "number" ? n : undefined;
};

interface Edit {
  id: string;
  draft: MilestoneDraft;
}
interface Del {
  id: string;
  how?: DeleteHow;
  to?: string;
  /** 読み直す前の使っている数（E-MIL-004 の detail.ticket_count） */
  used?: number;
  error?: string;
  notice?: string;
}

export function MilestonesContainer({ onForbidden }: SettingsPanelProps) {
  const list = useTicketMilestones(SCREEN);
  const save = useSaveMilestone();
  const create = useCreateMilestone();
  const remove = useDeleteMilestone();
  const reorder = useReorderMilestones();
  const notify = useNotify();
  const { setDirty, confirmLeave } = useUnsaved();
  const today = useMemo(todayJst, []);

  const answer: readonly MilestoneAnswer[] = useMemo(() => list.data ?? [], [list.data]);
  const rows = useMemo(() => shapeMilestones(answer), [answer]);
  const ids = useMemo(() => rows.map((r) => r.id), [rows]);

  const [edit, setEdit] = useState<Edit | null>(null);
  const [editProblems, setEditProblems] = useState<MilestoneProblems>({});
  const [band, setBand] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);
  const saving = useRef(false);

  const [addOpen, setAddOpen] = useState(false);
  const [addDraft, setAddDraft] = useState<MilestoneDraft>(EMPTY);
  const [addProblems, setAddProblems] = useState<MilestoneProblems>({});
  const [addError, setAddError] = useState<string | undefined>();
  const [addNotice, setAddNotice] = useState<string | undefined>();
  const [addBusy, setAddBusy] = useState(false);
  const adding = useRef(false);

  const [del, setDel] = useState<Del | null>(null);
  const [delBusy, setDelBusy] = useState(false);
  const deleting = useRef(false);

  const [gripBusy, setGripBusy] = useState(false);
  const ordering = useRef(false);

  // ---------------------------------------------------------------- 並べ替え
  const runReorder = async (id: string, toIndex: number) => {
    const all = moveRow(ids, ids, id, toIndex);
    if (!all || ordering.current) return;
    ordering.current = true;
    setGripBusy(true);
    setBand(undefined);
    const r = await reorder(all);
    ordering.current = false;
    setGripBusy(false);
    if (!r.ok) setBand(failureText(r.err));
  };
  const grip = useGripOrder({
    ids,
    canMove: anyWhere,
    onDrop: (id, toIndex) => void runReorder(id, toIndex),
    busy: gripBusy,
  });

  const forbidden = list.error?.result?.status === 403;
  useEffect(() => {
    if (forbidden) onForbidden();
  }, [forbidden, onForbidden]);

  const baseRow = edit ? rows.find((r) => r.id === edit.id) : undefined;
  const patch = baseRow && edit ? milestonePatch(milestoneDraftOf(baseRow), edit.draft) : {};
  const dirty = Object.keys(patch).length > 0;
  useEffect(() => {
    setDirty(dirty);
  }, [dirty, setDirty]);
  useEffect(() => () => setDirty(false), [setDirty]);

  if (list.isPending || forbidden) return <SettingsLoading />;
  if (list.isError && !list.data) {
    return (
      <div className="k-f9s-stack">
        <p className="k-f9s-hint">{LOAD_FAILED}</p>
        <ErrorState code={failureCode(list.error.result ?? null)} />
        <div>
          <Button onClick={() => void list.refetch()}>{RETRY}</Button>
        </div>
      </div>
    );
  }

  // ---------------------------------------------------------------- 直す
  const openEdit = (id: string) => {
    const r = rows.find((x) => x.id === id);
    if (!r || edit?.id === id) return;
    confirmLeave(() => {
      setDirty(false);
      setEditProblems({});
      setEdit({ id, draft: milestoneDraftOf(r) });
    });
  };
  const cancelEdit = () => {
    setEdit(null);
    setEditProblems({});
  };
  const onSave = async () => {
    if (saving.current || !edit || !baseRow || !dirty) return;
    const problems = milestoneProblems(edit.draft);
    if (Object.keys(problems).length > 0) return setEditProblems(problems);
    saving.current = true;
    setBusy(true);
    setBand(undefined);
    const name = trimName(edit.draft.name);
    const r = await save(edit.id, patch);
    saving.current = false;
    setBusy(false);
    if (r.ok) {
      setEdit(null);
      notify(`節目「${name}」を保存しました`);
      return;
    }
    if (r.err?.code === NAME_TAKEN) return setEditProblems({ name: msgOf(NAME_TAKEN) });
    setBand(failureText(r.err));
  };

  // ---------------------------------------------------------------- 足す
  const openAdd = () => {
    setAddDraft(EMPTY);
    setAddProblems({});
    setAddError(undefined);
    setAddNotice(undefined);
    setAddOpen(true);
  };
  const onAdd = async () => {
    if (adding.current) return;
    const problems = milestoneProblems(addDraft);
    if (Object.keys(problems).length > 0) return setAddProblems(problems);
    adding.current = true;
    setAddBusy(true);
    setAddError(undefined);
    setAddNotice(undefined);
    const name = trimName(addDraft.name);
    const description = trimName(addDraft.description);
    const r = await create({ name, due_on: addDraft.due, ...(description ? { description } : {}) });
    adding.current = false;
    setAddBusy(false);
    if (r.ok) {
      setAddOpen(false);
      notify(`節目「${name}」を足しました`);
      return;
    }
    if (r.err?.code === NAME_TAKEN) return setAddProblems({ name: msgOf(NAME_TAKEN) });
    if (r.err?.code === ADD_INLINE) return setAddError(msgOf(ADD_INLINE));
    setAddNotice(failureText(r.err));
  };

  // ---------------------------------------------------------------- 消す
  // 数は読み直した一覧の数（読み直す前は E-MIL-004 の detail.ticket_count）
  const delRows = del
    ? rows.map((r) => (r.id === del.id && r.used === 0 && del.used ? { ...r, used: del.used } : r))
    : rows;
  const delTarget = del ? delRows.find((r) => r.id === del.id) : undefined;
  const onDelete = async () => {
    if (deleting.current || !del || !delTarget) return;
    const plan = deletePlan(delRows, del.id, del.how);
    const to = del.to && delRows.some((r) => r.id === del.to && r.id !== del.id) ? del.to : plan.moveTo;
    deleting.current = true;
    setDelBusy(true);
    const { id } = del;
    const { name } = delTarget;
    const r = await remove(
      id,
      plan.how === "move" && to ? { moveTo: to } : plan.how === "clear" ? { clear: true } : null,
    );
    deleting.current = false;
    setDelBusy(false);
    if (r.ok) {
      setDel(null);
      if (edit?.id === id) setEdit(null);
      return void notify(`節目「${name}」を消しました`);
    }
    if (r.err?.code === IN_USE) {
      const used = usedOf(r.err);
      return setDel((d) => (d ? { id: d.id, ...(used ? { used } : {}), error: msgOf(IN_USE) } : d));
    }
    const keep = (d: Del): Del => ({ id: d.id, ...(d.used ? { used: d.used } : {}) });
    if (r.err?.code === MOVE_GONE) return setDel((d) => (d ? { ...keep(d), error: msgOf(MOVE_GONE) } : d));
    const notice = failureText(r.err);
    setDel((d) => (d ? { ...keep(d), ...(d.how ? { how: d.how } : {}), ...(d.to ? { to: d.to } : {}), notice } : d));
  };

  const draftLive = (
    draft: MilestoneDraft,
    problems: MilestoneProblems,
    set: (p: Partial<MilestoneDraft>) => void,
    clear: (k: keyof MilestoneDraft) => void,
  ): MilestoneDraftLive => ({
    draft,
    problems,
    onDraft: (p) => {
      for (const k of Object.keys(p) as (keyof MilestoneDraft)[]) clear(k);
      set(p);
    },
  });
  const dropKey =
    (set: (f: (p: MilestoneProblems) => MilestoneProblems) => void) =>
    (k: keyof MilestoneDraft): void =>
      set((p) => Object.fromEntries(Object.entries(p).filter(([key]) => key !== k)) as MilestoneProblems);

  const live: MilestonesLive = {
    ...(edit && baseRow
      ? {
          edit: {
            ...draftLive(
              edit.draft,
              editProblems,
              (p) => setEdit((e) => (e ? { ...e, draft: { ...e.draft, ...p } } : e)),
              dropKey(setEditProblems),
            ),
            canSave: dirty,
            busy,
          },
        }
      : {}),
    onEdit: openEdit,
    onCancel: cancelEdit,
    onSave: () => void onSave(),
    onDelete: (id) => {
      setBand(undefined);
      setDel({ id });
    },
    onAdd: openAdd,
    full: rows.length >= MILESTONE_LIMIT,
    grip: {
      grabbed: grip.grabbed,
      gripBusy,
      onGrab: grip.onGrab,
      onMove: grip.onMove,
      onDrop: grip.onDrop,
      onRelease: grip.onRelease,
      onDragStart: grip.onDragStart,
      onDropOn: grip.onDropOn,
    },
  };

  const shown = (grip.order ?? ids).map((id) => rows.find((r) => r.id === id)).filter((r) => r !== undefined);
  const panel = (
    <MilestonesPanel
      rows={shown.length === rows.length ? shown : rows}
      editing={edit && baseRow ? edit.id : ""}
      today={today}
      live={live}
    />
  );
  return (
    <>
      {band ? (
        <div className="k-f9s-stack">
          <NoticeBox>{band}</NoticeBox>
          {panel}
        </div>
      ) : (
        panel
      )}
      <MilestoneAddDialog
        today={today}
        live={{
          ...draftLive(addDraft, addProblems, (p) => setAddDraft((d) => ({ ...d, ...p })), dropKey(setAddProblems)),
          open: addOpen,
          error: addError,
          notice: addNotice,
          busy: addBusy,
          onSubmit: () => void onAdd(),
          onClose: () => setAddOpen(false),
        }}
      />
      {del && delTarget ? (
        <MilestoneDeleteDialog
          target={delTarget}
          rows={delRows}
          live={{
            open: true,
            how: del.how,
            to: del.to,
            error: del.error,
            notice: del.notice,
            busy: delBusy,
            onHow: (how) => setDel((d) => (d ? { ...d, how } : d)),
            onTo: (to) => setDel((d) => (d ? { ...d, to } : d)),
            onConfirm: () => void onDelete(),
            onClose: () => setDel(null),
          }}
        />
      ) : null}
    </>
  );
}
