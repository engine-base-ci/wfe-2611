"use client";
// チケットの設定 › 節目のマスタ（v1.0.4 の下絵・D2・代表の答え answer=64c4dc682019）。会社ごとに節目（名前と期日）を足す・直す・並べる・消す。
//   並びと形は状態・優先度のタブと同じ：左のつまみで並べ替え・直す・消す。節目の見え方は選ぶ欄の顔（Face・milestone：旗の印と期日）と同じ。
//   消す：使っているチケットがある節目は「別の節目に移す」か「節目を外す」を選んでから消す（Confirm の中）。
//   値を受け取って描くだけ（口は呼ばない）。口（K-1490 の listTicketMilestones・K-1491 の書く口 4 本）と画面のつなぎは K-1493
import { GripVertical, Plus } from "lucide-react";
import { Button, Confirm, DateField, Face, KSelect, Radio, RadioGroup, TextArea, TextField } from "@/components/k";

export interface MilestoneRow {
  id: string;
  name: string;
  /** 期日（YYYY-MM-DD） */
  due: string;
  /** この節目を使っているチケットの数 */
  used: number;
}

const mmdd = (ymd: string): string => `${ymd.slice(5, 7)}/${ymd.slice(8, 10)}`;
const face = (m: MilestoneRow) => <Face look={{ kind: "milestone", name: m.name, due: mmdd(m.due) }} />;

function MilestoneEdit({ m, today }: { m: MilestoneRow; today: string }) {
  return (
    <div className="k-f9s-stage-edit">
      <TextField label="名前" name="milestone_name" defaultValue={m.name} required />
      <DateField label="期日" name="milestone_due" value={m.due} today={today} required />
      <TextArea
        label="説明"
        name="milestone_desc"
        rows={2}
        defaultValue=""
        placeholder="例：この日までに 12 月分の請求をすべて送る"
      />
      <div className="k-f9s-acts">
        <Button variant="outlined">やめる</Button>
        <Button>保存する</Button>
      </div>
    </div>
  );
}

export function MilestonesPanel({
  rows,
  editing = "",
  today,
}: {
  rows: readonly MilestoneRow[];
  editing?: string;
  today: string;
}) {
  return (
    <div className="k-f9s-stack">
      <p className="k-f9s-hint">
        上から順に、節目を選ぶ所に並びます。左のつまみで並べ替えます。期日を過ぎた節目も、消すまでは選べます。
      </p>
      <ol className="k-f9s-stages" aria-label="節目">
        {rows.map((m) => (
          <li key={m.id} className="k-f9s-stage" data-editing={m.id === editing || undefined}>
            <div className="k-f9s-stage-row">
              <button type="button" className="k-f9s-grip" aria-label={`${m.name}を並べ替える`}>
                <GripVertical size={16} aria-hidden="true" />
              </button>
              {face(m)}
              <span className="k-f9s-lock">{m.used ? `${m.used} 件で使用中` : "まだ使われていません"}</span>
              <span className="k-f9s-stage-acts">
                {m.id === editing ? null : (
                  <Button variant="outlined" size="sm" aria-label={`${m.name}を直す`}>
                    直す
                  </Button>
                )}
                <Button variant="ghost" size="sm" aria-label={`${m.name}を消す`}>
                  消す
                </Button>
              </span>
            </div>
            {m.id === editing ? <MilestoneEdit m={m} today={today} /> : null}
          </li>
        ))}
      </ol>
      <div>
        <Button variant="outlined" size="sm" icon={<Plus size={14} />}>
          節目を足す
        </Button>
      </div>
    </div>
  );
}

/** 使っているチケットがある節目を消す：別の節目に移すか、節目を外すかを選んでから消す */
export function MilestoneDeleteDialog({
  target,
  rows,
  to,
}: {
  target: MilestoneRow;
  rows: readonly MilestoneRow[];
  to: string;
}) {
  const others = rows.filter((r) => r.id !== target.id);
  return (
    <Confirm
      open
      onOpenChange={() => undefined}
      onConfirm={() => undefined}
      title={`節目「${target.name}」を消す`}
      description={`「${target.name}」は ${target.used} 件のチケットで使われています。そのチケットをどうするかを選んでください。`}
      caution={["消した節目は元に戻せません。チケットの記録には節目を替えたことが残ります。"]}
      confirmLabel={`${target.used} 件を移して消す`}
    >
      <RadioGroup legend="使っているチケット" name="milestone_delete_how" defaultValue="move" size="sm">
        <Radio value="move">別の節目に移す</Radio>
        <Radio value="clear">節目を外す（節目なしにする）</Radio>
      </RadioGroup>
      <KSelect
        label="移す先の節目"
        name="milestone_move_to"
        required
        value={to}
        options={others.map((r) => ({
          value: r.id,
          label: r.name,
          look: { kind: "milestone", name: r.name, due: mmdd(r.due) },
        }))}
      />
    </Confirm>
  );
}
