// 色のタグの下絵の描き手（K-1620・K-1622）：本番の部品（ColorTag）に見本の値を渡すだけ（口は呼ばない）。
//   色は契約の鍵（COLOR_KEYS）だけで渡す。例の会社（下絵 5）：状態「未着手」＝浅葱・「作業中」＝藍・「確認中」＝桃、種別「請求」＝茶
import { COLOR_KEYS, COLOR_NAMES } from "@kaname/contracts";
import type { ReactNode } from "react";
import { ColorTag, type ColorKey, type ColorTagMark } from "@/components/k";

/** 見本の 1 行：名前・色の鍵・左の印（無ければ丸） */
interface Sample {
  name: string;
  color: ColorKey;
  mark?: ColorTagMark;
}

const LOOKS: readonly { title: string; looks: readonly Sample[] }[] = [
  {
    title: "状態（丸）",
    looks: [
      { name: "未着手", color: "teal-light" },
      { name: "作業中", color: "indigo" },
      { name: "確認中", color: "pink" },
      { name: "完了", color: "green" },
    ],
  },
  {
    title: "種別（丸）",
    looks: [
      { name: "タスク", color: "teal" },
      { name: "請求", color: "brown" },
    ],
  },
  {
    title: "優先度（向きの矢印）",
    looks: [
      { name: "最優先", color: "red", mark: "up2" },
      { name: "高", color: "orange", mark: "up" },
      { name: "中", color: "amber", mark: "flat" },
      { name: "低", color: "gray", mark: "down" },
    ],
  },
  { title: "マイルストーン（旗）", looks: [{ name: "v1.0.7 公開", color: "indigo", mark: "flag" }] },
  { title: "グループ（丸）", looks: [{ name: "営業", color: "sage" }] },
  {
    title: "追加項目の選択肢（丸）",
    looks: [
      { name: "社内", color: "blue" },
      { name: "お客様", color: "plum" },
    ],
  },
  {
    title: "長い名前（1 行で切る）",
    looks: [{ name: "お客様の確認を待っています（先方の締めの 3 営業日前まで）", color: "lavender" }],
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
              <li key={look.name}>
                <ColorTag color={look.color} mark={look.mark ?? "dot"}>
                  {look.name}
                </ColorTag>{" "}
                <ColorTag color={look.color} mark={look.mark ?? "dot"} size="sm">
                  {look.name}
                </ColorTag>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </Frame>
  );
}

export function MockView({ id }: { id: string }) {
  if (id === "v1061-colors-palette") return <Palette />;
  if (id === "v1061-colors-tag") return <Shapes />;
  return <p>この状態はまだありません：{id}</p>;
}
