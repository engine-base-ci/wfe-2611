"use client";
// v1.0.4 の下絵（代表の要望 R1「どの検索の欄でも」・調べ search-inventory.md §2 の 2 と §4 の #8）。部品先行（design-system §8）：本番の部品だけを並べる。
//   画面の中で名前を絞る字のそろえは共通の lib/fold-for-search（K-1407・サーバーの app.search_norm と同じ規則・空白は除いて比べる）。
//   v104-fold-group：グループを足す小窓の「＋ 名前で探す」に半角カナで打っても候補が出る（候補は入れ物 use-group-add が作るので、ここでは決めた 1 人を渡す）。
//   v104-fold-pick：担当者を選ぶ小窓に空白なしで打っても 1 行（本番の部品 PickDialog が自分で絞る）。
//   1 つの id ＝ 1 つの状態。状態の並びは { id, screen, label, ticket, leaf } の順と引用符を崩さない（機械が読む）
import { WS_CRUMB } from "@/components/k/crumb-parents";
import type { ReactNode } from "react";
import { Shell, Toaster, type Crumb, type ShellProps } from "@/components/k";
import { PickDialog, type PickMember } from "@/features/F8/handover/views";
import { GroupDialog, type GroupFormValues, type GroupPerson } from "@/features/F10/members/group-dialogs";
import { GROUPS, NOOP } from "@/features/F7/saved/sample";
import type { Theme } from "@/lib/theme";

export interface MockEntry {
  id: string;
  screen: "members" | "tickets";
  label: string;
  ticket: string;
  leaf: string;
}

// prettier-ignore
export const MOCKS: readonly MockEntry[] = [
  { id: "v104-fold-group", screen: "members", label: "グループを足す：「＋ 名前で探す」に半角カナ（ﾜﾀﾅﾍﾞ）で打っても候補（ワタナベ ケン）が出る", ticket: "K-1408", leaf: "K-1408" },
  { id: "v104-fold-pick", screen: "tickets", label: "担当者を選ぶ：空白なし（鈴木一郎）で打っても鈴木 一郎の 1 行", ticket: "K-1408", leaf: "K-1408" },
];

function Frame({
  theme,
  screen,
  crumbs,
  title,
  dialog,
}: {
  theme: Theme;
  screen: ShellProps["screen"];
  crumbs: Crumb[];
  title: string;
  dialog: ReactNode;
}) {
  return (
    <Toaster>
      <Shell
        role="R1"
        screen={screen}
        crumbs={crumbs}
        workspace={{ name: "ENGINE BASE", initial: "E" }}
        member={{ name: "高本", initial: "高" }}
        groups={GROUPS}
        badges={{ approvals: 2 }}
        bridgeConnected
        theme={theme}
      >
        <section className="k-root k-page" aria-labelledby="mock-fold-title">
          <header className="k-page-head">
            <h1 id="mock-fold-title">{title}</h1>
          </header>
        </section>
      </Shell>
      {dialog}
    </Toaster>
  );
}

const PEOPLE: readonly GroupPerson[] = [
  { id: "p1", name: "佐藤 花子" },
  { id: "p2", name: "鈴木 一郎" },
  { id: "p3", name: "Anne-Marie 佐々木" },
  { id: "p4", name: "ワタナベ ケン" },
];
const FORM: GroupFormValues = {
  name: "カスタマーサポート",
  code: "CS",
  layer: "営業",
  manager: "p1",
  members: [],
  query: "ﾜﾀﾅﾍﾞ",
  tone: "teal",
};
const MEMBERS: readonly PickMember[] = [
  {
    id: "m1",
    name: "高本 聖斗",
    sub: "営業",
    week: 7,
    email: "takamoto@engine-base.example",
    self: true,
    current: true,
  },
  { id: "m2", name: "鈴木 一郎", sub: "営業", week: 4, email: "suzuki@engine-base.example" },
  { id: "m3", name: "佐藤 花子", sub: "営業 マネージャー", week: 9, email: "sato@engine-base.example" },
];

export function MockView({ id, theme }: { id: string; theme: Theme }) {
  switch (id) {
    case "v104-fold-group":
      return (
        <Frame
          theme={theme}
          screen="members"
          crumbs={[WS_CRUMB, { label: "メンバー" }]}
          title="メンバー"
          dialog={
            <GroupDialog
              mode="add"
              open
              values={FORM}
              people={PEOPLE}
              candidates={PEOPLE.filter((p) => p.id === "p4")}
              onQuery={NOOP}
            />
          }
        />
      );
    case "v104-fold-pick":
      return (
        <Frame
          theme={theme}
          screen="tickets"
          crumbs={[{ label: "チケット", href: "/tickets" }, { label: "EG-102" }]}
          title="見積もりの返事"
          dialog={
            <PickDialog
              open
              members={MEMBERS}
              query="鈴木一郎"
              intro="選んだ人に「引き継いでもらう」を頼みます。相手が受けるまで担当者はあなたのままです"
            />
          }
        />
      );
    default:
      return <p>この状態はまだありません：{id}</p>;
  }
}
