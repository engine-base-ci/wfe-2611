import type { V2Screen } from "@/features/V2/types";
import { DRAFT_EDIT, DRAFT_ERROR, DRAFT_NEW, DRAFT_SIMILAR } from "./sample";
import { RULES, RULES_EMPTY, RULES_MANAGER, RULES_MEMBER } from "./sample";
import { RulesView } from "./views";

export const SCREEN: V2Screen = {
  id: "rules",
  frame: "work",
  crumbs: [{ label: "AI", href: "/ai" }, { label: "ルール" }],
  states: [
    { key: "default", label: "管理者が見た形：会社の置き場（直せる）", render: () => <RulesView {...RULES} /> },
    {
      key: "group",
      label: "管理者が見た形：グループの置き場（入っている営業・直すのはマネージャー）",
      render: () => <RulesView {...RULES} tab="group" />,
    },
    { key: "mine", label: "自分の置き場（高本AI だけに効く）", render: () => <RulesView {...RULES} tab="mine" /> },
    {
      key: "write",
      label: "「＋ ルールを書く」を押した：置き場を選んで 1 行で書く小窓",
      render: () => <RulesView {...RULES} draft={DRAFT_NEW} />,
    },
    {
      key: "write-error",
      label: "書く小窓：ルールが空のまま保存した",
      render: () => <RulesView {...RULES} draft={DRAFT_ERROR} />,
    },
    {
      key: "edit",
      label: "行の「直す」を押した：ルールを直す小窓（置き場は変えられない）",
      render: () => <RulesView {...RULES} draft={DRAFT_EDIT} />,
    },
    {
      key: "manager",
      label: "マネージャーが見た形：自分のグループ（営業・受託開発）を直せる",
      render: () => <RulesView {...RULES_MANAGER} />,
    },
    {
      key: "write-similar",
      label: "マネージャーの書く小窓：よく似たルールがもう在る",
      render: () => <RulesView {...RULES_MANAGER} draft={DRAFT_SIMILAR} />,
    },
    { key: "member", label: "メンバーが見た形：会社は読むだけ", render: () => <RulesView {...RULES_MEMBER} /> },
    {
      key: "member-mine",
      label: "メンバーが見た形：自分の置き場だけ直せる",
      render: () => <RulesView {...RULES_MEMBER} tab="mine" />,
    },
    { key: "empty", label: "ルールが 0 件", render: () => <RulesView {...RULES_EMPTY} /> },
    { key: "error", label: "読み込めなかった", render: () => <RulesView {...RULES} failed /> },
  ],
};
