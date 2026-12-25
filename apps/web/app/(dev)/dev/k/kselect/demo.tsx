"use client";
// 選ぶ欄 KSelect の見本の中身（K-1435・D-128.191）。状態を持つので client。部品は components/k の入口から読む。
//   どの見本も、選んだ値を [data-value] の出力に出す（試験が onChange の結果を読む）。口は呼ばない
import { useState } from "react";
import { KSelect, Select, colorOf, type KOption } from "@/components/k";
import { SAMPLE_PRIORITIES, sampleKind, sampleStage } from "@/features/F4/ticket-list/sample-masters";
import "./demo.css";

const STAGES: readonly KOption[] = [
  { value: "todo", label: "未着手", look: { kind: "stage", name: "未着手", color: colorOf(sampleStage("未着手")) } },
  { value: "doing", label: "作業中", look: { kind: "stage", name: "作業中", color: colorOf(sampleStage("作業中")) } },
  { value: "review", label: "確認中", look: { kind: "stage", name: "確認中", color: colorOf(sampleStage("確認中")) } },
  { value: "done", label: "完了", look: { kind: "stage", name: "完了", color: colorOf(sampleStage("完了")) } },
  {
    value: "hold",
    label: "保留",
    look: { kind: "stage", name: "保留", color: colorOf(sampleStage("保留")) },
    disabled: true,
  },
];
const KINDS: readonly KOption[] = [
  { value: "task", label: "タスク", look: { kind: "kind", name: "タスク", color: colorOf(sampleKind("タスク")) } },
  { value: "qa", label: "QA", look: { kind: "kind", name: "QA", color: colorOf(sampleKind("QA")) } },
  { value: "issue", label: "課題", look: { kind: "kind", name: "課題", color: colorOf(sampleKind("課題")) } },
  { value: "meeting", label: "会議", look: { kind: "kind", name: "会議", color: colorOf(sampleKind("会議")) } },
];
const person = (id: string, name: string): KOption => ({ value: id, label: name, look: { kind: "person", id, name } });
const PEOPLE: readonly KOption[] = [
  person("u-takamoto", "高本 聖斗"),
  person("u-sato", "佐藤 花子"),
  person("u-suzuki", "鈴木 一郎"),
  person("u-tanaka", "田中 美咲"),
  person("u-kaname", "Ｋａｎａｍｅ 太郎"),
  person("u-bot", "AI Bot"),
];
const ROLES: readonly KOption[] = ["管理者", "マネージャー", "メンバー", "閲覧のみ"].map((n) => ({
  value: n,
  label: n,
  look: { kind: "role", name: n },
}));
const PRIORITIES: readonly KOption[] = SAMPLE_PRIORITIES.map((p) => ({
  value: p.key,
  label: p.name,
  look: { kind: "priority", name: p.name, color: colorOf(p), dir: p.dir },
}));
const MILESTONES: readonly KOption[] = [
  {
    value: "m1",
    label: "12 月の締め",
    look: { kind: "milestone", name: "12 月の締め", color: "indigo", due: "12/25" },
  },
];
const AI_LEFT: readonly KOption[] = [
  { value: "any", label: "どちらも", look: { kind: "plain", name: "どちらも" } },
  { value: "yes", label: "任せている", look: { kind: "plain", name: "任せている" } },
  { value: "no", label: "任せていない", look: { kind: "plain", name: "任せていない" } },
];
const SORTS = [
  { value: "updated", label: "更新が新しい順" },
  { value: "due", label: "期限の近い順" },
  { value: "made", label: "作った順" },
  { value: "old", label: "前の並べ方", disabled: true },
];

function Out({ name, value }: { name: string; value: string | readonly string[] | null }) {
  const v = value === null ? "" : typeof value === "string" ? value : value.join(",");
  return (
    <output className="k-desc" data-value={name}>
      {v === "" ? "（なし）" : v}
    </output>
  );
}

export function KSelectDemo() {
  const [stage, setStage] = useState<string | null>(null);
  const [kinds, setKinds] = useState<string[]>(["task", "qa", "issue"]);
  const [people, setPeople] = useState<string[]>(["u-sato", "u-suzuki"]);
  const [one, setOne] = useState<string | null>(null);
  const [ai, setAi] = useState<string | null>("any");
  const [role, setRole] = useState<string | null>("メンバー");
  const [prio, setPrio] = useState<string | null>(null);
  const [edge, setEdge] = useState<string | null>(null);
  const [sort, setSort] = useState<string | null>("updated");
  return (
    <main className="k-root k-page" aria-labelledby="k1435-title">
      <h1 id="k1435-title">選ぶ欄（K-1435）</h1>
      <section aria-labelledby="k1435-one" data-sample="single">
        <h2 id="k1435-one">1 つを選ぶ</h2>
        <KSelect label="状態" name="stage" options={STAGES} value={stage} onChange={setStage} />
        <Out name="stage" value={stage} />
      </section>
      <section aria-labelledby="k1435-many" data-sample="multiple">
        <h2 id="k1435-many">いくつも選ぶ</h2>
        <KSelect label="種別" name="kind" size="bar" multiple options={KINDS} value={kinds} onChange={setKinds} />
        <Out name="kind" value={kinds} />
        <KSelect
          label="担当者"
          name="assignee"
          size="bar"
          multiple
          searchable
          options={PEOPLE}
          value={people}
          onChange={setPeople}
        />
        <Out name="assignee" value={people} />
        <KSelect label="AI に任せている" name="ai" size="bar" options={AI_LEFT} value={ai} onChange={setAi} />
      </section>
      <section aria-labelledby="k1435-search" data-sample="searchable">
        <h2 id="k1435-search">名前で探して 1 人を選ぶ</h2>
        <KSelect label="依頼する人" name="requester" searchable options={PEOPLE} value={one} onChange={setOne} />
        <Out name="requester" value={one} />
      </section>
      <section aria-labelledby="k1435-states" data-sample="states">
        <h2 id="k1435-states">押せない・誤り・表の行の中</h2>
        <KSelect label="マイルストーン" name="milestone" options={MILESTONES} value="m1" disabled />
        <KSelect
          label="空のマイルストーン"
          name="milestone_empty"
          options={[]}
          value={null}
          empty="まだマイルストーンがありません"
        />
        <KSelect label="空の欄" name="plain_empty" options={[]} value={null} />
        <KSelect
          label="在るマイルストーン"
          name="milestone_some"
          options={MILESTONES}
          value={null}
          empty="まだマイルストーンがありません"
        />
        <KSelect
          label="優先度"
          name="priority"
          required
          options={PRIORITIES}
          value={prio}
          onChange={setPrio}
          error={prio ? null : "優先度を選んでください"}
        />
        <KSelect
          label="佐藤 花子の役割"
          name="role"
          size="row"
          labelHidden
          options={ROLES}
          value={role}
          onChange={setRole}
        />
        <Out name="role" value={role} />
      </section>
      <section aria-labelledby="k1435-edge" data-sample="edge" className="k-kselect-demo-edge">
        <h2 id="k1435-edge" className="k-kselect-sr">
          画面の右端の選ぶ欄
        </h2>
        <KSelect label="右端" name="edge" size="row" options={KINDS} value={edge} onChange={setEdge} />
      </section>
      <section aria-labelledby="k1441-old" data-sample="select">
        <h2 id="k1441-old">前の Select（K-1441）</h2>
        <Select label="並べ方" name="sort" value={sort} onValueChange={setSort} options={SORTS} />
        <Out name="sort" value={sort} />
        <Select
          label="種類"
          name="old-kind"
          defaultValue="issue"
          description="あとで直せます"
          options={KINDS.map((k) => ({ value: k.value, label: k.label }))}
        />
        <Select
          label="押せない種類"
          name="old-off"
          defaultValue="task"
          disabled
          options={[{ value: "task", label: "タスク" }]}
        />
        <Select
          label="誤りのある種類"
          name="old-err"
          options={[{ value: "task", label: "タスク" }]}
          error="種類を選んでください"
        />
      </section>
    </main>
  );
}
