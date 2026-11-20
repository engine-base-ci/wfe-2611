"use client";
// 詳細の下絵（render-detail.tsx）が使う見本の値と、状態を持つ小さな見本の部品。全部の状態で同じ人・同じチケット（EG-119）にそろえる。
//   本物にする葉（K-447〜K-452）はここを使わず、口の答えを部品（features/F4/<区画>/views.tsx）に渡す
import { useState, type ReactNode } from "react";
import { Prose } from "@/components/k";
import { SectionGrip } from "@/features/F4/sections/add-views";
import {
  EditBar,
  EditConflict,
  EditFrame,
  EditSection,
  EditSessionLost,
  type EditSectionData,
} from "@/features/F4/sections/edit-views";
import { SPEC_JUDGE_AI, SPEC_JUDGE_HUMAN, type SpecDraft, type SpecRow } from "@/features/F4/test-spec/views";
import type { LintFinding } from "@/features/F4/test-spec/lint-views";
import type { LinkCandidate, LinkRow, TicketRef } from "@/features/F4/links/views";
import type { DiffBlock, VersionItem } from "@/features/F4/versions/views";
import { SECTIONS, TICKET } from "./frame";

// ---------------------------------------------------------------- 本文
const DO_TEXT = "☐ 山田様の問い合わせを読む\n☑ 保守の範囲を確かめる\n☐ 返信の文面を書く";

/** 読むだけの本文の区画（frame.tsx の見本の 2 区画） */
export function ReadDoc({ children }: { children?: ReactNode }) {
  return (
    <>
      {SECTIONS.map((s) => (
        <section key={s.key} className="k-section" aria-label={s.label}>
          <h2>{s.label}</h2>
          <Prose>{s.text}</Prose>
        </section>
      ))}
      {children}
    </>
  );
}

const edit = (key: string, label: string, text: string, rest: Partial<EditSectionData> = {}): EditSectionData => ({
  key,
  label,
  kind: "text",
  text,
  version: 2,
  ...rest,
});

/** 本文を書いている見本（文章の欄は打てる。チェックリストは押せない形） */
export function EditDemo({ variant = "plain" }: { variant?: "plain" | "conflict" | "session" }) {
  const conflict = variant === "conflict";
  const [texts, setTexts] = useState<Record<string, string>>({
    goal: SECTIONS[0]?.text ?? "",
    done: SECTIONS[1]?.text ?? "",
  });
  const change = (key: string, text: string): void => setTexts((t) => ({ ...t, [key]: text }));
  const sections: EditSectionData[] = [
    edit("goal", "目的", texts.goal ?? ""),
    edit("done", "完了の条件", texts.done ?? "", conflict ? { conflictVersion: 3, draft: true } : { draft: true }),
    edit("todo", "実施事項", DO_TEXT, { kind: "checklist" }),
    edit("log", "決定ログ", "11/20 高本：回答は今日中に一次返信する", { readonly: true }),
  ];
  return (
    <>
      {conflict ? <EditConflict by="鈴木" /> : null}
      {variant === "session" ? <EditSessionLost /> : null}
      <EditFrame bar={<EditBar save={{ kind: "saved", at: "10:42" }} />}>
        {sections.map((s) => (
          <EditSection
            key={s.key}
            section={s}
            active={s.key === "goal"}
            grip={<SectionGrip label={s.label} />}
            onChange={change}
          />
        ))}
      </EditFrame>
    </>
  );
}

// ---------------------------------------------------------------- テスト仕様
const row = (
  id: string,
  title: string,
  kind: SpecRow["kind"],
  judge: string,
  rest: Partial<SpecRow> = {},
): SpecRow => ({
  id,
  title,
  kind,
  judge,
  on: true,
  ...rest,
});

export const SPEC_ROWS: readonly SpecRow[] = [
  row("s1", "一次返信のメールが送られている", "machine", "必須の欄（送信済みの日時）"),
  row("s2", "返信の宛先が山田様になっている", "machine", "登録値との照合（取引先の連絡先）"),
  row("s3", "返信に回答の期日が書かれている", "machine", "日付の前後と範囲（今日から 7 日以内）"),
  row("s4", "保守の範囲どおりの答えになっている", "ai", SPEC_JUDGE_AI),
  row("s5", "送る前に文面を目で見る", "human", SPEC_JUDGE_HUMAN),
  row("s6", "添付に保守契約書が付いている", "machine", "文字数と添付（添付 1 件以上）", {
    on: false,
    offReason: "今回は添付なしで返すため",
  }),
];

/** 抜けの点検で引っかかる見本の表（判定の型が無い・題名が空・同じ題名） */
export const SPEC_GAP_ROWS: readonly SpecRow[] = [
  row("g1", "一次返信のメールが送られている", "machine", "必須の欄（送信済みの日時）"),
  row("g2", "返信に回答の期日が書かれている", "machine", ""),
  row("g3", "", "human", SPEC_JUDGE_HUMAN),
  row("g4", "送る前に文面を目で見る", "human", SPEC_JUDGE_HUMAN),
  row("g5", "送る前に文面を目で見る", "human", SPEC_JUDGE_HUMAN),
];

export const LINT_FOUND: readonly LintFinding[] = [
  { kind: "empty-title", message: "題名が空白だけのテスト仕様があります", rowIds: ["g3"] },
  {
    kind: "no-judge",
    message: "① 機械の確認「返信に回答の期日が書かれている」に判定の型が決まっていません",
    rowIds: ["g2"],
  },
  {
    kind: "same-title",
    message: "同じ題名「送る前に文面を目で見る」のテスト仕様が 2 個あります",
    rowIds: ["g4", "g5"],
  },
];

export const EMPTY_DRAFT: SpecDraft = { title: "", kind: "machine", judgeType: "", params: {} };
export const EDIT_DRAFT: SpecDraft = {
  title: "返信に回答の期日が書かれている",
  kind: "machine",
  judgeType: "date_range",
  params: { target: "回答の期日", before: "2026-11-27" },
};

/** 小窓の対象の行（このチケットの番号と題名） */
export const SPEC_TARGET = `${TICKET.number} ${TICKET.title}`;

// ---------------------------------------------------------------- 版と差分
export const VERSIONS: readonly VersionItem[] = [
  { number: 3, by: "高本", at: "11/20 10:42", summary: "完了の条件：電話の確認をやめ、期日を伝えるに" },
  { number: 2, by: "鈴木", at: "11/20 10:05", summary: "実施事項を 3 つに" },
  { number: 1, by: "高本", at: "11/20 09:40", summary: "作成" },
];

export const DIFF: readonly DiffBlock[] = [
  { heading: "目的", lines: [{ kind: "same", text: SECTIONS[0]?.text ?? "" }] },
  {
    heading: "完了の条件",
    lines: [
      { kind: "same", text: "山田様に一次返信のメールが届いている" },
      { kind: "del", text: "山田様に電話で確認している" },
      { kind: "add", text: "詳しい回答の期日を伝えている" },
    ],
  },
  { heading: "実施事項", lines: DO_TEXT.split("\n").map((text) => ({ kind: "same" as const, text })) },
];

// ---------------------------------------------------------------- 子・つながり
/** 番号の行き先（モックでは同じ詳細の状態に戻る） */
const HERE = "/dev/mock/f4/f4-links";

const ref = (number: string, title: string, stage: string, stageTone: TicketRef["stageTone"]): TicketRef => ({
  number,
  title,
  stage,
  stageTone,
  href: HERE,
});

/** 見えない相手（番号だけ・題名と段は出さない・リンクにしない） */
const hidden = (number: string): TicketRef => ({ number, title: "", stage: "", stageTone: "neutral", visible: false });

export const CHILDREN: readonly TicketRef[] = [
  ref("EG-120", "回答の下書きを作る", "作業中", "progress"),
  ref("EG-121", "保守の範囲を確かめる", "完了", "success"),
];
export const LINKS: readonly LinkRow[] = [
  { id: "l1", kind: "derived", ...ref("EG-110", "山田様からの問い合わせを受ける", "完了", "success") },
  { id: "l2", kind: "related", ...ref("JD-150", "京蟻 保守運用（年間）", "作業中", "progress") },
];
export const CANDIDATES: readonly LinkCandidate[] = [
  { group: "受託開発", linked: true, ...ref("JD-150", "京蟻 保守運用（年間）", "作業中", "progress") },
  { group: "営業", ...ref("EG-097", "セイコー様 保守契約の見積", "完了", "success") },
  { group: "経理", ...ref("KR-031", "入金の照合（11月分）", "未着手", "neutral") },
];

/** 種類がそろった見本（派生元・派生先・関連・見えない相手） */
export const LINKS_VARIANTS: readonly LinkRow[] = [
  ...LINKS.slice(0, 1),
  { id: "l3", kind: "source", ...ref("EG-130", "回答の控えを台帳に残す", "未着手", "neutral") },
  { id: "l4", kind: "source", ...hidden("KR-044") },
  ...LINKS.slice(1),
];

/** 長い版の一覧（一覧の外にまだ前の版がある・比べる元の版は一覧の外） */
export const LONG_VERSIONS: readonly VersionItem[] = Array.from({ length: 12 }, (_, i) => ({
  number: 230 - i,
  by: i % 3 === 1 ? "鈴木" : "高本",
  at: `11/20 ${String(10 - Math.floor(i / 6)).padStart(2, "0")}:${String(50 - i * 4).padStart(2, "0")}`,
  summary: i === 0 ? "完了の条件：電話の確認をやめ、期日を伝えるに" : "本文を直した",
}));
