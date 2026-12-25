"use client";
// v1.0.4 のチケットを作る面の下絵（D2・R2〜R5・R16・K-1434 が運ぶ）。今の作る面（create-ticket.tsx）と同じ並び・同じクラスで、
//   選ぶ欄を KSelect（K-1435）、日付を DateField（K-1436）、知らせる人を人の色の形（K-1437）に替えた物。動く（選ぶと値が替わる）が口は呼ばない。
//   頭：保存の状態は出さない（CreateHead に save を渡さない・K-1470）。［下書き N］は CreateHead の差し込み口 drafts（K-1472・Button outlined sm・
//   data-part="drafts-open"）、一覧の小窓は ul[aria-label="下書きの一覧"]。離れるときの確かめは Confirm の cancelLabel・cancelPrimary（K-1471）
//   題名の欄は K-1460 の Notion の形（.k-create-title の中の input.k-ntitle・縁なし・地は透明・誤りは題名の下の赤い字）（answer=f5333bdd04b5・D-128.219）
import { Plus } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Button, Confirm, DateField, Dialog, KSelect, TextField } from "@/components/k";
import "./create.css";
import { CreateHead } from "@/features/F4/create-ticket/create-head";
import { NotifyPicker } from "@/features/F4/create-ticket/notify-picker";
import "@/features/F4/create-ticket/create-ticket.css";
import "@/features/F4/doc/notion/notion.css";
import { DocEditor, FreeDoc, SpecsItem, SPEC_LINES } from "@/features/F4/doc/views";
import { ItemsTable } from "@/features/F4/items/items-table";
import type { Theme } from "@/lib/theme";
import { Frame } from "../f4/frame";
import {
  CREATE_STAGE_OPTIONS,
  GROUP_OPTIONS,
  KIND_OPTIONS,
  ME,
  MILESTONE_OPTIONS,
  PEOPLE,
  PEOPLE_OPTIONS,
  PRIORITY_OPTIONS,
  TODAY,
} from "./data";

/** 開いた形で描く欄 */
export type CreateOpen = "group" | "kind" | "stage" | "assignee" | "priority" | "milestone" | "start" | "due" | null;

export interface CreateMockProps {
  theme: Theme;
  open?: CreateOpen;
  /** 題名に焦点を置いて開く（R2：書いているときの見え方） */
  focusTitle?: boolean;
  /** 必須を空にして「作る」を押した後 */
  errors?: boolean;
  /** 知らせる人を選んだ形 */
  notified?: boolean;
  /** マイルストーンのマスタに 1 つも無い形（K-1442・answer=64c4dc682019） */
  noMilestones?: boolean;
  /** 頭の［下書き 2］を押して、下書きの一覧の小窓を開いた形（answer=f0f11d744245） */
  draftsOpen?: boolean;
  /** 書きかけのまま左のメニューで別の頁へ移ろうとした（R16 の確かめの小窓） */
  leaving?: boolean;
  /** 開始日と期限（無ければ 今日〜12/04） */
  dates?: { start: string; due: string };
}

/** 下書きの一覧（試験と同じ字と値） */
const DRAFTS = [
  { title: "請求書を送る", at: "12/02 10:42" },
  { title: "題名なし", at: "12/02 08:05" },
] as const;

const CRUMBS = [{ label: "チケット", href: "/tickets" }, { label: "作る" }];

export function CreateMock({
  theme,
  open = null,
  focusTitle = false,
  errors = false,
  notified = false,
  leaving = false,
  draftsOpen = false,
  noMilestones = false,
  dates,
}: CreateMockProps) {
  const [v, setV] = useState({
    group: errors ? null : "eg",
    kind: errors ? null : "タスク",
    title: errors ? "" : "セイコー様へ 12月分の請求書を送る",
    stage: "未着手",
    assignee: (errors ? null : ME.id) as string | null,
    priority: "mid",
    milestone: errors ? null : "ms-1",
    start: errors ? null : (dates?.start ?? TODAY),
    due: errors ? null : (dates?.due ?? "2026-12-04"),
    notify: notified ? ["sato", "yamada-h", "ito2"] : ([] as string[]),
  });
  const set = (patch: Partial<typeof v>) => setV((cur) => ({ ...cur, ...patch }));
  const err = (msg: string): { error?: string } => (errors ? { error: msg } : {});
  const slots: Record<string, ReactNode> = {
    stage: (
      <KSelect
        label="状態"
        name="stage"
        value={v.stage}
        options={CREATE_STAGE_OPTIONS}
        defaultOpen={open === "stage"}
        onChange={(stage) => set({ stage: stage ?? "未着手" })}
      />
    ),
    assignee: (
      <div className="k-f4d-inline">
        <KSelect
          label="担当者"
          name="assignee_member_id"
          required
          searchable
          value={v.assignee}
          options={PEOPLE_OPTIONS}
          defaultOpen={open === "assignee"}
          onChange={(assignee) => set({ assignee })}
          {...err("担当者を選んでください")}
        />
        <Button variant="outlined" size="sm" type="button" onClick={() => set({ assignee: ME.id })}>
          私が担当
        </Button>
      </div>
    ),
    priority: (
      <KSelect
        label="優先度"
        name="priority"
        value={v.priority}
        options={PRIORITY_OPTIONS}
        defaultOpen={open === "priority"}
        onChange={(priority) => set({ priority: priority ?? "mid" })}
      />
    ),
    milestone: (
      <KSelect
        label="マイルストーン"
        name="milestone"
        value={noMilestones ? null : v.milestone}
        options={noMilestones ? [] : MILESTONE_OPTIONS}
        empty="マイルストーンがありません"
        foot={
          <Button variant="ghost" size="sm" type="button" icon={<Plus size={14} />}>
            マイルストーンを作る
          </Button>
        }
        defaultOpen={open === "milestone"}
        onChange={(milestone) => set({ milestone })}
      />
    ),
    start: (
      <DateField
        label="開始日"
        name="start_on"
        value={v.start}
        today={TODAY}
        clearable
        other={v.due ? { ymd: v.due, role: "due" } : null}
        defaultOpen={open === "start"}
        onChange={(start) => set({ start })}
      />
    ),
    due: (
      <DateField
        label="期限"
        name="due_on"
        required
        value={v.due}
        today={TODAY}
        min={TODAY}
        other={v.start ? { ymd: v.start, role: "start" } : null}
        defaultOpen={open === "due"}
        onChange={(due) => set({ due })}
        {...err("期限を入れてください")}
      />
    ),
    specs: <SpecsItem lines={SPEC_LINES} />,
  };
  return (
    <Frame
      theme={theme}
      crumbs={CRUMBS}
      dialog={
        draftsOpen ? (
          <Dialog title="下書き" open onOpenChange={() => undefined}>
            <ul className="k-v104-drafts" aria-label="下書きの一覧">
              {DRAFTS.map((d) => (
                <li key={d.title + d.at} className="k-v104-draft">
                  <span className="k-v104-draft-title">{d.title}</span>
                  <span className="k-v104-draft-at">{d.at}</span>
                  <span className="k-v104-draft-acts">
                    <Button variant="outlined" size="sm">
                      開く
                    </Button>
                    <Button variant="ghost" size="sm">
                      消す
                    </Button>
                  </span>
                </li>
              ))}
            </ul>
          </Dialog>
        ) : leaving ? (
          <Confirm
            open
            onOpenChange={() => undefined}
            onConfirm={() => undefined}
            title="この頁から移りますか"
            description="書いた内容は全て失われます。よろしいですか？"
            confirmLabel="移る（書いた内容を捨てる）"
            cancelLabel="戻って書き続ける"
            cancelPrimary
          />
        ) : undefined
      }
    >
      <div className="k-root">
        <CreateHead
          drafts={
            <Button variant="outlined" size="sm" type="button" data-part="drafts-open" aria-haspopup="dialog">
              下書き 2
            </Button>
          }
          action={
            <>
              <Button variant="outlined" type="button">
                下書きのまま閉じる
              </Button>
              <Button type="button">作る</Button>
            </>
          }
        />
        <section className="k-create-wrap" aria-label="チケットを作る">
          <form className="k-f4d-page" noValidate onSubmit={(e) => e.preventDefault()}>
            <div className="k-f4d-kind-row">
              <div className="k-f4d-kind">
                <KSelect
                  label="グループ"
                  name="scope_id"
                  required
                  value={v.group}
                  options={GROUP_OPTIONS}
                  defaultOpen={open === "group"}
                  onChange={(group) => set({ group })}
                  {...err("グループを選んでください")}
                />
              </div>
              <div className="k-f4d-kind">
                <KSelect
                  label="種別"
                  name="kind_id"
                  required
                  value={v.kind}
                  options={KIND_OPTIONS}
                  defaultOpen={open === "kind"}
                  onChange={(kind) => set({ kind })}
                  {...err("種別を選んでください")}
                />
              </div>
            </div>
            <div className="k-create-title">
              <TextField
                label="題名"
                name="title"
                required
                className="k-ntitle"
                placeholder="題名"
                autoFocus={focusTitle}
                value={v.title}
                onChange={(e) => set({ title: e.target.value })}
                {...err("題名を入れてください")}
              />
            </div>
            <section className="k-f4d-box" aria-label="本文">
              <DocEditor note="Markdown を貼ると変換します">
                <div className="k-f4d-big">
                  <FreeDoc />
                </div>
              </DocEditor>
              <ItemsTable mode="create" fields={[]} values={{}} onChange={() => undefined} slots={slots} />
            </section>
            <NotifyPicker
              people={PEOPLE.map((p) => ({ id: p.id, display_name: p.name }))}
              chosen={v.notify}
              onChange={(notify) => set({ notify })}
            />
          </form>
        </section>
      </div>
    </Frame>
  );
}
