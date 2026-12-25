"use client";
// マイルストーン・追加項目の選択肢・グループの色の下絵（K-1626・D-192.13・下絵 ticket-colors の 7〜9）。本番の部品（ColorPick・Face・ColorTag・GroupMark）に見本の値を渡すだけ（口は呼ばない）。
//   色は colorOf(口の答えの参照) だけで決まる。マイルストーンの既定は藍・選択肢の既定は灰。グループの印はタグでなく、今の四角のまま色だけ 16 色になる
import type { ReactNode } from "react";
import { ColorPick, ColorTag, Face, GroupMark, colorOf, type ColorLook } from "@/components/k";
import "@/features/F4/ticket-list/ticket-list.css";

const PICKS: readonly { title: string; look: ColorLook }[] = [
  { title: "マイルストーンの色", look: { kind: "milestone", name: "12 月の締め", color: "indigo" } },
  { title: "選択肢の色", look: { kind: "option", name: "社内", color: "gray" } },
  { title: "グループの色", look: { kind: "group", name: "営業", color: "teal" } },
];
const MILESTONES = [
  { name: "12 月の締め", due: "12/25", color_key: "indigo" },
  { name: "保守契約の更新", due: "01/15", color_key: "sage" },
  { name: "新年度の準備", due: "03/31", color_key: "pink" },
] as const;
const FIELDS = [
  { name: "契約の形", values: [{ name: "保守", color_key: "blue" }] },
  {
    name: "関わる部署",
    values: [
      { name: "経理", color_key: "orange" },
      { name: "営業", color_key: "teal-light" },
      { name: "色を選んでいない選択肢", color_key: null },
    ],
  },
] as const;
const GROUPS = [
  { code: "EG", name: "営業", color_key: "violet" },
  { code: "JD", name: "受託開発", color_key: "brown" },
  { code: "経", name: "経理（色を選んでいない）", color_key: null },
] as const;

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
    <Frame title="マイルストーン・選択肢・グループの色の選び">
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

function Shown() {
  return (
    <Frame title="マイルストーン・選択肢・グループの色が出る所">
      <section aria-label="マイルストーン">
        <h2>マイルストーン</h2>
        <ul>
          {MILESTONES.map((m) => (
            <li key={m.name}>
              <Face look={{ kind: "milestone", name: m.name, color: colorOf(m), due: m.due }} />
            </li>
          ))}
        </ul>
      </section>
      <section aria-label="追加項目の値">
        <h2>追加項目の値</h2>
        <ul>
          {FIELDS.map((f) => (
            <li key={f.name}>
              <span>{f.name}</span>{" "}
              {f.values.map((v) => (
                <ColorTag key={v.name} color={colorOf(v)}>
                  {v.name}
                </ColorTag>
              ))}
            </li>
          ))}
        </ul>
      </section>
      <section aria-label="グループの印">
        <h2>グループの印</h2>
        <ul>
          {GROUPS.map((g) => (
            <li key={g.code} className="k-list-head-row">
              <GroupMark color={colorOf(g)} className="k-list-scope-mark">
                {g.code}
              </GroupMark>
              <span>{g.name}</span>
            </li>
          ))}
        </ul>
      </section>
    </Frame>
  );
}

const VIEWS: Readonly<Record<string, () => ReactNode>> = {
  "v1061-colors-pick-more": Picks,
  "v1061-colors-more": Shown,
};
export const isK1626 = (id: string): boolean => Object.hasOwn(VIEWS, id);

/** K-1626 の状態だけを描く */
export function K1626View({ id }: { id: string }) {
  const View = VIEWS[id];
  return View ? <View /> : null;
}
