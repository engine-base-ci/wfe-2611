"use client";
// チケットの設定「優先度」の入れ物（K-1426・読む口は K-1422・書く口 4 本は K-1423）：一覧・直す行（1 行だけ）・足す（小窓）・
//   消す（使っている段は移す先を選ぶ小窓）・つまみで並べ替える（状態のタブと同じ use-grip-order.ts）。
//   見た目は priority-panel.tsx（下絵 /dev/mock/v104-controls/priorities と同じ部品）に値と動きを渡すだけ。
//   出し分け：入力の確かめ（空・21 字以上）と 409 E-PRI-001 は名前の欄の下・E-PRI-007 は理由の欄の所／保存・並べ替えの断りと失敗は一覧の上の帯（赤い箱）／
//   足すの断り（E-PRI-001・002）は小窓の名前の欄の下・そのほかの失敗は小窓の上の赤い箱／消すの E-PRI-005・006 は小窓の中の赤字と読み直し・
//   そのほかの失敗は小窓の中の赤い箱。どれも書いた中身は残し、押し直せる。読む口が 403 なら入れ物の onForbidden（権限が無い画面）
import { useEffect, useMemo, useRef, useState } from "react";
import { CATALOG } from "@kaname/errors/catalog";
import { Button, NoticeBox, useNotify } from "@/components/k";
import type { CallErr } from "@/lib/api/call";
import { failureCode, type SettingsPanelProps } from "./kinds-container";
import { trimName } from "./kinds-shape";
import {
  NEW_PRIORITY,
  PRIORITY_MAX,
  moveToOf,
  priorityDraftOf,
  priorityPatch,
  priorityProblem,
  shapePriorities,
  type PriorityAnswer,
  type PriorityDraft,
} from "./priorities-shape";
import {
  PrioritiesPanel,
  PriorityAddDialog,
  PriorityDeleteDialog,
  type PrioritiesLive,
  type PriorityDraftLive,
} from "./priority-panel";
import { moveRow } from "./stages-shape";
import { useUnsaved } from "./unsaved-guard";
import { useGripOrder } from "./use-grip-order";
import {
  useCreatePriority,
  useDeletePriority,
  useReorderPriorities,
  useSavePriority,
  useTicketPriorities,
} from "./use-priorities";
import { SettingsLoading } from "./views";

const LOAD_FAILED = "優先度を読めませんでした";
const RETRY = "もう一度読む";
const NAME_TAKEN = "E-PRI-001";
const DEFAULT_REASON = "E-PRI-007";
const ADD_INLINE = new Set(["E-PRI-001", "E-PRI-002"]);
const IN_USE = "E-PRI-005";
const BAD_MOVE_TO = "E-PRI-006";

const msgOf = (code: string): string => CATALOG[code]?.message ?? "";
const failureText = (err: CallErr | null): string => msgOf(failureCode(err));
/** 並べ替えはどこへでも動かせる */
const anyWhere = (to: number, size: number): boolean => to >= 0 && to < size;

interface Edit {
  id: string;
  draft: PriorityDraft;
}
interface Del {
  id: string;
  name: string;
  /** 口が返した使っている数（E-PRI-005 の detail.ticket_count・読み直す前の数） */
  told?: number;
  to: string | null;
}

export function PrioritiesContainer({ onForbidden }: SettingsPanelProps) {
  const list = useTicketPriorities("masters");
  const save = useSavePriority();
  const create = useCreatePriority();
  const remove = useDeletePriority();
  const reorder = useReorderPriorities();
  const notify = useNotify();
  const { setDirty, confirmLeave } = useUnsaved();

  const answer: readonly PriorityAnswer[] = useMemo(() => list.data ?? [], [list.data]);
  const rows = useMemo(() => shapePriorities(answer), [answer]);

  const [edit, setEdit] = useState<Edit | null>(null);
  const [nameError, setNameError] = useState<string | undefined>();
  const [reasonError, setReasonError] = useState<string | undefined>();
  const [band, setBand] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);
  const saving = useRef(false);

  const [addOpen, setAddOpen] = useState(false);
  const [addDraft, setAddDraft] = useState<PriorityDraft>(NEW_PRIORITY);
  const [addError, setAddError] = useState<string | undefined>();
  const [addNotice, setAddNotice] = useState<string | undefined>();
  const [addBusy, setAddBusy] = useState(false);

  const [del, setDel] = useState<Del | null>(null);
  const [delError, setDelError] = useState<string | undefined>();
  const [delNotice, setDelNotice] = useState<string | undefined>();
  const [delBusy, setDelBusy] = useState(false);

  const [gripBusy, setGripBusy] = useState(false);
  const ordering = useRef(false);

  const forbidden = list.error?.result?.status === 403;
  useEffect(() => {
    if (forbidden) onForbidden();
  }, [forbidden, onForbidden]);

  const base = edit ? answer.find((p) => p.id === edit.id) : undefined;
  const patch = base && edit ? priorityPatch(base, edit.draft) : {};
  const dirty = Object.keys(patch).length > 0;
  useEffect(() => {
    setDirty(dirty);
  }, [dirty, setDirty]);
  useEffect(() => () => setDirty(false), [setDirty]);

  // 移す先が読み直しで無くなったら（E-PRI-006 など）、既定の段 → 先頭を選び直す
  useEffect(() => {
    if (del && !rows.some((p) => p.id === del.to && p.id !== del.id)) {
      const to = moveToOf(rows, del.id);
      if (to !== del.to) setDel({ ...del, to });
    }
  }, [rows, del]);

  // ---------------------------------------------------------------- 並べ替え
  const listIds = rows.map((p) => p.id);
  const runReorder = async (id: string, toIndex: number) => {
    const ids = moveRow(listIds, listIds, id, toIndex);
    if (!ids || ordering.current) return;
    ordering.current = true;
    setGripBusy(true);
    setBand(undefined);
    const r = await reorder(ids);
    ordering.current = false;
    setGripBusy(false);
    if (!r.ok) setBand(failureText(r.err));
  };
  const grip = useGripOrder({
    ids: listIds,
    canMove: anyWhere,
    onDrop: (id, toIndex) => void runReorder(id, toIndex),
    busy: gripBusy,
  });

  if (list.isPending || forbidden) return <SettingsLoading />;
  if (list.isError && !list.data) {
    return (
      <div className="k-f9s-stack">
        <NoticeBox>{LOAD_FAILED}</NoticeBox>
        <div>
          <Button onClick={() => void list.refetch()}>{RETRY}</Button>
        </div>
      </div>
    );
  }

  // ---------------------------------------------------------------- 直す
  const openEdit = (id: string) => {
    const p = answer.find((x) => x.id === id);
    if (!p || edit?.id === id) return;
    confirmLeave(() => {
      setDirty(false);
      setNameError(undefined);
      setReasonError(undefined);
      setEdit({ id, draft: priorityDraftOf(p) });
    });
  };
  const cancelEdit = () => {
    setEdit(null);
    setNameError(undefined);
    setReasonError(undefined);
  };
  const onSave = async () => {
    if (saving.current || !edit || !base || !dirty) return;
    const problem = priorityProblem(edit.draft.name);
    if (problem) return setNameError(problem);
    saving.current = true;
    setBusy(true);
    setBand(undefined);
    const name = trimName(edit.draft.name) || base.name;
    const r = await save(edit.id, patch);
    saving.current = false;
    setBusy(false);
    if (r.ok) {
      setEdit(null);
      notify(`優先度「${name}」を保存しました`);
      return;
    }
    if (r.err?.code === NAME_TAKEN) return setNameError(msgOf(NAME_TAKEN));
    if (r.err?.code === DEFAULT_REASON) return setReasonError(msgOf(DEFAULT_REASON));
    setBand(failureText(r.err));
  };

  // ---------------------------------------------------------------- 足す
  const openAdd = () => {
    if (rows.length >= PRIORITY_MAX) return;
    setAddDraft(NEW_PRIORITY);
    setAddError(undefined);
    setAddNotice(undefined);
    setAddOpen(true);
  };
  const onAdd = async () => {
    if (addBusy) return;
    const problem = priorityProblem(addDraft.name);
    if (problem) return setAddError(problem);
    setAddBusy(true);
    setAddError(undefined);
    setAddNotice(undefined);
    const name = trimName(addDraft.name);
    const r = await create({ ...addDraft, name });
    setAddBusy(false);
    if (r.ok) {
      setAddOpen(false);
      notify(`優先度「${name}」を足しました`);
      return;
    }
    if (r.err && ADD_INLINE.has(r.err.code)) return setAddError(msgOf(r.err.code));
    setAddNotice(failureText(r.err));
  };

  // ---------------------------------------------------------------- 消す
  const openDelete = (id: string) => {
    const p = rows.find((x) => x.id === id);
    if (!p || p.isDefault || rows.length === 1) return;
    setBand(undefined);
    setDelError(undefined);
    setDelNotice(undefined);
    setDel({ id, name: p.name, to: moveToOf(rows, id) });
  };
  const delRow = del ? rows.find((p) => p.id === del.id) : undefined;
  /** 移すチケットの数：読み直した一覧のその段の数（読み直す前は口が返した数） */
  const delCount = delRow && delRow.used > 0 ? delRow.used : (del?.told ?? 0);
  const onDelete = async () => {
    if (delBusy || !del) return;
    setDelBusy(true);
    setDelError(undefined);
    setDelNotice(undefined);
    const { id, name } = del;
    const r = await remove(id, delCount > 0 ? del.to : null);
    setDelBusy(false);
    if (r.ok) {
      setDel(null);
      if (edit?.id === id) setEdit(null);
      return void notify(`優先度「${name}」を消しました`);
    }
    const code = r.err?.code;
    if (code === IN_USE || code === BAD_MOVE_TO) {
      const n = (r.err?.body["detail"] as { ticket_count?: unknown } | undefined)?.ticket_count;
      setDel((d) =>
        d
          ? {
              ...d,
              ...(typeof n === "number" ? { told: n } : {}),
            }
          : d,
      );
      setDelError(msgOf(code));
      void list.refetch();
      return;
    }
    setDelNotice(failureText(r.err));
  };

  // ---------------------------------------------------------------- 値と動き
  const draftLive = (
    d: PriorityDraft,
    errs: { name?: string | undefined; reason?: string | undefined },
    canSave: boolean,
    onChange: (p: Partial<PriorityDraft>) => void,
  ): PriorityDraftLive => ({
    ...d,
    nameError: errs.name,
    reasonError: errs.reason,
    canSave,
    onChange,
  });
  const live: PrioritiesLive = {
    ...(edit && base
      ? {
          draft: draftLive(edit.draft, { name: nameError, reason: reasonError }, dirty && !busy, (p) => {
            if (p.name !== undefined) setNameError(undefined);
            if (p.reasonRequired !== undefined) setReasonError(undefined);
            setEdit((e) => (e ? { ...e, draft: { ...e.draft, ...p } } : e));
          }),
        }
      : {}),
    onEdit: openEdit,
    onCancel: cancelEdit,
    onSave: () => void onSave(),
    onDelete: openDelete,
    onAdd: openAdd,
    grabbed: grip.grabbed,
    gripBusy,
    onGrab: grip.onGrab,
    onMove: grip.onMove,
    onDrop: grip.onDrop,
    onRelease: grip.onRelease,
    onDragStart: grip.onDragStart,
    onDropOn: grip.onDropOn,
  };

  const shown = grip.order ? grip.order.map((id) => rows.find((p) => p.id === id)!).filter(Boolean) : rows;
  const editingId = edit && base ? edit.id : "";
  const panel = <PrioritiesPanel rows={shown} editing={editingId} live={live} />;
  // 消す段が読み直しで消えていても、小窓の見出しのために最後に見た形で出す
  const delTarget =
    delRow ??
    (del
      ? { id: del.id, name: del.name, tone: "neutral" as const, dir: "flat" as const, reasonRequired: false, used: 0 }
      : undefined);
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
      <PriorityAddDialog
        open={addOpen}
        d={draftLive(addDraft, { name: addError }, !addBusy, (p) => {
          if (p.name !== undefined) setAddError(undefined);
          setAddDraft((d) => ({ ...d, ...p }));
        })}
        notice={addNotice}
        busy={addBusy}
        onSubmit={() => void onAdd()}
        onClose={() => setAddOpen(false)}
      />
      {delTarget ? (
        <PriorityDeleteDialog
          target={delTarget}
          rows={rows}
          to={del?.to ?? null}
          live={{
            open: del !== null,
            count: delCount,
            busy: delBusy,
            error: delError,
            notice: delNotice,
            onTo: (to) => setDel((d) => (d ? { ...d, to } : d)),
            onConfirm: () => void onDelete(),
            onClose: () => setDel(null),
          }}
        />
      ) : null}
    </>
  );
}
