"use client";
// 検索条件の帯（v1.0.4・K-1446・D-128.195・要望 R8）。一覧・カレンダー・ガントの 3 つの見え方で同じ帯を使う（同じ条件で探せる）。
//   状態の札は会社の状態のマスタの並びと色（色のタグ ColorTag・K-1623）。押した札はチェックと紺の輪。「すべて」「完了以外」は色なし。
//     マスタを読む前は、初めの状態 7 つと同じ大きさの空の札で場所を取る（後から札が現れて帯が動かない）。読めないときは「すべて」「完了以外」と
//     「状態を読めませんでした・もう一度読む」。URL に状態の指定があれば押せない形の「指定あり」（種別・担当者と同じ見せ方）
//   種別・優先度・担当者は複数選べる選ぶ欄（components/k の KSelect・色の札と人の丸）。担当者は名前で探せ、右に「自分だけ」
//   マイルストーンは 1 つ（マイルストーンのマスタの並び・先頭の「すべて」で外す・K-1495・D-128.212。マスタが 0 件か読めない間は押せない形）・分類は準備中で押せない形・AI に任せている は どちらも／任せている／任せていない
//   会社の追加項目（選ぶ型）は 1 つにつき選ぶ欄 1 つ（custom-field-filters.tsx・K-1596）。追加項目の無い会社では何も出さない
//   言葉の欄は打ちながら絞る（useLiveQuery・K-1398・K-1400）。値を受けて描くだけで、口は呼ばない（URL と口は容れ物 filter-band.tsx）
//   head（一覧の頭の行）と groups（一覧の親子の札）は一覧だけが渡す差し込み口。カレンダー・ガントは渡さない
//   開け閉め（K-1880・T-55・K-1902）：言葉の欄は帯の左上にいつも出す（探す欄として先頭に置く・決める人 2026-12-25）。
//     右の「条件」で状態・種別などの欄を開け閉めする。閉じた行は、言葉の欄・効いている条件の札（押すと外れる）・「条件」（効いている数つき）。
//     開いた形の言葉の欄と「条件」は、一覧では頭の行（head に渡す）、頭の無いカレンダー・ガントでは帯の最初の行。押した後、焦点は入れ替わったボタンに残す
import { useEffect, useRef, type ReactNode } from "react";
import { Check, ChevronDown, ChevronUp, SlidersHorizontal, UserRound, X } from "lucide-react";
import { Button, ColorTag, KSelect, SearchField, colorOf, type ColorTagDir, type KOption } from "@/components/k";
import { useLiveQuery } from "@/components/k/use-live-query";
import { CustomFieldFilters } from "./custom-field-filters";
import type { CfValue, CustomFieldDef } from "./custom-fields";
import "./filter-bar.css";

/** 種別・担当者・優先度で一度に選べる数（口 listTickets の kind_ids・assignee_ids・priority の上限・K-1449・K-1429） */
export const FILTER_PICK_MAX = 8;

export interface FilterValue {
  /** 状態の名前（"すべて"・"完了以外" か 1 つの状態） */
  stage: string;
  kinds: string[];
  /** 優先度の key（会社の優先度のマスタ・K-1422） */
  priorities: string[];
  milestone: string | null;
  assignees: string[];
  delegated: string | null;
  q: string;
  /** 会社の追加項目の絞り込み（項目の id → 選んだ選択肢の id・K-1596）。無ければ何も選んでいない */
  custom?: CfValue;
}
export interface FilterPriority {
  key: string;
  name: string;
  /** マスタの色の鍵（colorOf で読む） */
  color_key?: string | null;
  dir?: ColorTagDir;
}
export interface FilterChoices {
  me: { id: string; name: string };
  people: readonly { id: string; name: string }[];
  /** 会社の状態のマスタ（答えの並び・色の鍵つき）。読む前・読めないときは空 */
  stages: readonly { id: string; name: string; color_key?: string | null }[];
  /** 状態のマスタの読み（無ければ読めた形）。loading は場所を取る空の札・error は読めなかった知らせ */
  stagesState?: "loading" | "ok" | "error";
  /** 状態の指定（URL の stage_id）がある。名前を読めないとき「指定あり」と出す */
  stageChosen?: boolean;
  /** 状態のマスタの「もう一度読む」 */
  onStagesRetry?: () => void;
  kinds: readonly { id: string; name: string; color_key?: string | null }[];
  priorities: readonly FilterPriority[];
  /** 優先度のマスタを読めなかった（選ぶ欄を押せない形にする・選んだ key は URL に残す） */
  prioritiesFailed?: boolean;
  /** 人・種別の名前を読めなかった（選ぶ欄を押せない形にし、選んだ id があれば「指定あり」と出す・URL の id は残す） */
  peopleFailed?: boolean;
  kindsFailed?: boolean;
  milestones: readonly { id: string; name: string; due: string; color_key?: string | null }[];
  /** マイルストーンのマスタの読めた答えが無い（読む前と失敗・K-1495） */
  milestonesFailed?: boolean;
  /** 会社の追加項目のマスタ（K-1596）。無い・空なら追加項目の欄を出さない */
  customFields?: readonly CustomFieldDef[];
}
/** 開いた形で描く欄（下絵） */
export type FilterOpen = "kind" | "priority" | "milestone" | "assignee" | "delegated" | `cf:${string}` | null;

export const STAGE_ALL = "すべて";
export const STAGE_NOT_DONE = "完了以外";

export const MISSING_KIND = "（見つからない種別）";
export const MISSING_PERSON = "（見つからない人）";
/** 名前を読めず選んだ物を出せないときの欄の字 */
const CHOSEN = "指定あり";
/** マイルストーンの「すべて」（選ぶと欄を外す・K-1495） */
export const MILESTONE_ALL = "__all";
const missing = (chosen: readonly string[], known: readonly { id: string }[], name: string): KOption[] =>
  chosen
    .filter((id) => !known.some((k) => k.id === id))
    .map((id) => ({ value: id, label: name, look: { kind: "plain", name } }));

/** 選べる数を超える項目を押せない形にする（選んだ物は外せる） */
const capped = (options: readonly KOption[], chosen: readonly string[]): KOption[] =>
  chosen.length < FILTER_PICK_MAX
    ? [...options]
    : options.map((o) => (chosen.includes(o.value) ? o : { ...o, disabled: true }));

export interface FilterBarProps {
  value: FilterValue;
  choices: FilterChoices;
  onChange?: (next: FilterValue) => void;
  open?: FilterOpen;
  /** どの見え方の帯か（data-where に出す。読み上げの名前は 3 つとも「検索条件」） */
  where: "一覧" | "カレンダー" | "ガント";
  /** 帯の頭の行（一覧の 検索条件・かんたん／詳しく・保存）。「条件」のボタンと言葉の欄を受けて並べる */
  head?: (fold: ReactNode, word: ReactNode) => ReactNode;
  /** 状態の札の行の後ろに並べる札の行（一覧の親子） */
  groups?: ReactNode;
  /** 閉じた形 */
  folded?: boolean;
  /** 渡さないとき（開け閉めの無い下絵）は「畳む」を出さない */
  onFold?: (folded: boolean) => void;
  /** 閉じた形に出す、効いている条件 */
  chips?: readonly FilterChip[];
}

/** 閉じた帯に出す条件の札（押すと、その条件だけを外す） */
export interface FilterChip {
  id: string;
  text: string;
  onRemove: () => void;
}

/** 初めの状態 7 つ（未着手・作業中・保留・確認中・承認待ち・実行中・完了）の字の数 */
const WAIT_CHARS = [3, 3, 2, 3, 4, 3, 2] as const;
/** 全角の空白（1 字の幅が札の字と同じ） */
const WIDE_SPACE = "\u3000";

/** 状態のマスタを読む間の空の札（読めた後の札と同じ大きさ・押せない・読み上げない） */
function StageWait() {
  return (
    <span className="k-filter-stage-waits" aria-busy="true">
      {WAIT_CHARS.map((n, i) => (
        <span key={i} className="k-filter-stage-wait" aria-hidden="true">
          <span className="k-filter-stage-wait-tag">{WIDE_SPACE.repeat(n)}</span>
        </span>
      ))}
    </span>
  );
}

/** 状態のマスタを読めなかった知らせと「もう一度読む」 */
function StageFailed({ onRetry }: { onRetry: (() => void) | undefined }) {
  return (
    <span className="k-filter-stage-failed" role="status">
      状態を読めませんでした
      <Button variant="outlined" size="sm" onClick={onRetry}>
        もう一度読む
      </Button>
    </span>
  );
}

const NO_CHIPS: readonly FilterChip[] = [];

export function FilterBar({
  value,
  choices,
  onChange,
  open = null,
  where,
  head,
  groups,
  folded = false,
  onFold,
  chips = NO_CHIPS,
}: FilterBarProps) {
  const foldBtn = useRef<HTMLButtonElement>(null);
  const pressed = useRef(false);
  // 押すとボタンが入れ替わるので、焦点を新しいボタンに移す（キーで使う人が頁の頭に戻されない）
  useEffect(() => {
    if (!pressed.current) return;
    pressed.current = false;
    foldBtn.current?.focus();
  }, [folded]);
  const set = (patch: Partial<FilterValue>) => onChange?.({ ...value, ...patch });
  const live = useLiveQuery((q) => set({ q }), undefined, value.q);
  const mine = value.assignees.length === 1 && value.assignees[0] === choices.me.id;
  // 選んだ id のうち選ぶ物に無い物（消した種別・抜けた人・前の保存した見方）は、一覧の最後に「見つからない」の顔で足す（外せる・口へはそのまま送る）
  const people: KOption[] = [
    ...choices.people.map((p): KOption => ({
      value: p.id,
      label: p.name,
      look: { kind: "person", id: p.id, name: p.name, ...(p.id === choices.me.id ? { sub: "自分" } : {}) },
    })),
    ...missing(value.assignees, choices.people, MISSING_PERSON),
  ];
  const kinds: KOption[] = [
    ...choices.kinds.map((k): KOption => ({
      value: k.id,
      label: k.name,
      look: { kind: "kind", name: k.name, color: colorOf(k) },
    })),
    ...missing(value.kinds, choices.kinds, MISSING_KIND),
  ];
  const priorities: KOption[] = choices.priorities.map((p) => ({
    value: p.key,
    label: p.name,
    look: { kind: "priority", name: p.name, color: colorOf(p), dir: p.dir ?? "flat" },
  }));
  const milestonesFailed = choices.milestonesFailed ?? false;
  const noMilestones = milestonesFailed || choices.milestones.length === 0;
  const milestones: KOption[] = [
    { value: MILESTONE_ALL, label: STAGE_ALL, look: { kind: "plain", name: STAGE_ALL } },
    ...choices.milestones.map((m): KOption => ({
      value: m.id,
      label: m.name,
      look: { kind: "milestone", name: m.name, color: colorOf(m), due: m.due },
    })),
  ];
  const plainStage = (name: string) => (
    <button
      type="button"
      className="k-filter-stage"
      data-plain="true"
      aria-pressed={value.stage === name}
      onClick={() => set({ stage: name })}
    >
      {name}
    </button>
  );
  const fold = onFold ? (
    <button
      ref={foldBtn}
      type="button"
      className="k-list-tool k-filter-fold"
      aria-expanded={!folded}
      aria-label={folded ? "検索条件を開く" : "検索条件を畳む"}
      onClick={() => {
        pressed.current = true;
        onFold(!folded);
      }}
    >
      <SlidersHorizontal aria-hidden="true" />
      条件
      {folded && chips.length > 0 ? <span className="k-filter-fold-count">{chips.length}</span> : null}
      {folded ? <ChevronDown aria-hidden="true" /> : <ChevronUp aria-hidden="true" />}
    </button>
  ) : null;
  const word = (
    <SearchField label="題名か番号で絞る" placeholder="題名・番号で絞る" className="k-filter-q" {...live.input} />
  );
  // 状態の札の行。一覧は頭の行（head）の下に 1 行で置く。カレンダーとガントは、言葉の欄・状態の札・「条件」を同じ 1 行に並べる
  //   （行を増やさない＝開いた形でも、下の本体に使える高さを減らさない・K-1902）
  const stages = (
    <div className="k-filter-stages" role="group" aria-label="状態">
      <span className="k-list-search-label">状態</span>
      {plainStage(STAGE_ALL)}
      {choices.stagesState === "loading" ? <StageWait /> : null}
      {choices.stagesState === "error" && choices.stageChosen ? (
        <button type="button" className="k-filter-stage" data-plain="true" aria-pressed="true" disabled>
          {CHOSEN}
        </button>
      ) : null}
      {choices.stages.map((s) => (
        <button
          key={s.id}
          type="button"
          className="k-filter-stage"
          aria-pressed={value.stage === s.name}
          onClick={() => set({ stage: s.name })}
        >
          {value.stage === s.name ? <Check className="k-filter-stage-check" aria-hidden="true" /> : null}
          <ColorTag color={colorOf(s)}>{s.name}</ColorTag>
        </button>
      ))}
      {plainStage(STAGE_NOT_DONE)}
      {choices.stagesState === "error" ? <StageFailed onRetry={choices.onStagesRetry} /> : null}
    </div>
  );
  if (folded)
    return (
      <section className="k-list-search k-filter-bar" aria-label="検索条件" data-where={where} data-folded="">
        {word}
        <span className="k-filter-chips" role="group" aria-label="効いている条件">
          {chips.map((c) => (
            <button
              key={c.id}
              type="button"
              className="k-filter-chip"
              aria-label={`${c.text} を外す`}
              onClick={c.onRemove}
            >
              <span className="k-filter-chip-text">{c.text}</span>
              <X aria-hidden="true" />
            </button>
          ))}
        </span>
        {fold}
      </section>
    );
  return (
    <section className="k-list-search k-filter-bar" aria-label="検索条件" data-where={where}>
      {head ? head(fold, word) : null}
      {head ? stages : null}
      {head ? null : (
        <div className="k-filter-top">
          {word}
          {stages}
          {fold}
        </div>
      )}
      {groups}
      <div className="k-filter-fields">
        <KSelect
          size="bar"
          label="種別"
          name="kind_ids"
          multiple
          value={value.kinds}
          defaultOpen={open === "kind"}
          disabled={choices.kindsFailed ?? false}
          placeholder={choices.kindsFailed && value.kinds.length > 0 ? CHOSEN : STAGE_ALL}
          options={choices.kindsFailed ? [] : capped(kinds, value.kinds)}
          onChange={(next) => set({ kinds: next })}
        />
        <KSelect
          size="bar"
          label="優先度"
          name="priority"
          multiple
          placeholder={STAGE_ALL}
          value={value.priorities}
          defaultOpen={open === "priority"}
          disabled={choices.prioritiesFailed ?? false}
          options={capped(priorities, value.priorities)}
          onChange={(next) => set({ priorities: next })}
        />
        <KSelect size="bar" label="分類" name="category" placeholder={STAGE_ALL} value={null} options={[]} disabled />
        <KSelect
          size="bar"
          label="マイルストーン"
          name="milestone"
          placeholder={milestonesFailed && value.milestone !== null ? CHOSEN : STAGE_ALL}
          value={milestonesFailed ? null : (value.milestone ?? MILESTONE_ALL)}
          defaultOpen={open === "milestone"}
          disabled={noMilestones}
          options={milestonesFailed ? [] : milestones}
          onChange={(m) => set({ milestone: m === null || m === MILESTONE_ALL ? null : m })}
        />
        <CustomFieldFilters
          fields={choices.customFields ?? []}
          value={value.custom ?? {}}
          placeholder={STAGE_ALL}
          openId={open !== null && open.startsWith("cf:") ? open.slice(3) : null}
          onChange={(fieldId, options) => {
            const rest = Object.fromEntries(Object.entries(value.custom ?? {}).filter(([id]) => id !== fieldId));
            set({ custom: options.length ? { ...rest, [fieldId]: options } : rest });
          }}
          onClearUnshown={(ids) =>
            set({ custom: Object.fromEntries(Object.entries(value.custom ?? {}).filter(([id]) => !ids.includes(id))) })
          }
        />
        <div className="k-filter-assignee">
          <KSelect
            size="bar"
            label="担当者"
            name="assignee_ids"
            multiple
            searchable
            value={value.assignees}
            defaultOpen={open === "assignee"}
            disabled={choices.peopleFailed ?? false}
            placeholder={choices.peopleFailed && value.assignees.length > 0 ? CHOSEN : STAGE_ALL}
            options={choices.peopleFailed ? [] : capped(people, value.assignees)}
            onChange={(assignees) => set({ assignees })}
          />
          <button
            type="button"
            className="k-filter-mine"
            aria-pressed={mine}
            onClick={() => set({ assignees: mine ? [] : [choices.me.id] })}
          >
            <UserRound size={14} aria-hidden="true" />
            自分だけ
          </button>
        </div>
        <KSelect
          size="bar"
          label="AI に任せている"
          name="delegated"
          placeholder="どちらも"
          value={value.delegated}
          defaultOpen={open === "delegated"}
          options={[
            { value: "true", label: "任せている", look: { kind: "plain", name: "任せている" } },
            { value: "false", label: "任せていない", look: { kind: "plain", name: "任せていない" } },
          ]}
          onChange={(delegated) => set({ delegated })}
        />
      </div>
    </section>
  );
}
