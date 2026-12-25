"use client";
// 項目の表（K-569・作る面の 2 列の表）。並びと部品は下絵 features/F4/doc/views.tsx の ItemsTable と同じ：
//   用意してある 9 行（状態・担当者・優先度・マイルストーン・開始日・期限・予定時間・実績時間・親）→ 追加項目（見出しで分けない）→ 全幅の確認項目。
//   行ごとの差し込み口（slots）があれば中身をそれに替え、無ければ作る面の既定の中身を出す（K-442 が作る面に組む）。
//   look="props"（K-1460・作る面）は Notion の頁の作法の属性の並び：section.k-props（region「属性」）の中に K-1454 の行の部品 PropRow を
//   詳細と同じ順（状態 → 担当者 → 優先度〔→ 理由〕→ 種別 → 期限 → 開始日 → 予定時間 → マイルストーン → グループ → 親 → 追加項目）で並べる。
//   実績時間と確認項目の行は出さない（確認項目は作る面の本文の列）。種別・グループの行は差し込み口を渡したときだけ。
//   詳細の右のパネルは別の部品（K-1153 の ItemsPanel）。
//   優先度は会社の優先度のマスタの段（K-1427・D-150.62）：共通の選ぶ欄 KSelect（K-1435）で顔（K-1434 の Face）・既定は is_default の段・
//   理由が必須の段で「<名前>にする理由」の欄。マスタを読み中・読めないときは押せない形（読めなければ「もう一度読む」）
import { useState, type ReactNode } from "react";
import {
  Building2,
  CalendarDays,
  CircleDot,
  Clock,
  CornerLeftUp,
  Flag,
  Milestone,
  Tag,
  User,
  Users,
  type LucideIcon,
} from "lucide-react";
import { Button, Callout, DateField, KSelect, TextField, type KOption } from "@/components/k";
import type { PriorityDir } from "@/components/k/chip";
import type { Tone } from "@/components/k/tone";
import { Pair } from "@/features/F4/doc/views";
import { PropRow } from "@/features/F4/doc/notion/notion-parts";
import { ParentEntry } from "@/features/F4/parent/views";
import { CustomRows } from "./custom-rows";
import {
  priorityKeyOf,
  reasonLabelOf,
  reasonStageOf,
  type FieldValue,
  type PriorityChoice,
  type TicketField,
} from "./field-values";
import type { FieldsState } from "./use-ticket-fields";

/** 既定の行の値の鍵（values の中で追加項目の id と並ぶ） */
export type CoreKey = "assignee" | "priority" | "priority_reason" | "start" | "estimate";
/** 差し込み口の行の鍵（kind・group は look="props" の作る面だけが渡す・K-1460） */
export type SlotKey =
  | "stage"
  | "assignee"
  | "priority"
  | "kind"
  | "milestone"
  | "start"
  | "due"
  | "estimate"
  | "actual"
  | "group"
  | "parent"
  | "specs";
/** 表の形：grid＝今の 2 列の表（既定・/dev/f4-items）／props＝属性の並び（作る面・K-1460） */
export type ItemsLook = "grid" | "props";

export interface Person {
  id: string;
  display_name: string;
}

export interface ItemsTableProps {
  mode?: "create";
  look?: ItemsLook;
  /** 今の種別の会社の追加項目（答えの並びのまま） */
  fields: readonly TicketField[];
  values: Readonly<Record<string, FieldValue>>;
  errors?: Readonly<Record<string, string>>;
  onChange: (key: string, value: FieldValue) => void;
  slots?: Partial<Record<SlotKey, ReactNode>>;
  /** 担当者に選べる人（抜けていない・止められていない人） */
  people?: readonly Person[];
  /** 自分の member_id（担当者の既定・「私が担当」） */
  me?: string | null;
  /** 追加項目の読みの状態（読み中は行を出さない・読めなければ赤い箱と「読み直す」） */
  customState?: FieldsState;
  onRetry?: () => void;
  /** 会社の優先度の段（口の答えの並びのまま・読めていなければ null） */
  priorities?: readonly PriorityChoice[] | null;
  /** 優先度のマスタの読みの状態（読み中・読めないときは選ぶ欄を押せない形） */
  prioritiesState?: PriorityState;
  onRetryPriorities?: () => void;
}

/** 既定の状態の 2 つ（差し込み口の無い呼び手＝下絵の置き場だけ。本番の作る面は会社の状態のマスタ・K-1442） */
const STAGES: KOption[] = [
  { value: "todo", label: "未着手", look: { kind: "stage", name: "未着手", key: "todo" } },
  { value: "doing", label: "作業中", look: { kind: "stage", name: "作業中", key: "doing" } },
];

/** 担当者に選べる人の選択肢（人の色の丸と名前・本人だけ「自分」・K-1442）。作る面の担当者の欄も同じ形 */
export const personOptions = (people: readonly Person[], me: string | null): KOption[] =>
  people.map((p) => ({
    value: p.id,
    label: p.display_name,
    look: { kind: "person", id: p.id, name: p.display_name, ...(p.id === me ? { sub: "自分" } : {}) },
  }));

/** 優先度のマスタの読みの状態 */
export type PriorityState = "loading" | "ok" | "error";

/** 問い合わせの状態 → 優先度の欄の状態（読み直している間は読み中・前に読めた答えがあれば ok） */
export const priorityStateOf = (q: { isSuccess: boolean; isFetching: boolean; isPending: boolean }): PriorityState =>
  q.isSuccess ? "ok" : q.isFetching || q.isPending ? "loading" : "error";

/** 段 → 選ぶ欄の 1 行（顔はマスタの色と印） */
const optionOf = (p: PriorityChoice): KOption => ({
  value: p.key,
  label: p.name,
  look: { kind: "priority", key: p.key, name: p.name, tone: p.color_key as Tone, dir: p.dir as PriorityDir },
});
/** 今日（日本時間 YYYY-MM-DD・作る面の todayJst と同じ決め）。期限は今日より前を選べない */
const todayJst = () => new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10);
const SPECS_EMPTY = "確認項目はまだありません。足すと、終わったときに機械と人が確かめます";
const text = (v: FieldValue | undefined): string =>
  typeof v === "string" ? v : typeof v === "number" ? String(v) : "";

/** 1 行（鍵・名前・印・必須・全幅・中身）。形（grid／props）に依らない中身 */
interface Row {
  key: SlotKey | "priority_reason";
  name: string;
  icon: LucideIcon;
  required?: boolean;
  full?: boolean;
  node: ReactNode;
}
/** 形ごとの行の順（props は K-1454 の詳細と同じ順・承認する人・実績時間・確認項目は作る面の属性に無い） */
const GRID_ORDER: readonly Row["key"][] = [
  "stage",
  "assignee",
  "priority",
  "priority_reason",
  "milestone",
  "start",
  "due",
  "estimate",
  "actual",
  "parent",
];
const PROPS_ORDER: readonly Row["key"][] = [
  "stage",
  "assignee",
  "priority",
  "priority_reason",
  "kind",
  "due",
  "start",
  "estimate",
  "milestone",
  "group",
  "parent",
];

/** 差し込み口が無いときのマイルストーンの欄（まだ選べない）。差し込み口の無い呼び手（下絵の置き場だけ）は押せない欄。本番の作る面は会社のマイルストーンから選ぶ（K-1442） */
function MilestoneOff() {
  return (
    <span title="まだ使えません">
      <KSelect
        label="マイルストーン"
        name="c_milestone"
        value={null}
        options={[]}
        disabled
        onChange={() => undefined}
      />
    </span>
  );
}

/** 差し込み口が無いときの状態の欄の値（K-1442・ItemsTable が持つ）と既定の期限（values に鍵が無いので表の中で持つ・K-1461） */
interface StageState {
  stage: string | null;
  setStage: (v: string) => void;
  due: string | null;
  setDue: (v: string | null) => void;
}

/** 行の中身（差し込み口があればそれ・無ければ作る面の既定の中身） */
function rowsOf(p: ItemsTableProps, st: StageState): Partial<Record<Row["key"], Row>> {
  const {
    values,
    errors = {},
    onChange,
    slots = {},
    people = [],
    me = null,
    priorities = null,
    prioritiesState = "ok",
    onRetryPriorities,
  } = p;
  const assignee = typeof values.assignee === "string" ? values.assignee : me;
  const start = text(values.start) || null;
  const today = todayJst();
  const choices = prioritiesState === "ok" ? priorities : null;
  const priority = priorityKeyOf(values.priority, choices);
  const reason = reasonStageOf(priority, choices);
  const rows: Partial<Record<Row["key"], Row>> = {
    stage: {
      key: "stage",
      name: "状態",
      icon: CircleDot,
      node: slots.stage ?? (
        <KSelect
          label="状態"
          name="c_stage"
          value={st.stage}
          options={STAGES}
          onChange={(v) => st.setStage(v ?? "todo")}
        />
      ),
    },
    assignee: {
      key: "assignee",
      name: "担当者",
      icon: User,
      required: true,
      node: slots.assignee ?? (
        <div className="k-f4d-inline">
          <KSelect
            label="担当者"
            name="c_assignee"
            required
            searchable
            value={assignee}
            options={personOptions(people, me)}
            onChange={(v) => onChange("assignee", v)}
          />
          <Button variant="outlined" size="sm" type="button" onClick={() => onChange("assignee", me)}>
            私が担当
          </Button>
        </div>
      ),
    },
    priority: {
      key: "priority",
      name: "優先度",
      icon: Flag,
      node: slots.priority ?? (
        <>
          <KSelect
            label="優先度"
            name="c_priority"
            value={priority}
            options={(choices ?? []).map(optionOf)}
            disabled={prioritiesState !== "ok"}
            error={errors.priority ?? null}
            onChange={(v) => onChange("priority", v ?? priority)}
          />
          {prioritiesState === "error" ? (
            <Callout tone="danger">
              優先度を読めませんでした
              <Button variant="outlined" size="sm" type="button" onClick={onRetryPriorities}>
                もう一度読む
              </Button>
            </Callout>
          ) : null}
        </>
      ),
    },
    milestone: { key: "milestone", name: "マイルストーン", icon: Milestone, node: slots.milestone ?? <MilestoneOff /> },
    start: {
      key: "start",
      name: "開始日",
      icon: CalendarDays,
      node: slots.start ?? (
        <DateField
          label="開始日"
          name="c_start"
          value={start}
          today={today}
          clearable
          {...(st.due ? { other: { ymd: st.due, role: "due" as const } } : {})}
          onChange={(ymd) => onChange("start", ymd ?? "")}
        />
      ),
    },
    due: {
      key: "due",
      name: "期限",
      icon: CalendarDays,
      required: true,
      node: slots.due ?? (
        <DateField
          label="期限"
          name="c_due"
          required
          value={st.due}
          today={today}
          min={today}
          {...(start ? { other: { ymd: start, role: "start" as const } } : {})}
          onChange={st.setDue}
        />
      ),
    },
    estimate: {
      key: "estimate",
      name: "予定時間",
      icon: Clock,
      node: slots.estimate ?? (
        <TextField
          label="予定時間"
          name="c_estimate"
          description="このチケットにかかる見込みの時間です。例：1、0.25、36"
          value={text(values.estimate)}
          error={errors.estimate}
          onChange={(e) => onChange("estimate", e.target.value)}
        />
      ),
    },
    actual: {
      key: "actual",
      name: "実績時間",
      icon: Clock,
      node: slots.actual ?? (
        <TextField label="実績時間" name="c_actual" value="" description="かかった作業時間です" readOnly />
      ),
    },
    parent: { key: "parent", name: "親", icon: CornerLeftUp, node: slots.parent ?? <ParentEntry parent={null} /> },
  };
  if (!slots.priority && reason) {
    rows.priority_reason = {
      key: "priority_reason",
      name: reasonLabelOf(reason),
      icon: Flag,
      required: true,
      node: (
        <TextField
          label={reasonLabelOf(reason)}
          name="c_priority_reason"
          required
          value={text(values.priority_reason)}
          error={errors.priority_reason}
          onChange={(e) => onChange("priority_reason", e.target.value)}
        />
      ),
    };
  }
  // 種別・グループは差し込み口を渡したときだけ（/dev/f4-items は渡さないので今のまま）
  if (slots.kind) rows.kind = { key: "kind", name: "種別", icon: Tag, required: true, node: slots.kind };
  if (slots.group) rows.group = { key: "group", name: "グループ", icon: Users, required: true, node: slots.group };
  return rows;
}

/** 追加項目を読めなかったときの行の中身 */
function CustomError({ onRetry }: { onRetry: (() => void) | undefined }) {
  return (
    <Callout tone="danger">
      追加項目を読めませんでした
      <Button variant="outlined" size="sm" type="button" onClick={onRetry}>
        読み直す
      </Button>
    </Callout>
  );
}

export function ItemsTable(p: ItemsTableProps) {
  const { look = "grid", fields, values, errors = {}, onChange, slots = {}, customState = "ok", onRetry } = p;
  const [stage, setStage] = useState<string | null>("todo");
  // 既定の期限は values に鍵が無い（前のまま）ので表の中で持つ。差し込み口の無い呼び手（段 5 の下絵）だけが使う
  const [due, setDue] = useState<string | null>(null);
  const rows = rowsOf(p, { stage, setStage, due, setDue });
  const props = look === "props";
  const order = props ? PROPS_ORDER : GRID_ORDER;
  const shown = order.map((k) => rows[k]).filter((r): r is Row => Boolean(r));
  const custom =
    customState === "ok" ? (
      <CustomRows look={look} fields={fields} values={values} errors={errors} onChange={onChange} />
    ) : null;
  if (props) {
    return (
      <section className="k-props" aria-label="属性" aria-busy={customState === "loading"}>
        {shown.map((r) => (
          <PropRow
            key={r.key}
            icon={r.icon}
            name={r.name}
            propKey={r.key}
            required={r.required ?? false}
            full={r.full ?? false}
          >
            {r.node}
          </PropRow>
        ))}
        {custom}
        {customState === "error" ? (
          <PropRow icon={Building2} name="追加項目" propKey="fields" full>
            <CustomError onRetry={onRetry} />
          </PropRow>
        ) : null}
      </section>
    );
  }
  return (
    <div className="k-f4d-grid" role="group" aria-label="項目" aria-busy={customState === "loading"}>
      {shown.map((r) => (
        <Pair key={r.key} name={r.name} required={r.required ?? false}>
          {r.node}
        </Pair>
      ))}
      {custom}
      {customState === "error" ? (
        <Pair name="追加項目" full>
          <CustomError onRetry={onRetry} />
        </Pair>
      ) : null}
      <Pair name="確認項目" full>
        {slots.specs ?? <p className="k-f4d-hint">{SPECS_EMPTY}</p>}
      </Pair>
    </div>
  );
}

/** 表の行の名前の並び（誤りの最初の欄にキーボードの場所を移すため・既定の行と追加項目）。reasonRow は今の理由の欄の名前 */
export const rowNameOf = (
  fields: readonly TicketField[],
  key: string,
  reasonRow: string | null = null,
): string | null =>
  key === "priority_reason"
    ? reasonRow
    : key === "estimate"
      ? "予定時間"
      : (fields.find((f) => f.id === key)?.name ?? null);
