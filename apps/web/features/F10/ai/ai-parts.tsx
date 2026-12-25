"use client";
// つないだ AI（K-1524）の部品：GrantRow（1 つのつなぎの行）・HowCard（Claude につなぐには）・RevokeDialog（取り消しの確かめ）・
//   useRevokeFlow（確かめ → 取り消す → 知らせか赤い箱）。本人の画面・管理者の画面・下絵（/dev/mock/f10 の ai-*）が同じ物を使う
import { Bot, Copy } from "lucide-react";
import { useCallback, useRef, useState, type ReactNode } from "react";
import { Avatar, Callout, Confirm, PersonName, useNotify } from "@/components/k";
import { Pill, RowButton, SettingCard, SettingRow } from "@/components/k/setting-parts";
import { apiBase } from "@/lib/api/client";
import { revokeTexts, type AiRow } from "./ai-shape";
import type { AiMode, AiRevokeResult } from "./use-ai-connections";
import "./ai.css";

const HOW_DETAIL =
  "Claude の 設定 › コネクタ › カスタムコネクタを追加 に、この URL を貼る。Kaname のログインと許可の画面が開く";
const COPIED = "URL を写しました";
const COPY_FAILED = "写せませんでした";
const GONE = "このつなぎはもう取り消されていました";
/** 全部許可のつなぎの札（K-1601・見るだけ） */
const ALLOW_ALL = "全部許可";
const REVOKE_FAILED = "取り消せませんでした。つなぎはまだ生きています。少し待って、もう一度押してください";

/** 行の札：仕事中・全部許可（どちらも無ければ出さない） */
function rowPills(row: AiRow): ReactNode {
  if (!row.working && !row.allowAll) return undefined;
  return (
    <>
      {row.working ? <Pill tone="success">仕事中</Pill> : null}
      {row.allowAll ? <Pill tone="warning">{ALLOW_ALL}</Pill> : null}
    </>
  );
}

/** 行の名前：管理者の行は人の名前だけをその人の色にする（row.name は「<人の名前> ・ <AI>」・K-1690） */
function rowName(row: AiRow): ReactNode {
  const m = row.member;
  if (!m || !row.name.startsWith(m.name)) return row.name;
  return (
    <>
      <PersonName id={m.id} name={m.name} avatar={false} />
      {row.name.slice(m.name.length)}
    </>
  );
}

/** 1 つのつなぎの行（管理者の行は人の丸・本人の行は AI の絵） */
export function GrantRow({ row, onRevoke }: { row: AiRow; onRevoke: (row: AiRow) => void }) {
  return (
    <SettingRow
      icon={row.member ? <Avatar id={row.member.id} name={row.member.name} size="sm" /> : <Bot size={16} />}
      name={rowName(row)}
      detail={row.detail}
      pill={rowPills(row)}
      actions={<RowButton onClick={() => onRevoke(row)}>取り消す</RowButton>}
    />
  );
}

/** つなぎ方（Claude に Kaname の口の URL を足す）。［写す］で URL を写す */
export function HowCard() {
  const notify = useNotify();
  const url = `${apiBase()}/mcp`;
  const copy = () => {
    const done = (ok: boolean) => notify(ok ? COPIED : COPY_FAILED, ok ? {} : { type: "error" });
    try {
      void navigator.clipboard.writeText(url).then(
        () => done(true),
        () => done(false),
      );
    } catch {
      done(false);
    }
  };
  return (
    <SettingCard title="Claude につなぐには" labelledBy="ai-how">
      <SettingRow
        name={<span className="k-f10ai-url">{url}</span>}
        detail={HOW_DETAIL}
        actions={
          <RowButton icon={<Copy size={14} />} aria-label="URL を写す" onClick={copy}>
            写す
          </RowButton>
        }
      />
    </SettingCard>
  );
}

export interface RevokeDialogProps {
  /** 確かめる行（null で閉じる。閉じる間も字は前の行のまま） */
  row: AiRow | null;
  /** 本人の画面か（管理者の画面でも row.member.mine なら本人の字） */
  self: boolean;
  busy?: boolean;
  onCancel: () => void;
  onConfirm: (row: AiRow) => void;
}

/** 取り消しの確かめ（字は revokeTexts・押す間は busy で［やめる］も Esc も効かない） */
export function RevokeDialog({ row, self, busy = false, onCancel, onConfirm }: RevokeDialogProps) {
  const [last, setLast] = useState<AiRow | null>(row);
  if (row && row !== last) setLast(row);
  const shown = row ?? last;
  if (!shown) return null;
  const t = revokeTexts(shown, self);
  return (
    <Confirm
      open={row !== null}
      onOpenChange={(o) => {
        if (!o && !busy) onCancel();
      }}
      onConfirm={() => onConfirm(shown)}
      confirmLabel="取り消す"
      title={t.title}
      description={t.description}
      busy={busy}
      {...(t.caution ? { caution: t.caution } : {})}
    />
  );
}

export interface RevokeFlow {
  /** カードの上の赤い箱（取り消せなかった時だけ） */
  failedBox: ReactNode;
  /** 確かめの小窓 */
  dialog: ReactNode;
  /** 行の［取り消す］ */
  ask: (row: AiRow) => void;
}

/** 確かめ → 取り消す → 200：読み直して知らせ／404：読み直して「もう取り消されていました」／ほか：小窓を閉じて赤い箱（行は残る） */
export function useRevokeFlow(
  mode: AiMode,
  revoke: (mode: AiMode, id: string) => Promise<AiRevokeResult>,
  reload: () => Promise<void>,
): RevokeFlow {
  const notify = useNotify();
  const [target, setTarget] = useState<AiRow | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const sending = useRef(false);
  const confirm = useCallback(
    async (row: AiRow) => {
      if (sending.current) return; // 二度押しで 1 回
      sending.current = true;
      setBusy(true);
      const r = await revoke(mode, row.id);
      sending.current = false;
      setBusy(false);
      setTarget(null);
      if (r === "ok" || r === "gone") {
        setFailed(false);
        notify(r === "ok" ? revokeTexts(row, mode === "mine").done : GONE);
        await reload();
        return;
      }
      setFailed(true);
    },
    [mode, notify, reload, revoke],
  );
  return {
    failedBox: failed ? <Callout tone="danger">{REVOKE_FAILED}</Callout> : null,
    dialog: (
      <RevokeDialog
        row={target}
        self={mode === "mine"}
        busy={busy}
        onCancel={() => setTarget(null)}
        onConfirm={(row) => void confirm(row)}
      />
    ),
    ask: setTarget,
  };
}
