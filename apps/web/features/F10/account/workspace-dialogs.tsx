"use client";
// 届いた招待の小窓（K-1916・口 acceptMyInvitation）と、新しいワークスペースの小窓（K-1917・口 createMyWorkspace）。
//   どちらも成功したら、新しい会社で /tickets を開き直す（切り替えと同じ動き・前の会社の外枠の値を残さない）。
//   答えを待つ間は押し直せない。断りは小窓の中に出し、行・書いた字は残す。401 は call が入り直しへ送る
import { useQuery } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { Button } from "@/components/k/button";
import { Dialog } from "@/components/k/dialog";
import { TextField } from "@/components/k/field";
import { call } from "@/lib/api/call";
import { clearShellView } from "@/lib/shell-view";
import "./account.css";
import {
  INVITES_EMPTY,
  INVITES_UNREAD,
  WORKSPACE_NAME_MAX,
  acceptRefusal,
  inviteRows,
  refusalOf,
  workspaceNameOk,
  type InviteRow,
} from "./workspace-dialogs-shape";

const reopen = () => {
  clearShellView();
  window.location.assign("/tickets");
};

export interface InvitationsDialogProps {
  screen: string;
  open: boolean;
  onClose: () => void;
}

export function InvitationsDialog({ screen, open, onClose }: InvitationsDialogProps) {
  const q = useQuery<InviteRow[]>({
    queryKey: ["k1916", "invitations"],
    enabled: open,
    retry: false,
    staleTime: 0,
    queryFn: async () => {
      const r = await call("listMyInvitations", { screenId: screen });
      if (!r.ok) throw new Error(r.code);
      return inviteRows(r.data);
    },
  });
  const busyRef = useRef(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const accept = async (id: string) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(id);
    setError(null);
    try {
      const r = await call("acceptMyInvitation", { params: { id }, body: {}, screenId: screen });
      if (r.ok) return reopen();
      if (r.kind !== "unauthenticated") setError(acceptRefusal(r.kind, r.code));
      if (r.kind === "not_found") await q.refetch();
    } catch {
      setError(refusalOf(undefined));
    }
    busyRef.current = false;
    setBusy(null);
  };
  const rows = q.data ?? [];
  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (!o && busy === null) onClose();
      }}
      title="届いた招待"
      actions={
        <Button variant="outlined" disabled={busy !== null} onClick={onClose}>
          閉じる
        </Button>
      }
    >
      {q.isError ? (
        <div className="k-f10a-inv-line" role="status">
          <span className="k-f10a-grow">{INVITES_UNREAD}</span>
          <Button variant="outlined" size="sm" onClick={() => void q.refetch()}>
            もう一度読む
          </Button>
        </div>
      ) : q.isPending ? null : rows.length === 0 ? (
        <p className="k-f10a-inv-empty">{INVITES_EMPTY}</p>
      ) : (
        <ul className="k-f10a-inv-list">
          {rows.map((r) => (
            <li key={r.id} className="k-f10a-inv-line">
              <span className="k-f10a-grow">
                <b>{r.workspace}</b>
                <small>{[r.inviter ? `${r.inviter} さんから` : "", r.until].filter((x) => x !== "").join("・")}</small>
              </span>
              <Button
                size="sm"
                loading={busy === r.id}
                disabled={busy !== null && busy !== r.id}
                onClick={() => void accept(r.id)}
              >
                参加する
              </Button>
            </li>
          ))}
        </ul>
      )}
      {error ? (
        <p className="k-f10a-inv-err" role="alert">
          {error}
        </p>
      ) : null}
    </Dialog>
  );
}

export interface NewWorkspaceDialogProps {
  screen: string;
  open: boolean;
  onClose: () => void;
}

export function NewWorkspaceDialog({ screen, open, onClose }: NewWorkspaceDialogProps) {
  const busyRef = useRef(false);
  const [busy, setBusy] = useState(false);
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const submit = async () => {
    if (busyRef.current || !workspaceNameOk(name)) return;
    busyRef.current = true;
    setBusy(true);
    setError(null);
    try {
      const r = await call("createMyWorkspace", { body: { name: name.trim() }, screenId: screen });
      if (r.ok) return reopen();
      if (r.kind !== "unauthenticated") setError(refusalOf(r.code));
    } catch {
      setError(refusalOf(undefined));
    }
    busyRef.current = false;
    setBusy(false);
  };
  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (!o && !busy) onClose();
      }}
      title="新しいワークスペースを作る"
      subtitle="作った人が管理者になります。作ると、そのワークスペースに切り替わります。"
      actions={
        <>
          <Button variant="outlined" disabled={busy} onClick={onClose}>
            やめる
          </Button>
          <Button loading={busy} disabled={!workspaceNameOk(name)} onClick={() => void submit()}>
            作る
          </Button>
        </>
      }
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <TextField
          label="ワークスペースの名前"
          name="workspace_name"
          required
          maxLength={WORKSPACE_NAME_MAX}
          value={name}
          onChange={(e) => setName(e.target.value)}
          error={error ?? undefined}
          errorAlert
        />
      </form>
    </Dialog>
  );
}
