"use client";
// 作る面の骨組み（段 5 の下絵・部品先行）。今の本線の作る面（features/F4/create-ticket/create-ticket.tsx）は状態と口と見た目が 1 つの関数に
//   入っているので、決めた値だけで描けるようにここで同じクラスと並びを組み直す（見た目の正は 04_design/canvas の Create）。
//   区画の入力は features/F4/sections、親・期限・業務の型・複製の入口は features/F4/<区画> の部品。本番では K-442 がこの組み立てを本物の状態につなぐ
import { Fragment, useId, type ReactNode } from "react";
import { Button, DocTools, Select, TextField } from "@/components/k";
import { NotifyPicker } from "@/features/F4/create-ticket/notify-picker";
import "@/features/F4/create-ticket/create-ticket.css";
import { DueField } from "@/features/F4/due/views";
import { CreateHow } from "@/features/F4/duplicate/views";
import { ParentEntry } from "@/features/F4/parent/views";
import { SectionInput, type SectionInputProps } from "@/features/F4/sections/input-views";
import { WorkTypeField, type WorkTypeState } from "@/features/F4/work-type/views";
import "@/features/F4/sections/input.css";

const PEOPLE = [
  { id: "m1", display_name: "高本 聖斗" },
  { id: "m2", display_name: "鈴木 一郎" },
  { id: "m3", display_name: "佐藤 花子" },
];
const OFF_BEFORE_DUE = ["AI に任せる"] as const;
const OFF_AFTER_START = ["予定", "分類", "節目", "取引先"] as const;
const SPEC_OFF = ["＋ 項目を足す", "抜けを点検する"] as const;
const WHY = "まだ使えません";

export interface SurfaceCheck {
  label: string;
  ok: boolean;
}
export interface SurfaceProps {
  title: string;
  parent: { number: string; title: string } | null;
  sections: readonly SectionInputProps[];
  workType: WorkTypeState;
  /** 期限（YYYY-MM-DD）。無ければ「日付を選ぶ」 */
  due: string | null;
  dueError?: string;
  start: string;
  checks: readonly SurfaceCheck[];
  /** 作れなかったときなど、箱の下に出す知らせ */
  notice?: ReactNode;
}

/** まだ使えない欄：在るが押せない・値は空・グレー（今の本線の OffField と同じ形） */
function OffField({ label }: { label: string }) {
  const id = useId();
  return (
    <div className="k-create-assign-row">
      <div className="k-field">
        <span className="k-label" id={id}>
          {label}
        </span>
        <div
          className="k-select-trigger k-create-off"
          role="combobox"
          aria-labelledby={id}
          aria-disabled="true"
          aria-expanded="false"
          title={`${label}（${WHY}）`}
        >
          <span aria-hidden="true">▾</span>
        </div>
      </div>
    </div>
  );
}

function Head() {
  return (
    <header className="k-page-head k-create-head">
      <h1 id="create-ticket-title" title="チケットを作る">
        チケットを作る
      </h1>
      <CreateHow />
      <span className="k-create-saved" role="status" aria-label="下書きの保存">
        下書きを自動で保存しました（10:42）
      </span>
    </header>
  );
}

function PickCard({ p }: { p: SurfaceProps }) {
  return (
    <section className="k-create-card" aria-label="グループ・種別・題名">
      <div className="k-create-pick">
        <Select label="グループ" name="scope_id" required value="eg" options={[{ value: "eg", label: "営業（EG）" }]} />
        <Select label="種別" name="kind_id" required value="task" options={[{ value: "task", label: "タスク" }]} />
        <ParentEntry parent={p.parent} />
        <span className="k-create-number">番号は作ったときに付く</span>
      </div>
      <div className="k-create-title">
        <TextField label="題名" name="title" required value={p.title} readOnly />
      </div>
    </section>
  );
}

function SpecBox() {
  return (
    <section className="k-create-spec" aria-label="テスト仕様">
      <h3>テスト仕様</h3>
      <div className="k-create-spec-box">
        <div className="k-create-spec-acts">
          {SPEC_OFF.map((t) => (
            <button
              key={t}
              type="button"
              className="k-create-spec-act"
              aria-disabled="true"
              tabIndex={-1}
              title={`${t}（${WHY}）`}
            >
              {t}
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}

function DocCard({ sections }: { sections: readonly SectionInputProps[] }) {
  return (
    <section className="k-create-card k-create-card-doc" aria-label="本文">
      <DocTools label="文書の道具" note="種別「タスク」のひな形 ・ 「/」で部品" />
      <div className="k-create-doc">
        {sections.map((s) => (
          <Fragment key={s.label}>
            <SectionInput {...s} />
            {s.label === "実施事項" ? <SpecBox /> : null}
          </Fragment>
        ))}
        <button
          type="button"
          className="k-create-doc-add"
          aria-disabled="true"
          tabIndex={-1}
          title={`＋ 見出しを足す（${WHY}）`}
        >
          ＋ 見出しを足す（相手・成果物・決定ログ・申し送り・自由欄 など）
        </button>
      </div>
    </section>
  );
}

function AssignCard({ p }: { p: SurfaceProps }) {
  return (
    <section className="k-create-card" aria-labelledby="k-create-assign-title">
      <h2 id="k-create-assign-title">振り分け</h2>
      <div className="k-create-assign">
        <div className="k-create-assign-row">
          <Select
            label="担当者"
            name="assignee_member_id"
            required
            value="m1"
            options={PEOPLE.map((m) => ({ value: m.id, label: m.display_name }))}
          />
          <Button variant="outlined" size="sm">
            自分
          </Button>
        </div>
        {OFF_BEFORE_DUE.map((l) => (
          <OffField key={l} label={l} />
        ))}
        <WorkTypeField state={p.workType} />
        <DueField value={p.due} {...(p.dueError ? { error: p.dueError } : {})} />
        <div className="k-create-assign-row">
          <TextField label="開始日" name="start_on" type="date" value={p.start} readOnly />
        </div>
        {OFF_AFTER_START.map((l) => (
          <OffField key={l} label={l} />
        ))}
        <div className="k-create-assign-row">
          <Select
            label="優先度"
            name="priority"
            value="mid"
            options={[
              { value: "mid", label: "中" },
              { value: "high", label: "高" },
            ]}
          />
        </div>
      </div>
    </section>
  );
}

function DropOff() {
  return (
    <div className="k-create-drop" role="group" aria-label="ファイルを置く" aria-disabled="true">
      ファイルをここに置くか、貼り付ける
      <Button variant="outlined" size="sm" disabled title={`ファイルを選ぶ（${WHY}）`}>
        ファイルを選ぶ
      </Button>
    </div>
  );
}

/** 作る面の本体（帯・箱 3 つ・知らせる人・右の「作る前に」・足元の帯）。外枠（Frame）の中に置く */
export function CreateSurface(p: SurfaceProps) {
  return (
    <div className="k-root k-create-page">
      <Head />
      <section className="k-create-body" aria-label="チケットを作る">
        <form className="k-create-cards" noValidate>
          <PickCard p={p} />
          <DocCard sections={p.sections} />
          <AssignCard p={p} />
          <DropOff />
          <NotifyPicker people={PEOPLE} chosen={[]} onChange={() => undefined} />
          {p.notice}
        </form>
        <aside className="k-create-aside">
          <section aria-labelledby="k-create-before-title">
            <h2 id="k-create-before-title">作る前に</h2>
            <ul className="k-create-checks">
              {p.checks.map((c) => (
                <li key={c.label} data-ok={c.ok}>
                  {c.ok ? "✓" : "×"} {c.label}
                </li>
              ))}
            </ul>
          </section>
          <section aria-labelledby="k-create-ai-title">
            <h2 id="k-create-ai-title">高本のAI から</h2>
          </section>
        </aside>
      </section>
      <div className="k-create-foot">
        <p>作るとチケットになり、担当者に知らせが届きます</p>
        <div className="k-create-foot-acts">
          <Button variant="outlined">下書きのまま閉じる</Button>
          <Button>作る</Button>
        </div>
      </div>
    </div>
  );
}
