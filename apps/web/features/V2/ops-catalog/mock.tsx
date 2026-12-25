import type { V2Screen } from "@/features/V2/types";
import { OPS_CATALOG, OPS_CATALOG_EMPTY, OPS_CATALOG_RELEASE } from "./sample";
import { OpsCatalogView } from "./views";

export const SCREEN: V2Screen = {
  id: "ops-catalog",
  frame: "ops",
  crumbs: [{ label: "配るもの" }],
  states: [
    {
      key: "default",
      label: "AI社員：4 体（版・配るプランの印・使っているワークスペースの数）",
      render: () => <OpsCatalogView {...OPS_CATALOG} />,
    },
    {
      key: "duties",
      label: "担当業務：4 行",
      render: () => <OpsCatalogView {...OPS_CATALOG} tab="duties" />,
    },
    {
      key: "rules",
      label: "ルール：5 行（固定の鍵・サービス台帳で変える 1 行）",
      render: () => <OpsCatalogView {...OPS_CATALOG} tab="rules" />,
    },
    {
      key: "templates",
      label: "テンプレ：3 行",
      render: () => <OpsCatalogView {...OPS_CATALOG} tab="templates" />,
    },
    {
      key: "skills",
      label: "目標スキル：3 行",
      render: () => <OpsCatalogView {...OPS_CATALOG} tab="skills" />,
    },
    {
      key: "plans",
      label: "プランの定義：3 つ（値段・上限・配るもの。変えるのは「プランを変える案を作る」から）",
      render: () => <OpsCatalogView {...OPS_CATALOG} tab="plans" />,
    },
    {
      key: "release",
      label: "版を出す確かめの小窓（営業社員 v6 → v7・効く先 41 か所）",
      render: () => <OpsCatalogView {...OPS_CATALOG_RELEASE} />,
    },
    {
      key: "empty",
      label: "まだ何も配っていない（AI社員が 0 体）",
      render: () => <OpsCatalogView {...OPS_CATALOG_EMPTY} />,
    },
    {
      key: "empty-duties",
      label: "まだ何も配っていない（担当業務が 0 件）",
      render: () => <OpsCatalogView {...OPS_CATALOG_EMPTY} tab="duties" />,
    },
  ],
};
