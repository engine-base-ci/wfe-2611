"use client";
// K-1460 の作る面（Notion の頁の作法・answer=f5333bdd04b5）の下絵の欄。本番 features/F4/create-ticket/create-ticket.tsx の form と同じ並び・同じ部品で、
//   値は作る面の試験の作り物（tests/k/create-mock.ts：種別 タスク・課題／人 高本・山田・佐藤／状態の既定 7 つ／マイルストーン 0／優先度 高・中・低／グループ 営業 1 つ）と同じにする。
//   並び：親の入口 → 題名（.k-create-title の input.k-ntitle）→ 属性の並び（ItemsTable look="props"）→ ひな形の注 → 本文（DocEditor）→ 確認項目 → つながり（.k-f4d-links）→ ファイルを置く枠 → 知らせる人。
//   口は呼ばない（押しても値は替わらない）。使うのは f4v2-create-links・f4v2-create-link-add（K-580）と f5 の create-talk-*（K-767・K-777）
import type { ReactNode } from "react";
import type { Doc } from "@kaname/contracts";
import { Badge, Button, DateField, KSelect, TextField, colorOf, type KOption } from "@/components/k";
import { initialBody } from "@/features/F4/create-ticket/create-body";
import { ParentSlot } from "@/features/F4/create-ticket/create-slots";
import { NotifyPicker } from "@/features/F4/create-ticket/notify-picker";
import "@/features/F4/create-ticket/create-ticket.css";
import { DocEditor } from "@/features/F4/doc/editor";
import "@/features/F4/doc/notion/notion.css";
import { ItemsTable, personOptions } from "@/features/F4/items/items-table";
import type { PriorityChoice } from "@/features/F4/items/field-values";
import { CreateLinkList, LinkAddDialog, type ChosenLinkRow, type LinkCandidate } from "@/features/F4/links/views";
import { SAMPLE_STAGES, sampleKind, sampleStage } from "@/features/F4/ticket-list/sample-masters";
import { SpecsItem } from "@/features/F4/specs/specs-item";

const noop = (): void => undefined;
const ME = "m-takamoto";
const PEOPLE = [
  { id: ME, display_name: "高本" },
  { id: "m-yamada", display_name: "山田" },
  { id: "m-sato", display_name: "佐藤" },
];
const KINDS: KOption[] = ["タスク", "課題"].map((n) => ({
  value: n,
  label: n,
  look: { kind: "kind", name: n, color: colorOf(sampleKind(n)) },
}));
/** 状態の既定の 7 つ（作る面は先頭の「未着手」が既定・K-1442） */
const STAGES: KOption[] = SAMPLE_STAGES.map((x) => ({
  value: x.key,
  label: x.name,
  look: { kind: "stage", name: x.name, color: colorOf(x) },
}));
const PRIORITIES: readonly PriorityChoice[] = [
  { key: "high", name: "高", color_key: "danger", dir: "up", reason_required: true, is_default: false },
  { key: "mid", name: "中", color_key: "amber", dir: "flat", reason_required: false, is_default: true },
  { key: "low", name: "低", color_key: "neutral", dir: "down", reason_required: false, is_default: false },
];
const VALUES = { priority: "mid", priority_reason: "", estimate: "" };
/** 下絵の今日（時計は読まない・閉じた日付の欄は「日付を選ぶ」） */
const TODAY = "2026-12-02";

/** 種別「タスク」のひな形（見出しと説明の節が全部 attrs.ghost＝薄い字・作る面の試験の作り物と同じ字） */
const ghost = (type: "heading" | "paragraph", text: string) => ({
  type,
  attrs: type === "heading" ? { level: 2, ghost: true } : { ghost: true },
  content: [{ type: "text", text }],
});
const TEMPLATE_TASK = {
  type: "doc",
  content: [
    ghost("heading", "目的"),
    ghost("paragraph", "このチケットで何を実現したいかを書きます"),
    ghost("heading", "完了の条件"),
    ghost("paragraph", "どうなれば終わりかを書きます"),
  ],
} as unknown as Doc;
/** 書いた本文（1 行＝1 段落） */
const docOfLines = (text: string): Doc =>
  ({
    type: "doc",
    content: text.split("\n").map((line) => ({ type: "paragraph", content: [{ type: "text", text: line }] })),
  }) as unknown as Doc;

type Mark = "ai" | "edited";
/** AI の案を入れた欄の印（本番の FieldMark と同じ形） */
const markOf = (m: Mark | undefined): ReactNode =>
  m ? <Badge tone={m === "ai" ? "ai" : "neutral"}>{m === "ai" ? "AI の案" : "直しました"}</Badge> : null;

export interface NotionCreateFormProps {
  title?: string;
  /** 本文。空ならひな形（薄い節と注）・字があれば書いた段落（ひな形は消した後） */
  body?: string;
  checks?: readonly string[];
  /** 欄ごとの印（AI の案・直しました） */
  marks?: Partial<Record<"title" | "body" | "checks", Mark>>;
  /** .k-f4d-links の中身（無ければ「＋ つながりを足す」だけ） */
  links?: ReactNode;
}

function Props() {
  return (
    <ItemsTable
      mode="create"
      look="props"
      fields={[]}
      values={VALUES}
      onChange={noop}
      people={PEOPLE}
      me={ME}
      priorities={PRIORITIES}
      prioritiesState="ok"
      slots={{
        assignee: (
          <div className="k-f4d-inline">
            <KSelect
              label="担当者"
              name="assignee_member_id"
              required
              searchable
              labelHidden
              size="row"
              value={null}
              options={personOptions(PEOPLE, ME)}
              onChange={noop}
            />
            <Button variant="outlined" size="sm" type="button">
              私が担当
            </Button>
          </div>
        ),
        stage: (
          <KSelect label="状態" labelHidden size="row" name="stage_id" value="todo" options={STAGES} onChange={noop} />
        ),
        milestone: (
          <KSelect
            label="マイルストーン"
            labelHidden
            size="row"
            name="milestone_id"
            placeholder="選ぶ"
            value={null}
            options={[]}
            empty="マイルストーンがありません"
            onChange={noop}
          />
        ),
        kind: (
          <KSelect
            label="種別"
            name="kind_id"
            required
            labelHidden
            size="row"
            value="タスク"
            options={KINDS}
            onChange={noop}
          />
        ),
        start: <DateField label="開始日" name="start_on" value={null} today={TODAY} clearable onChange={noop} />,
        due: <DateField label="期限" name="due_on" required value={null} today={TODAY} min={TODAY} onChange={noop} />,
        group: <span>営業</span>,
        parent: <ParentSlot place="row" value={null} onChange={noop} onCopy={noop} due={null} />,
      }}
    />
  );
}

/** 作る面の欄（form）。頭（CreateHead）と会話の枠は呼び手が置く */
export function NotionCreateForm({ title = "", body = "", checks = [], marks = {}, links }: NotionCreateFormProps) {
  const template = body === "";
  const doc = template ? initialBody({ body_template: TEMPLATE_TASK }).doc : docOfLines(body);
  return (
    <form id="k-create-form" className="k-f4d-page" noValidate>
      <div className="k-f4d-parent">
        <ParentSlot place="top" value={null} onChange={noop} onCopy={noop} due={null} />
      </div>
      <div className="k-create-title">
        <TextField label="題名" name="title" required className="k-ntitle" placeholder="題名" value={title} readOnly />
        {markOf(marks.title)}
      </div>
      <Props />
      {template ? (
        <div className="k-f4d-tplnote">
          <span>種別「タスク」のひな形が入っています。消しても、自由に書き換えても構いません</span>
          <Button variant="ghost" size="sm" type="button">
            ひな形を消す
          </Button>
        </div>
      ) : null}
      {marks.body ? (
        <p className="k-create-marked">
          本文
          {markOf(marks.body)}
        </p>
      ) : null}
      <section className="k-f4d-box" aria-label="本文">
        <DocEditor doc={doc} onChange={noop} />
      </section>
      <section className="k-detail-specs" aria-labelledby="k-create-specs-head">
        <h2 id="k-create-specs-head">確認項目</h2>
        {markOf(marks.checks)}
        <SpecsItem mode="create" lines={checks} onChange={noop} />
      </section>
      <div className="k-f4d-links">{links ?? <CreateLinkList rows={[]} />}</div>
      <div className="k-create-drop" role="group" aria-label="ファイルを置く" aria-disabled="true">
        ファイルをここに置くか、貼り付ける
        <Button variant="outlined" size="sm" disabled title="ファイルを選ぶ（まだ使えません）">
          ファイルを選ぶ
        </Button>
      </div>
      <NotifyPicker people={PEOPLE} chosen={[]} onChange={noop} />
    </form>
  );
}

/** 足したつながり（派生元が関連より前・K-580 の試験と同じ 2 件） */
export const CHOSEN_LINKS: readonly ChosenLinkRow[] = [
  {
    kind: "derived",
    id: "c-eg110",
    number: "EG-110",
    title: "山田様からの問い合わせを受ける",
    stage: "完了",
    color: colorOf(sampleStage("完了")),
  },
  {
    kind: "related",
    id: "c-eg097",
    number: "EG-097",
    title: "セイコー様 保守契約の見積",
    stage: "完了",
    color: colorOf(sampleStage("完了")),
  },
];
/** 「保守」で探した候補 2 件（足した行は無し・answer=13cf83d4f60d） */
const CANDIDATES: readonly LinkCandidate[] = [
  {
    number: "EG-097",
    title: "セイコー様 保守契約の見積",
    stage: "完了",
    color: colorOf(sampleStage("完了")),
    group: "営業",
  },
  {
    number: "JD-150",
    title: "京蟻 保守運用（年間）",
    stage: "作業中",
    color: colorOf(sampleStage("作業中")),
    group: "受託開発",
  },
];

/** つながりの区画：足した並びと、開いた「つながりを足す」の小窓（本番 CreateLinks と同じ部品・作る面の形） */
export function LinksView({ rows, adding }: { rows: readonly ChosenLinkRow[]; adding?: string }) {
  return (
    <>
      <CreateLinkList rows={rows} />
      {adding !== undefined ? (
        <LinkAddDialog
          open
          mode="create"
          ticket={{ number: "", title: adding }}
          targetLabel={`作成中：${adding}`}
          confirmLabel="足す"
          kind="related"
          query="保守"
          candidates={CANDIDATES}
          selected="EG-097"
          onCancel={noop}
        />
      ) : null}
    </>
  );
}
