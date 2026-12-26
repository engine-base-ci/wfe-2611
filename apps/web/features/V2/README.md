# まだ無い画面 36 個を React の画面として作る（K-2000〜K-2012）の作り方

下絵の係（画面 3 つずつ）が読む、たった 1 枚の作り方。自分のチケット `11_tickets/K-20xx.md`（受け持ちの画面・目的・元の下絵・出どころの決め）と、この文書だけで作れる。

## 何を作るか

- 受け持ちの画面ごとに `apps/web/features/V2/<画面の id>/` を作り、次の 3 つ（CSS が要れば 4 つ）を置く。**このフォルダの外は 1 字も触らない**（外に足したい物は結果のファイルに書く）。
  - `views.tsx`：見た目だけの部品。入力は props だけ（口を呼ばない・`fetch`・`lib/api`・`useRouter`・`lib/auth`・`useQuery`・`useMutation` を書かない）。本人の OK の後、同じ部品に本物の値を渡して本体に使うので、**仮の値を views.tsx に書かない**（props の型を書き出す）。その場の開け閉め（タブ・畳む）の `useState` は可（その時はファイルの頭に `"use client";`）。
  - `sample.ts`：仮の値（顧客は ENGINE BASE・人は 高本 聖斗／佐藤 花子／鈴木 一郎／田中 美咲・グループは 営業 EG／受託開発 JD／経理 KR）。
  - `mock.tsx`：`export const SCREEN: V2Screen`（型は `@/features/V2/types`）。`id` は画面の id、`frame` は `"work"`（社内）・`"ops"`（運営 /ops/…）・`"outside"`（外枠なし＝billing-setup だけ）、`crumbs` は上の帯のいまの場所、`states` は状態の並び（1 つ目の key は `"default"`）。
  - `<画面の id>.css`（要る時だけ）：`views.tsx` が `import "./<id>.css";`。class は `k-v2<短い名前>-…`。
- 状態：元の下絵が持つ状態（空・読み込み失敗・権限なし・小窓を開いた形・役ごとの違い など、下絵の HTML の中の状態の切り替え）を `states` に全部並べる。最初の状態は、中身が入ったいつもの形。
- 1 画面に h1 は 1 つだけ（`PageHeader` の title）。小窓を開いた状態でも h1 は 1 つ。
- 幅 375／768／1440 で横にはみ出さない（表・カンバンは箱の中で横に流す）。

`mock.tsx` の形：

```tsx
import type { V2Screen } from "@/features/V2/types";
import { TODAY } from "./sample";
import { TodayView } from "./views";

export const SCREEN: V2Screen = {
  id: "today",
  frame: "work",
  crumbs: [{ label: "今日" }],
  states: [
    { key: "default", label: "朝：候補から今日の分を決める", render: () => <TodayView {...TODAY} /> },
    { key: "empty", label: "候補が 0 件", render: () => <TodayView {...TODAY} candidates={[]} /> },
  ],
};
```

`views.tsx` の形（頁の型は必ずこれ）：

```tsx
import { Button, PageBody, PageHeader, Section } from "@/components/k";
import { Card, Grid, Note } from "@/features/V2/parts";

export interface TodayViewProps {
  /* … */
}
export function TodayView(p: TodayViewProps) {
  return (
    <PageBody labelledBy="today-title">
      <PageHeader id="today-title" title="今日" sub="…" actions={<Button>今日を確定する</Button>} />
      <Section title="…">…</Section>
    </PageBody>
  );
}
```

## 見た目の決まり（本物の画面に忠実に）

- **中身と配置は元の下絵に合わせる**（どの区画が・どの順で・どの字で・どの操作が在るか）。**見た目は本体の部品と正本のトークン**で出す（下絵の HTML の CSS・色・大きさは写さない：下絵は前の見た目で描かれている）。
- 部品は `@/components/k`（`apps/web/components/k/index.ts` の書き出しを最初に全部読む）：Button・TextField・TextArea・Select・KSelect・Checkbox・Radio・Menu・Table・Badge・Tabs・Callout・Dialog・Confirm・Empty・ErrorState・NoAccess・PageBody・PageHeader・Section・Row・TextLink・Band・SearchField・Avatar・PersonTag・ColorTag など。使い方は部品のファイルと、使っている本物の画面（`apps/web/features/F12/billing/views.tsx`・`apps/web/features/F10/invite/views.tsx`・`apps/web/features/F12/ops/`）と前の下絵（`apps/web/app/(dev)/dev/mock/f10/`・`f12-user/`・`f12-ops/`）を読んで合わせる。
- 並べ方の箱は `@/features/V2/parts`（Stack・Grid・Split・Card・Note・Text・Stat・Meter・KV・List・Item・Bar・Board・Steps・Center）。**同じ並べ方を自分で書かない**（6 行以上同じ字が 2 つのファイルに在ると写しの検査で赤）。足りない箱は、自分の `<id>.css` と views.tsx の中に小さく作る。
- アイコンは `lucide-react` だけ。絵文字は 1 つも書かない。
- **生の値を書かない**：.tsx に `style={`・`#色`・`数字px` を書かない。CSS の値は `var(--k-…)` だけ（`apps/web/styles/k-tokens.css` に在る名前。間は `--k-s-xs/sm/md/lg/xl/2xl`・角は `--k-r-*`・字は `--k-text-*`／`--k-lh-*`／`--k-fw-*`・色は `--k-on-surface`・`--k-on-surface-variant`・`--k-card`・`--k-surface-variant`・`--k-primary`・`--k-st-*`・`--k-pal-*`）。線は `border: var(--k-c-dialog-group-border);`。割合（%）・`fr`・`minmax(0, 1fr)`・`@media (max-width: 767px)` は書いてよい。新しいトークンは作らない。
- 画面の言葉は今の決めに合わせる：製品名は半角の Kaname だけ／「クローン」「COO」は「自分のAI」（画面では「高本AI」のように本人の名前＋AI）／設計者の言葉・内部の id を画面に出さない／件数・金額は仮の値でよいが、つじつまを合わせる。
- 押せる物は本物の形で置く（Button・リンク）。押した後の動きは作らない（小窓は「開いた状態」を states に置く）。行き先のリンクは `href="#"` でなく、本物の道（例 `/goals`）を `TextLink` か `next/link` で書く。

## 元の下絵の読み方

- 元の下絵は `06_mockup/v1/v1-<id>.html`・`06_mockup/v2/v2-<id>.html`（1 枚 20〜40 万字。大半は共通の CSS と外枠）。**丸ごと読まない**：`grep -n "<main" ` で本文の始まりを探し、本文の所だけを `sed -n` で読む。状態の切り替え（`data-state`・`data-ps`・状態タブ）も grep で数える。
- 下絵の元は Python（`06_mockup/s_p*.py`・`_views.py`・`_taskdata.py` など）。`grep -ln "<id>" 06_mockup/*.py` で自分の画面を作っている所を探して読むと、中身（字・値・状態）が短く読める。
- 下絵が無い画面（rules・work-types・layers）は、チケットの「目的・主な操作・出どころの決め」と、決定ログ `01_hearing/決定ログ_進行中.md` の該当の D 番号（`grep -n "D-126.4 "` など）と、近い今の画面（ルール＝`/policies` の下絵 v1-policies と今の `/workspace/ai`・グループ＝今のメンバーの画面 `apps/web/features/F10/`）から案を作る。layers は「専用の画面は持たず小窓で開く」決めなので、メンバーの画面の上に小窓が開いた形にする。
- 下絵と今の決めのずれ（言葉・役・無くなった機能・変わった導線）は、今の決め（決定ログ・今の本物の画面の言葉）に合わせて作り、ずれを結果のファイルに書く。

## 流してよい物・だめな物

- 流してよい：整形だけ。`export PATH="$HOME/.nvm/versions/node/v22.23.2/bin:$PATH"; /Users/masato0420/Downloads/受託開発/自社事業/kaname/node_modules/.bin/prettier --write apps/web/features/V2/<id>`
- 流さない：`pnpm install`・型の検査（tsc）・試験（vitest・playwright）・組み立て（next build）・開発サーバー。型と試験は CI が流す。**型の誤りを自分の目で消す**：strict・`noUncheckedIndexedAccess`（配列の添字は `T | undefined`）。部品の props は必ず部品のファイルで型を確かめてから書く（無い props を渡さない・要る props を落とさない）。使わない import・変数を残さない。`key` を付ける。
- git は触らない（add・commit・checkout・stash をしない。同じ作業場所でほかの係が同時に書いている）。試験 `apps/web/tests/k/k2000-v2-screens.spec.ts` は読むだけ（変えない）。

## 結果のファイル

`.ticket-flow/out/v2-screens/<チケットの番号>.md` に書く：

- 頁：`/dev/mock/v2/v2-<id>`（画面ごと）
- 画面ごとの状態（key と説明）
- 下絵と今の決めのずれ（画面ごと・1 行ずつ：下絵では何 → 今の決めでは何 → どう作ったか）
- 聞くこと（本人に決めてもらう事。案とおすすめつき・1 行ずつ）
- 自分のフォルダの外に足したい物（あれば）
