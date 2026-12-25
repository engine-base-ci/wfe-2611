// 色のタグの下絵の描き手（K-1620・K-1622）：本番の部品（ColorTag・ColorFace）に色の鍵つきの見え方（ColorLook）と見本の値を渡すだけ（口は呼ばない）。
//   色は契約の鍵（COLOR_KEYS）だけで渡す。例の会社（下絵 5）：状態「未着手」＝浅葱・「作業中」＝藍・「確認中」＝桃、種別「請求」＝茶
import { COLOR_KEYS, COLOR_NAMES } from "@kaname/contracts";
import type { ReactNode } from "react";
import { ColorFace, ColorTag, type ColorLook } from "@/components/k";
import { K1626View } from "./k1626";
import { isK1623, K1623View } from "./k1623";
import { SettingsSample } from "./settings-samples";
import { ViewsSample } from "./views-samples";

const LOOKS: readonly { title: string; looks: readonly ColorLook[] }[] = [
  {
    title: "状態（丸）",
    looks: [
      { kind: "stage", name: "未着手", color: "teal-light" },
      { kind: "stage", name: "作業中", color: "indigo" },
      { kind: "stage", name: "確認中", color: "pink" },
      { kind: "stage", name: "完了", color: "green" },
    ],
  },
  {
    title: "種別（丸）",
    looks: [
      { kind: "kind", name: "タスク", color: "teal" },
      { kind: "kind", name: "請求", color: "brown" },
    ],
  },
  {
    title: "優先度（向きの矢印）",
    looks: [
      { kind: "priority", name: "最優先", color: "red", dir: "up2" },
      { kind: "priority", name: "高", color: "orange", dir: "up" },
      { kind: "priority", name: "中", color: "amber", dir: "flat" },
      { kind: "priority", name: "低", color: "gray", dir: "down" },
    ],
  },
  { title: "マイルストーン（旗）", looks: [{ kind: "milestone", name: "v1.0.7 公開", color: "indigo" }] },
  { title: "グループ（丸）", looks: [{ kind: "group", name: "営業", color: "sage" }] },
  {
    title: "追加項目の選択肢（丸）",
    looks: [
      { kind: "option", name: "社内", color: "blue" },
      { kind: "option", name: "お客様", color: "plum" },
    ],
  },
  {
    title: "長い名前（1 行で切る）",
    looks: [{ kind: "stage", name: "お客様の確認を待っています（先方の締めの 3 営業日前まで）", color: "lavender" }],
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

function Palette() {
  return (
    <Frame title="選べる色（16）">
      <ul>
        {COLOR_KEYS.map((key) => (
          <li key={key}>
            <ColorTag color={key}>{COLOR_NAMES[key]}</ColorTag>{" "}
            <ColorTag color={key} size="sm">
              {COLOR_NAMES[key]}
            </ColorTag>{" "}
            <code>{key}</code>
          </li>
        ))}
      </ul>
    </Frame>
  );
}

function Shapes() {
  return (
    <Frame title="色のタグの形">
      {LOOKS.map((group) => (
        <section key={group.title} aria-label={group.title}>
          <h2>{group.title}</h2>
          <ul>
            {group.looks.map((look) => (
              <li key={`${look.kind}-${look.name}`}>
                <ColorFace look={look} /> <ColorFace look={look} size="sm" />
              </li>
            ))}
          </ul>
        </section>
      ))}
    </Frame>
  );
}

/** カレンダー・概要・ガントの状態（views-samples.tsx・K-1624） */
const VIEW_IDS = new Set(["v1061-colors-gantt", "v1061-colors-calendar", "v1061-colors-overview"]);

/** マイルストーン・選択肢・グループの色（K-1626・動く部品なのでブラウザ側のファイル） */
const MORE_IDS = new Set(["v1061-colors-pick-more", "v1061-colors-more"]);
/** 設定の色の選びと一覧の状態（settings-samples.tsx・K-1625） */
const SETTING_IDS = new Set(["v1061-colors-pick", "v1061-colors-settings"]);

export function MockView({ id }: { id: string }) {
  if (id === "v1061-colors-palette") return <Palette />;
  if (id === "v1061-colors-tag") return <Shapes />;
  if (isK1623(id)) return <K1623View id={id} />;
  if (MORE_IDS.has(id)) return <K1626View id={id} />;
  if (VIEW_IDS.has(id)) return <ViewsSample id={id} />;
  if (SETTING_IDS.has(id)) return <SettingsSample id={id} />;
  return <p>この状態はまだありません：{id}</p>;
}
