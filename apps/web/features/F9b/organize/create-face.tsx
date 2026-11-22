"use client";
// チケットを作る面の見本（下書きが入った形）。本番の作る面（features/F4/create-ticket/create-ticket.tsx）は口から選択肢を読むので、
//   ここでは同じクラス・同じ部品（CreateHead・CreateSections・Select・TextField）に決めた値を入れて並べる。口は呼ばない。
//   上に「元にした」帯（band）を置く。字は全部仮。
import type { ReactNode } from "react";
import { Button, Select, TextField } from "@/components/k";
import { CreateHead } from "@/features/F4/create-ticket/create-head";
import { CreateSections } from "@/features/F4/create-ticket/create-sections";
import "@/features/F4/create-ticket/create-ticket.css";
import { DRAFT_TITLE, ME } from "./sample";

const KINDS = [{ value: "task", label: "タスク" }];
const GROUPS = [
  { value: "keiri", label: "経理" },
  { value: "sales", label: "営業" },
  { value: "dev", label: "受託開発" },
];
const PEOPLE = [ME, "佐藤 花子", "鈴木 一郎"].map((n) => ({ value: n, label: n }));
const SECTIONS = [
  { key: "goal", label: "目的", mode: "required", hint: null },
  { key: "done", label: "完了の条件", mode: "required", hint: null },
];
const VALUES: Record<string, string> = {
  goal: "セイコー株式会社 に、11 月分の請求書を期日までに PDF で送る。",
  done: "請求書の PDF を作り、先方の担当（山田様）にメールで送ったこと。",
};
const CHECKS = ["題名がある", "グループを選んだ", "種別を選んだ", "担当者を選んだ", "期限を入れた"] as const;
const noop = () => undefined;

export function CreateFace({ band }: { band: ReactNode }) {
  return (
    <div className="k-root k-create-page">
      <CreateHead save={{ kind: "saved", at: "10:42" }} />
      {band}
      <section className="k-create-body" aria-label="チケットを作る">
        <form className="k-create-cards" noValidate>
          <section className="k-create-card" aria-label="グループ・種別・題名">
            <div className="k-create-pick">
              <Select label="グループ" name="scope_id" required defaultValue="keiri" options={GROUPS} />
              <Select label="種別" name="kind_id" required defaultValue="task" options={KINDS} />
              <span className="k-create-number">番号は作ったときに付く</span>
            </div>
            <div className="k-create-title">
              <TextField label="題名" name="title" required defaultValue={DRAFT_TITLE} />
            </div>
          </section>
          <section className="k-create-card k-create-card-doc" aria-label="本文">
            <CreateSections kindName="タスク" sections={SECTIONS} values={VALUES} errors={{}} onChange={noop} />
          </section>
          <section className="k-create-card" aria-labelledby="f9b-assign-title">
            <h2 id="f9b-assign-title">振り分け</h2>
            <div className="k-create-assign">
              <div className="k-create-assign-row">
                <Select label="担当者" name="assignee_member_id" required defaultValue={ME} options={PEOPLE} />
              </div>
              <div className="k-create-assign-row">
                <TextField label="期限" name="due_on" type="date" required defaultValue="2026-11-30" />
              </div>
            </div>
          </section>
        </form>
        <aside className="k-create-aside">
          <section aria-labelledby="f9b-before-title">
            <h2 id="f9b-before-title">作る前に</h2>
            <ul className="k-create-checks">
              {CHECKS.map((c) => (
                <li key={c} data-ok="true">
                  ✓ {c}
                </li>
              ))}
            </ul>
          </section>
        </aside>
      </section>
      <div className="k-create-foot">
        <p>作るとチケットになり、担当者に知らせが届きます</p>
        <div className="k-create-foot-acts">
          <Button variant="outlined">下書きのまま閉じる</Button>
          <Button type="submit">作る</Button>
        </div>
      </div>
    </div>
  );
}
