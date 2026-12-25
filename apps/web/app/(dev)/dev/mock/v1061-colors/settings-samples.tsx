"use client";
// 設定の色の選びと一覧のタグの下絵（K-1625・D-192.13・下絵 ticket-colors の 3 と 5）。本番の部品（ColorPick・設定の StagesPanel・PrioritiesPanel）に見本の値を渡すだけ（口は呼ばない）。
//   色の選び：契約の COLOR_KEYS（16）を色相の順に並べ、PC は 1 行 8 つの 2 段・狭い幅は折り返す。下に、選んだ色の見え方（使う物と同じ形のタグ）を出す
import type { ReactNode } from "react";
import { ColorFace, ColorPick, type ColorLook } from "@/components/k";
import { PrioritiesPanel, type PriorityRow } from "@/features/F9/settings/priority-panel";
import { StagesPanel, type StageRow } from "@/features/F9/settings/views";

const PICKS: readonly { title: string; look: ColorLook }[] = [
  { title: "状態の色", look: { kind: "stage", name: "確認中", color: "pink" } },
  { title: "種別の色", look: { kind: "kind", name: "請求", color: "brown" } },
  { title: "優先度の色", look: { kind: "priority", name: "高", color: "red", dir: "up" } },
];
const STAGES: readonly StageRow[] = [
  { id: "s-todo", name: "未着手", tone: "teal-light", locked: "始めの状態なので消せません" },
  { id: "s-doing", name: "作業中", tone: "indigo" },
  { id: "s-check", name: "確認中", tone: "pink" },
  { id: "s-done", name: "完了", tone: "green", locked: "終わりの状態なので消せません" },
];
const KINDS: readonly ColorLook[] = [
  { kind: "kind", name: "タスク", color: "teal" },
  { kind: "kind", name: "請求", color: "brown" },
];
const PRIORITIES: readonly PriorityRow[] = [
  { id: "p-high", name: "高", tone: "red", dir: "up", reasonRequired: true, used: 8 },
  { id: "p-mid", name: "中", tone: "amber", dir: "flat", reasonRequired: false, isDefault: true, used: 41 },
  { id: "p-low", name: "低", tone: "gray", dir: "down", reasonRequired: false, used: 12 },
];

function Frame({ title, children }: { title: string; children: ReactNode }) {
  return (
    <main className="k-root k-page" aria-labelledby="mock-v1061-colors-state">
      <header className="k-page-head">
        <h1 id="mock-v1061-colors-state">{title}</h1>
      </header>
      {children}
    </main>
  );
}

function Picks() {
  return (
    <Frame title="設定の色の選び">
      <div className="k-f9s-stack">
        {PICKS.map((p) => (
          <ColorPick
            key={p.title}
            legend={p.title}
            name={`mock_${p.look.kind}_tone`}
            value={p.look.color}
            lookOf={(color) => ({ ...p.look, color })}
          />
        ))}
      </div>
    </Frame>
  );
}

function Lists() {
  return (
    <Frame title="設定の一覧のタグ">
      <section aria-label="状態">
        <h2>状態</h2>
        <StagesPanel stages={STAGES} editing="" />
      </section>
      <section aria-label="種別">
        <h2>種別</h2>
        <ul className="k-f9s-list">
          {KINDS.map((look) => (
            <li key={look.name} className="k-f9s-item">
              <ColorFace look={look} />
            </li>
          ))}
        </ul>
      </section>
      <section aria-label="優先度">
        <h2>優先度</h2>
        <PrioritiesPanel rows={PRIORITIES} />
      </section>
    </Frame>
  );
}

/** K-1625 の状態だけを描く。ほかの id は null（render.tsx が続きを見る） */
export function SettingsSample({ id }: { id: string }) {
  if (id === "v1061-colors-pick") return <Picks />;
  if (id === "v1061-colors-settings") return <Lists />;
  return null;
}
