"use client";
// メンバーの 1 人の所属と役割をその場で直す入れ物（K-1702・T-67）。区画（belong.tsx）に渡す物と、外す小窓・本人確認の小窓を返す。
//   グループ：use-member-groups.ts（K-812 の口）。役割：members/use-role-change.ts（K-811 の口・一覧と同じ物）。
//   書けたら：グループは答えの groups で差し替え、役割は詳細を読み直す。どちらもメンバーの並びの鍵に読み直しの印を付ける
import { useQueryClient } from "@tanstack/react-query";
import { useRef, useState, type ReactNode } from "react";
import { CATALOG } from "@kaname/errors/catalog";
import { Callout, PAGE_ERROR, errorCodeOf, useNotify } from "@/components/k";
import { StepUp } from "@/features/F1/security/step-up";
import { MEMBERS_KEY } from "@/features/F10/invite/use-members";
import type { RoleName } from "@/features/F10/members/person-row";
import { useRoleChange, type RoleResult } from "@/features/F10/members/use-role-change";
import { COMPANY_ROW, EditForm, PER_GROUP, editButtonId, type BelongActs } from "./belong";
import { editBody, groupNamer, removeBody, removeEffect } from "./belong-body";
import { groupsSetter } from "./detail-dialogs";
import { RemoveGroupConfirm, RemoveMainDialog } from "./dialogs-belong";
import type { BelongGroup, MemberDetailData } from "./types";
import { SCREEN, reloadMember } from "./use-member";
import { useMemberGroups, type GroupsBody } from "./use-member-groups";

const STEP_UP_REASON = "所属しているグループを変える前に、本人か確かめます";
/** 詳細の読み直しが要る断り方（相手かグループがもう変わった） */
const STALE = ["E-MEM-002", "E-MEM-006", "E-MEM-007"];
const msgOf = (code: string): string => CATALOG[code]?.message ?? "";

function roleNotice(r: Extract<RoleResult, { ok: false }>): ReactNode {
  const { name } = r.target;
  if (!r.error) return <Callout tone="danger">{msgOf(PAGE_ERROR.offline)}</Callout>;
  if (r.error.code === "E-MEM-004")
    return (
      <Callout tone="danger" title="役割を変えられません">
        {`${name}は、いまの管理者の最後の 1 人です。先にほかの人を管理者にしてから、変えてください`}
      </Callout>
    );
  return <Callout tone="danger">{msgOf(r.error.code) || r.error.message || msgOf(errorCodeOf(r.error))}</Callout>;
}

/** 開いている直し。行は id だけを持ち、描くときと送るときに今の所属から引く（開いたまま役割を変えても、古い役割を送らない） */
type Job = { kind: "edit"; id: string; to: string; main: boolean } | { kind: "remove"; id: string; to: string };

export interface UseBelongOpts {
  d: MemberDetailData;
  /** 会社の名前（会社そのもののグループは、この名前で呼ぶ） */
  companyName: string;
  onNotice: (n: ReactNode | null) => void;
}

export function useBelong({ d, companyName, onNotice }: UseBelongOpts): { acts: BelongActs; dialogs: ReactNode } {
  const qc = useQueryClient();
  const notify = useNotify();
  const [job, setJob] = useState<Job | null>(null);
  /** 役割を変えた後の読み直しの間（所属の役割がまだ古いので、編集は保存できない） */
  const [syncing, setSyncing] = useState(false);
  /** 書けたときの知らせ（本人確認をはさんでも同じ字） */
  const doneText = useRef("");
  const all = d.company ? [d.company, ...d.groups] : d.groups;
  const nameOf = groupNamer(d.companyId, companyName);
  // 開いている間に所属が変わって行が無くなったら、欄も小窓も出さない
  const current = job ? all.find((x) => x.id === job.id) : undefined;

  const mg = useMemberGroups(d.id, {
    onChanged: groupsSetter(qc, d.id),
    onGone: () => {
      setJob(null);
      void reloadMember(qc, d.id);
    },
  });
  const start = (next: Job) => {
    onNotice(null);
    mg.reset(next.kind === "edit");
    setJob(next);
  };
  const close = () => {
    // 断られた後にやめたら、いまの所属を読み直す（ほかの人が変えた後かもしれない）
    if (mg.error) void reloadMember(qc, d.id);
    if (job?.kind === "edit") document.getElementById(editButtonId(job.id))?.focus();
    setJob(null);
  };
  const settle = (done: boolean) => {
    if (!done) return;
    setJob(null);
    notify(doneText.current);
  };
  const submit = (body: GroupsBody | null, text: string) => {
    if (!body) return;
    doneText.current = text;
    void mg.send(body).then(settle);
  };

  const onRoleResult = (r: RoleResult) => {
    void qc.invalidateQueries({ queryKey: MEMBERS_KEY });
    if (r.ok) {
      notify(`${r.target.name}の役割を ${r.target.to} にしました`);
      setSyncing(true);
      void reloadMember(qc, d.id).finally(() => setSyncing(false));
      return;
    }
    onNotice(roleNotice(r));
    if (r.error && STALE.includes(r.error.code)) void reloadMember(qc, d.id);
  };
  const role = useRoleChange({ onResult: onRoleResult, screenId: SCREEN });
  const changeRole = (key: string, g: BelongGroup, from: RoleName, to: RoleName) => {
    onNotice(null);
    role.change({ key, id: d.id, name: d.name, groupId: g.id, from, to });
  };

  // 会社の行：管理者にする・会社の役割を変える・管理者から下げる（「グループごと」は主のグループの役割に戻る）
  const onCompanyRole = (to: string) => {
    const g = d.company ?? d.groups.find((x) => x.primary) ?? d.groups[0];
    if (!g) return;
    changeRole(COMPANY_ROW, g, d.admin ? "管理者" : g.role, to === PER_GROUP ? g.role : (to as RoleName));
  };

  let form: ReactNode = null;
  if (job?.kind === "edit" && current) {
    const g = current;
    const { to, main } = job;
    const taken = new Set(all.map((x) => x.id));
    const others = (mg.choices ?? []).filter((c) => !taken.has(c.id));
    const options = [g, ...others].map((x) => ({ value: x.id, label: nameOf(x) }));
    const target = options.find((o) => o.value === to) ?? options[0]!;
    const primary = all.find((x) => x.primary);
    const body = editBody(g, target.value, main, all);
    form = (
      <EditForm
        name={nameOf(g)}
        value={target.value}
        options={options}
        mainName={g.primary || !primary ? null : nameOf(primary)}
        main={main}
        busy={mg.busy}
        loading={mg.choices === null}
        error={mg.error}
        unchanged={body === null || syncing || role.busy !== null}
        onGroup={(id) => setJob({ ...job, to: id })}
        onMain={(v) => setJob({ ...job, main: v })}
        onSave={() =>
          submit(
            body,
            target.value === g.id
              ? `${d.name} の主のグループを ${target.label} にしました`
              : `${d.name} を ${target.label} に移しました`,
          )
        }
        onCancel={close}
      />
    );
  }

  const rest = all.filter((x) => x.id !== current?.id);
  const removing =
    job?.kind === "remove" && current && rest.length > 0
      ? { g: current, to: (rest.find((x) => x.id === job.to) ?? rest[0]!).id }
      : null;
  const common = removing
    ? {
        open: !mg.stepUp,
        name: d.name,
        group: nameOf(removing.g),
        effect: removeEffect(removing.g, rest, d.companyId, nameOf(removing.g)),
        busy: mg.busy,
        error: mg.error,
        onCancel: close,
        onSubmit: () =>
          submit(removeBody(removing.g, removing.to), `${d.name} を ${nameOf(removing.g)} から外しました`),
      }
    : null;

  const acts: BelongActs = {
    editing: job?.kind === "edit" && current ? job.id : null,
    form,
    roleBusy: role.busy,
    onEdit: (g) => {
      if (mg.busy) return;
      if (job?.kind === "edit" && job.id === g.id) return close();
      start({ kind: "edit", id: g.id, to: g.id, main: false });
    },
    onRemove: (g) => {
      if (!mg.busy) start({ kind: "remove", id: g.id, to: all.find((x) => x.id !== g.id)?.id ?? "" });
    },
    onRole: (g, to) => changeRole(g.id, g, g.role, to),
    onCompanyRole,
  };
  const dialogs = (
    <>
      {removing && common ? (
        removing.g.primary ? (
          <RemoveMainDialog
            {...common}
            next={removing.to}
            options={rest.map((x) => ({ value: x.id, label: nameOf(x) }))}
            onNext={(id) => setJob({ kind: "remove", id: removing.g.id, to: id })}
          />
        ) : (
          <RemoveGroupConfirm {...common} />
        )
      ) : null}
      <StepUp
        open={mg.stepUp}
        reason={STEP_UP_REASON}
        screenId={SCREEN}
        onDone={() => void mg.retry().then(settle)}
        onCancel={mg.cancelStepUp}
      />
      <StepUp
        open={role.stepUp.open}
        reason={role.stepUp.reason}
        screenId={SCREEN}
        onDone={role.stepUp.onDone}
        onCancel={role.stepUp.onCancel}
      />
    </>
  );
  return { acts, dialogs };
}
