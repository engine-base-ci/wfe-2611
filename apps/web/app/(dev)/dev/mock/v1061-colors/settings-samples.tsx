// 設定の色の選びと一覧のタグの下絵（K-1625・D-192.13・下絵 ticket-colors の 3 と 5）。本番の部品（ColorFace・ColorTag）に見本の値を渡すだけ（口は呼ばない）。
//   色の選び：契約の COLOR_KEYS（16）を色相の順に並べ、PC は 1 行 8 つの 2 段・狭い幅は折り返す。下に、選んだ色の見え方（使う物と同じ形のタグ）を出す
import { COLOR_KEYS, COLOR_NAMES } from "@kaname/contracts";
import type { ReactNode } from "react";
import { ColorFace, ColorTag, type ColorLook } from "@/components/k";

const PICKS: readonly { title: string; look: ColorLook }[] = [
  { title: "状態の色", look: { kind: "stage", name: "確認中", color: "pink" } },
  { title: "種別の色", look: { kind: "kind", name: "請求", color: "brown" } },
  { title: "優先度の色", look: { kind: "priority", name: "高", color: "red", dir: "up" } },
];
const ROWS: readonly { title: string; looks: readonly ColorLook[] }[] = [
  {
    title: "状態",
    looks: [
      { kind: "stage", name: "未着手", color: "teal-light" },
      { kind: "stage", name: "作業中", color: "indigo" },
      { kind: "stage", name: "確認中", color: "pink" },
      { kind: "stage", name: "完了", color: "green" },
    ],
  },
  {
    title: "種別",
    looks: [
      { kind: "kind", name: "タスク", color: "teal" },
      { kind: "kind", name: "請求", color: "brown" },
    ],
  },
  {
    title: "優先度",
    looks: [
      { kind: "priority", name: "高", color: "red", dir: "up" },
      { kind: "priority", name: "中", color: "amber", dir: "flat" },
      { kind: "priority", name: "低", color: "gray", dir: "down" },
    ],
  },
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
      {PICKS.map((p) => (
        <section key={p.title} aria-label={p.title}>
          <h2>{p.title}</h2>
          <p>
            {COLOR_KEYS.map((key) => (
              <ColorTag key={key} color={key}>
                {COLOR_NAMES[key]}
              </ColorTag>
            ))}
          </p>
          <p>
            見え方 <ColorFace look={p.look} /> {COLOR_NAMES[p.look.color]}
          </p>
        </section>
      ))}
    </Frame>
  );
}

function Lists() {
  return (
    <Frame title="設定の一覧のタグ">
      {ROWS.map((g) => (
        <section key={g.title} aria-label={g.title}>
          <h2>{g.title}</h2>
          <ul>
            {g.looks.map((look) => (
              <li key={look.name}>
                <ColorFace look={look} />
              </li>
            ))}
          </ul>
        </section>
      ))}
    </Frame>
  );
}

/** K-1625 の状態だけを描く。ほかの id は null（render.tsx が続きを見る） */
export function SettingsSample({ id }: { id: string }) {
  if (id === "v1061-colors-pick") return <Picks />;
  if (id === "v1061-colors-settings") return <Lists />;
  return null;
}
