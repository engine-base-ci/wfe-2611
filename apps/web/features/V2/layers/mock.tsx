import type { V2Screen } from "@/features/V2/types";
import { LAYERS, LAYER_ROWS, NEW_GROUP, ORDER } from "./sample";
import { LayersNoAccessView, LayersView } from "./views";

export const SCREEN: V2Screen = {
  id: "layers",
  frame: "work",
  crumbs: [{ label: "ワークスペースの管理" }, { label: "メンバー", href: "/members" }],
  states: [
    {
      key: "default",
      label: "「＋ グループ」を押した：グループを足す小窓（名前・短い名前・層・マネージャー・メンバー・色）",
      render: () => <LayersView {...LAYERS} dialog={{ kind: "add", values: NEW_GROUP }} />,
    },
    {
      key: "add-error",
      label: "足す小窓：名前が空・短い名前がもう使われている",
      render: () => (
        <LayersView
          {...LAYERS}
          dialog={{
            kind: "add",
            values: { ...NEW_GROUP, name: "", code: "EG", members: [] },
            errors: { name: "名前を入れてください", code: "この短い名前は、もう使われています" },
          }}
        />
      ),
    },
    {
      key: "layer-add",
      label: "足す小窓：層 ▾ から新しい層「カスタマー」を足す",
      render: () => <LayersView {...LAYERS} dialog={{ kind: "add", values: NEW_GROUP, newLayer: "カスタマー" }} />,
    },
    {
      key: "edit",
      label: "グループの見出しの「直す」：名前・マネージャー・色を直す小窓（短い名前は変えられない）",
      render: () => (
        <LayersView
          {...LAYERS}
          dialog={{ kind: "edit", memberCount: 4, values: { ...NEW_GROUP, name: "営業", code: "EG", members: [] } }}
        />
      ),
    },
    {
      key: "order",
      label: "「並びを替える」：グループを上へ・下へ動かす小窓",
      render: () => <LayersView {...LAYERS} dialog={{ kind: "order", rows: ORDER }} />,
    },
    {
      key: "layers",
      label: "層 ▾ の「層の名前と並びを直す」：層の名前・並び・層を足す小窓",
      render: () => <LayersView {...LAYERS} dialog={{ kind: "layers", rows: LAYER_ROWS }} />,
    },
    {
      key: "closed",
      label: "小窓を閉じた形：メンバーの画面（入口の［＋ グループ］［並びを替える］・見出しの「直す」）",
      render: () => <LayersView {...LAYERS} />,
    },
    {
      key: "no-access",
      label: "メンバー・閲覧のみの人が道を直に開いた：見られない",
      render: () => <LayersNoAccessView />,
    },
  ],
};
