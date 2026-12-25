"use client";
// 詳細の属性の「優先度」の行の値（K-1455・下絵 v104-notion）。会社の優先度のマスタ（K-1426 の useTicketPriorities・K-1427 が詳細の入口で読む）の
//   並びと顔（Face の priority）で選ぶ欄 KSelect。書ける人（can.actual が真）だけ欄・ほかは顔の字。
//   理由が要る段（reason_required）を選ぶと、口は呼ばずに小窓「<名前>にする理由」（空白だけの間は押せない）。やめる・Esc は送らない。
//   マスタを読み中・読めない（rows が null）間は欄を押せない形で開かず口を呼ばない。顔は K-1427 の詳細の決め（既定の 3 段の key は既定の名前・
//   会社が足した key は空）。送るのと断りの振り分けは use-prop-save.ts。値は詳細の答えのまま（送った後の読み直しで替わる・断れば元のまま）
import { useState, type ReactNode } from "react";
import { Button, Dialog, KSelect, TextArea, colorOf, notify, type KOption } from "@/components/k";
import { Face } from "@/components/k/chip";
import type { ColorTagDir } from "@/components/k/color-tag";
import { DEFAULT_PRIORITY_NAMES } from "@/features/F4/create-ticket/detail-types";
import { reasonLabelOf, reasonStageOf, type PriorityChoice } from "./field-values";
import { usePropSave } from "./use-prop-save";

export interface PriorityFieldProps {
  ticketId: string;
  /** 今の段の key（getTicket の ticket.priority） */
  value: string;
  /** 会社の優先度の段（読み中・読めないときは null） */
  rows: readonly PriorityChoice[] | null;
  /** 書けるか（getTicket の can.actual） */
  canEdit: boolean;
  reload: () => Promise<void>;
}

const optionOf = (r: PriorityChoice): KOption => ({
  value: r.key,
  label: r.name,
  look: { kind: "priority", name: r.name, color: colorOf(r), dir: r.dir as ColorTagDir },
});

/** 既定の 3 段の向き（マスタが読めないときだけ使う） */
const DEFAULT_DIRS: Readonly<Record<string, ColorTagDir>> = { high: "up", mid: "flat", low: "down" };

/** マスタに無い（読めない）ときの顔：既定の 3 段の key だけ既定の名前と向き・ほかは出さない。色はマスタの物なので読めない間は灰 */
function fallbackOption(value: string): KOption | null {
  const name = DEFAULT_PRIORITY_NAMES[value];
  return name
    ? { value, label: name, look: { kind: "priority", name, color: colorOf(null), dir: DEFAULT_DIRS[value] ?? "flat" } }
    : null;
}

function optionsOf(value: string, rows: readonly PriorityChoice[] | null): KOption[] {
  const list = (rows ?? []).map(optionOf);
  if (list.some((o) => o.value === value)) return list;
  const fb = fallbackOption(value);
  return fb ? [fb, ...list] : list;
}

export function PriorityField(p: PriorityFieldProps): ReactNode {
  const { save, busy } = usePropSave(p.ticketId, p.reload);
  const [asking, setAsking] = useState<PriorityChoice | null>(null);
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const options = optionsOf(p.value, p.rows);
  if (!p.canEdit) {
    const shown = options.find((o) => o.value === p.value);
    return shown ? <Face look={shown.look} /> : null;
  }

  const send = async (body: { priority: string; priority_reason?: string }): Promise<void> => {
    setError(null);
    const r = await save(body);
    if (r.kind === "field") setError(r.text);
    if (r.kind === "toast" || r.kind === "gone") notify(r.text, { type: "error" });
  };
  const pick = (key: string | null) => {
    if (busy || key === null || key === p.value) return;
    const stage = reasonStageOf(key, p.rows);
    if (stage) {
      setReason("");
      setAsking(stage);
      return;
    }
    void send({ priority: key });
  };
  const close = () => {
    if (!busy) setAsking(null);
  };
  const submit = async () => {
    const text = reason.trim();
    if (!asking || text === "") return;
    // 答えの後は閉じる（断りは知らせか欄の下に出し、値は詳細の答えのまま）
    await send({ priority: asking.key, priority_reason: text });
    setAsking(null);
  };
  return (
    <>
      <KSelect
        label="優先度"
        labelHidden
        name="prop-priority"
        size="row"
        placeholder=""
        options={options}
        value={options.some((o) => o.value === p.value) ? p.value : null}
        disabled={busy || p.rows === null}
        error={error}
        onChange={pick}
      />
      {asking ? (
        <Dialog
          open
          onOpenChange={(o) => {
            if (!o) close();
          }}
          title={reasonLabelOf(asking)}
          actions={
            <>
              <Button variant="outlined" disabled={busy} onClick={close}>
                やめる
              </Button>
              <Button loading={busy} disabled={reason.trim() === ""} onClick={() => void submit()}>
                {`${asking.name}にする`}
              </Button>
            </>
          }
        >
          <TextArea
            label="理由"
            name="priority_reason"
            required
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            rows={3}
          />
        </Dialog>
      ) : null}
    </>
  );
}
