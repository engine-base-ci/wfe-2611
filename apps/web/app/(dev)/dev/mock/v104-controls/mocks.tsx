"use client";
// v1.0.4 の選ぶ欄・日付・知らせる人・検索条件・役割・優先度のマスタの下絵の索引（D2・要望 R1〜R5・R8・R12・R14・R16）。
//   部品先行（design-system §8）：本番の部品だけを並べる。置き場の登録一式は K-1434 が本線に運ぶ。1 つの id ＝ 1 つの状態。
//   描き分けは create.tsx（チケットを作る面）・views.tsx（一覧・カレンダー・ガントの検索条件の帯）・priorities.tsx（優先度のマスタ）・milestones.tsx（マイルストーンのマスタ・K-1493）・
//   ../f10/render-members（メンバーの頁）。見方（HOW）は索引だけに書く（画面には説明の札を描かない）。
//   状態の並びは { id, screen, label, ticket, leaf } の順と引用符を崩さない（機械 scripts/ci/canvas_field_gate.py が読む）
import type { ReactNode } from "react";
import type { Theme } from "@/lib/theme";
import { CreateMock } from "./create";
import { CF_WORK, CF_WORK_FIX, CUSTOM_FIELDS } from "./data";
import { ViewMock } from "./views";
import { renderMembers } from "../f10/render-members";
import { MilestonesMock } from "./milestones";
import { PrioritiesMock } from "./priorities";
import { KSelectDemo } from "../../k/kselect/demo";
import { MockView as F7View } from "../f7/mocks";
import { MockView as F8View } from "../f8/mocks";
import { renderAccount } from "../f10/render-account";

export interface MockEntry {
  id: string;
  screen: "tickets" | "members" | "masters" | "account";
  label: string;
  ticket: string;
  leaf: string;
}

// prettier-ignore
export const MOCKS: readonly MockEntry[] = [
  { id: "create", screen: "tickets", label: "作る面：全部の欄を選んだ形（閉じた形）（R2〜R5）", ticket: "K-1442", leaf: "K-1442" },
  { id: "create-typing", screen: "tickets", label: "作る面：題名に書いている（縁に色が付かない・項目名が濃くなる）（R2）", ticket: "K-1440", leaf: "K-1440" },
  { id: "create-group-open", screen: "tickets", label: "選ぶ：グループ（開いた一覧）（R3）", ticket: "K-1442", leaf: "K-1442" },
  { id: "create-kind-open", screen: "tickets", label: "選ぶ：種別（種別の色の札）（R3）", ticket: "K-1442", leaf: "K-1442" },
  { id: "create-stage-open", screen: "tickets", label: "選ぶ：状態（状態の色の札・作るときに選べない状態は薄く）（R3）", ticket: "K-1442", leaf: "K-1442" },
  { id: "create-assignee-open", screen: "tickets", label: "選ぶ：担当者（人の色の丸と名前・名前で探す）（R3）", ticket: "K-1442", leaf: "K-1442" },
  { id: "create-priority-open", screen: "tickets", label: "選ぶ：優先度（高 赤の上向き・中 黄土の横・低 灰の下向き）（R3）", ticket: "K-1427", leaf: "K-1427" },
  { id: "create-milestone-open", screen: "tickets", label: "選ぶ：マイルストーン（旗の印と期日）（R3）", ticket: "K-1442", leaf: "K-1442" },
  { id: "create-milestone-empty", screen: "tickets", label: "選ぶ：マイルストーンのマスタに 1 つも無いとき（「マイルストーンがありません」と「＋ マイルストーンを作る」）（answer=64c4dc682019）", ticket: "K-1442", leaf: "K-1442" },
  { id: "create-start-open", screen: "tickets", label: "日付：開始日のカレンダー（早見・期限までの間を淡く・日付をなくす）（R4）", ticket: "K-1443", leaf: "K-1443" },
  { id: "create-due-open", screen: "tickets", label: "日付：期限のカレンダー（今日より前は選べない・開始日からの間を淡く）（R4）", ticket: "K-1443", leaf: "K-1443" },
  { id: "create-due-range-open", screen: "tickets", label: "日付：期限のカレンダーで 開始日（12/03 の輪）・期限（12/08 の丸）・今日（12/02 の点）・間（4〜7 の帯）が同時に出る形（R4）", ticket: "K-1436", leaf: "K-1436" },
  { id: "create-notify", screen: "tickets", label: "作ったことを知らせる人：候補と付けた札をその人の色で（R5）", ticket: "K-1437", leaf: "K-1437" },
  { id: "create-drafts-open", screen: "tickets", label: "作る面の頭の［下書き 2］を押した：下書きの一覧の小窓（開く・消す）（下書きの一覧）", ticket: "K-1472", leaf: "K-1472" },
  { id: "create-leave-confirm", screen: "tickets", label: "書きかけのまま左のメニューで別の頁へ移ろうとした：確かめの小窓（主は「戻って書き続ける」）（R16）", ticket: "K-1471", leaf: "K-1471" },
  { id: "create-errors", screen: "tickets", label: "作る面：必須が空のまま「作る」を押した後（赤い縁と理由）（R3・R4）", ticket: "K-1442", leaf: "K-1442" },
  { id: "members-roles", screen: "members", label: "メンバー：役割は役割の色の札。自分の行は札＋鍵の印＋「自分では変えられません」（R12）", ticket: "K-1428", leaf: "K-1428" },
  { id: "members-role-open", screen: "members", label: "メンバー：ほかの人の役割を選ぶ（共通の選ぶ欄）（R12）", ticket: "K-1428", leaf: "K-1428" },
  { id: "priorities", screen: "masters", label: "チケットの設定 › 優先度：既定の 高・中・低（高は理由が必須・中が既定）（優先度のマスタ）", ticket: "K-1426", leaf: "K-1426" },
  { id: "priorities-edit", screen: "masters", label: "優先度を直す：名前・色（赤と灰も選べる）・印・理由を必須にする（優先度のマスタ）", ticket: "K-1426", leaf: "K-1426" },
  { id: "priorities-delete", screen: "masters", label: "使っているチケットがある段を消す：移す先を選んでから消す（優先度のマスタ）", ticket: "K-1426", leaf: "K-1426" },
  { id: "milestones", screen: "masters", label: "チケットの設定 › マイルストーン：名前・期日・使っている件数の一覧（足す・直す・並べる・消す）（マイルストーンのマスタ）", ticket: "K-1493", leaf: "K-1493" },
  { id: "milestones-edit", screen: "masters", label: "マイルストーンを直す：名前・期日（カレンダー）・説明（マイルストーンのマスタ）", ticket: "K-1493", leaf: "K-1493" },
  { id: "milestones-delete", screen: "masters", label: "使っているチケットがあるマイルストーンを消す：別のマイルストーンに移すか、マイルストーンを外すかを選ぶ（マイルストーンのマスタ）", ticket: "K-1493", leaf: "K-1493" },
  { id: "list-filter", screen: "tickets", label: "一覧の検索条件：状態の札は状態の色・押した札は淡い面（作業中を押した形）（R8）", ticket: "K-1446", leaf: "K-1446" },
  { id: "list-filter-mine", screen: "tickets", label: "一覧の検索条件：「自分だけ」を押した形（R8）", ticket: "K-1446", leaf: "K-1446" },
  { id: "list-filter-assignee-open", screen: "tickets", label: "一覧の検索条件：担当者を複数選ぶ（名前で探す・選んでも閉じない）（R8）", ticket: "K-1446", leaf: "K-1446" },
  { id: "list-filter-kind-open", screen: "tickets", label: "一覧の検索条件：種別を複数選ぶ（種別の色の札）（R8）", ticket: "K-1446", leaf: "K-1446" },
  { id: "list-filter-custom-open", screen: "tickets", label: "一覧の検索条件：会社の追加項目（選ぶ形）ごとに欄が 1 つ・開いた形（いくつも選ぶ）。追加項目が無い会社では何も出ない（追加項目）", ticket: "K-1596", leaf: "K-1596" },
  { id: "list-filter-typing", screen: "tickets", label: "一覧の検索条件：言葉を打っている間（前の並びを薄く出したまま・真っ白にしない）（R1）", ticket: "K-1400", leaf: "K-1400" },
  { id: "list-filter-milestone-open", screen: "tickets", label: "一覧の検索条件：マイルストーンを開いた形（先頭に「すべて」・マイルストーンは旗と期日の顔・1 つを選ぶ）（マイルストーン）", ticket: "K-1495", leaf: "K-1495" },
  { id: "calendar-filter", screen: "tickets", label: "カレンダーの上にも同じ検索条件の帯（R8）", ticket: "K-1447", leaf: "K-1447" },
  { id: "gantt-filter", screen: "tickets", label: "ガントの上にも同じ検索条件の帯（R8）", ticket: "K-1448", leaf: "K-1448" },
  { id: "gantt-milestones", screen: "tickets", label: "ガントのマイルストーンの旗：会社のマイルストーンを期日の日に旗で出す。帯で「作業中」に絞っても旗は残る（マイルストーン）", ticket: "K-1496", leaf: "K-1496" },
  { id: "overview-milestones", screen: "tickets", label: "概要のマイルストーンの枠：期日の早い順・「N% 完了」と「MM/DD まで ・ 残り N 件」・全部完了は「MM/DD 終了」（マイルストーン）", ticket: "K-1497", leaf: "K-1497" },
  { id: "people-colors", screen: "tickets", label: "人の色：外枠の自分の丸と一覧の担当者の丸（同じ人は同じ色・personTone）", ticket: "K-1438", leaf: "K-1438" },
  { id: "tone-tags", screen: "tickets", label: "状態・種別の札の色：一覧の札（色の段の決めは tone.ts の 1 か所）", ticket: "K-1439", leaf: "K-1439" },
  { id: "people-handover", screen: "tickets", label: "人の色：詳細の担当者の丸と、相手を選ぶ小窓の人の丸（personTone・同じ人は同じ色）", ticket: "K-1486", leaf: "K-1486" },
  { id: "people-account", screen: "account", label: "人の色：自分の設定の顔の丸（文字のとき・personTone）", ticket: "K-1487", leaf: "K-1487" },
  { id: "kselect-parts", screen: "tickets", label: "選ぶ欄の部品 KSelect の見本（1 つ・複数・探す・押せない・前の Select の形）（R3）", ticket: "K-1435", leaf: "K-1435" },
  { id: "select-legacy", screen: "tickets", label: "前の選ぶ部品 Select が KSelect と同じ見た目になった形（R3）", ticket: "K-1441", leaf: "K-1441" },
  { id: "saved-picks", screen: "tickets", label: "条件を組む・表示設定の選ぶ欄が KSelect になった形（R3）", ticket: "K-1444", leaf: "K-1444" },
  { id: "raw-picks", screen: "members", label: "招く小窓のグループ・役割の選ぶ欄が KSelect になった形（R3）", ticket: "K-1445", leaf: "K-1445" },
];

/** 見るときの手順（索引にだけ出す） */
export const HOW: Readonly<Record<string, string>> = {
  "create-typing":
    "開くと題名にカーソルがある。キーボードの Tab で次の欄へ移ると、選ぶ欄は地が淡い灰と下の紺の線になる",
  "create-stage-open": "↑↓ で行を動かすと、行の地が淡い灰になる（ホバーでも同じ）。Enter で決まる",
  "create-assignee-open": "上の欄に「さ」などを打つと、打ちながら絞れる（全角・半角・空白の違いは同じとみなす）",
  "members-roles": "ほかの人の行の役割を押すと、役割の色の札の一覧が開く",
  "list-filter-typing": "言葉の欄に打つと、打つのをやめて 0.3 秒で絞る。答えが来るまで表は薄いまま残る",
};

const RENDER: Readonly<Record<string, (theme: Theme) => ReactNode>> = {
  create: (t) => <CreateMock theme={t} />,
  "create-typing": (t) => <CreateMock theme={t} focusTitle />,
  "create-group-open": (t) => <CreateMock theme={t} open="group" />,
  "create-kind-open": (t) => <CreateMock theme={t} open="kind" />,
  "create-stage-open": (t) => <CreateMock theme={t} open="stage" />,
  "create-assignee-open": (t) => <CreateMock theme={t} open="assignee" />,
  "create-priority-open": (t) => <CreateMock theme={t} open="priority" />,
  "create-milestone-open": (t) => <CreateMock theme={t} open="milestone" />,
  "create-milestone-empty": (t) => <CreateMock theme={t} open="milestone" noMilestones />,
  "create-start-open": (t) => <CreateMock theme={t} open="start" />,
  "create-due-open": (t) => <CreateMock theme={t} open="due" />,
  "create-due-range-open": (t) => (
    <CreateMock theme={t} open="due" dates={{ start: "2026-12-03", due: "2026-12-08" }} />
  ),
  "create-notify": (t) => <CreateMock theme={t} notified />,
  "create-drafts-open": (t) => <CreateMock theme={t} draftsOpen />,
  "create-leave-confirm": (t) => <CreateMock theme={t} leaving />,
  "create-errors": (t) => <CreateMock theme={t} errors />,
  "members-roles": (t) => renderMembers("mb-list", t),
  "members-role-open": (t) => renderMembers("mb-role-menu", t),
  priorities: (t) => <PrioritiesMock theme={t} />,
  "priorities-edit": (t) => <PrioritiesMock theme={t} editing="p-high" />,
  "priorities-delete": (t) => <PrioritiesMock theme={t} deleting="p-low" />,
  milestones: (t) => <MilestonesMock theme={t} />,
  "milestones-edit": (t) => <MilestonesMock theme={t} editing="ms-1" />,
  "milestones-delete": (t) => <MilestonesMock theme={t} deleting="ms-1" />,
  "list-filter": (t) => <ViewMock theme={t} view="list" value={{ stage: "作業中", kinds: ["タスク", "課題"] }} />,
  "list-filter-mine": (t) => <ViewMock theme={t} view="list" value={{ assignees: ["taka"] }} />,
  "list-filter-assignee-open": (t) => (
    <ViewMock theme={t} view="list" open="assignee" value={{ assignees: ["sato", "suzuki", "yamada-h"] }} />
  ),
  "list-filter-kind-open": (t) => <ViewMock theme={t} view="list" open="kind" value={{ kinds: ["タスク", "課題"] }} />,
  "list-filter-custom-open": (t) => (
    <ViewMock
      theme={t}
      view="list"
      open={`cf:${CF_WORK}`}
      value={{ custom: { [CF_WORK]: [CF_WORK_FIX] } }}
      customFields={CUSTOM_FIELDS}
    />
  ),
  "list-filter-typing": (t) => <ViewMock theme={t} view="list" value={{ q: "請求" }} stale />,
  "list-filter-milestone-open": (t) => (
    <ViewMock theme={t} view="list" open="milestone" value={{ milestone: "ms-1" }} />
  ),
  "calendar-filter": (t) => <ViewMock theme={t} view="calendar" value={{ stage: "完了以外", assignees: ["taka"] }} />,
  "gantt-filter": (t) => <ViewMock theme={t} view="gantt" value={{ stage: "完了以外", kinds: ["タスク"] }} />,
  "gantt-milestones": (t) => <ViewMock theme={t} view="gantt" value={{ stage: "作業中" }} ganttScale="week" />,
  "overview-milestones": (t) => <ViewMock theme={t} view="overview" />,
  "people-colors": (t) => <ViewMock theme={t} view="list" />,
  "tone-tags": (t) => <ViewMock theme={t} view="list" />,
  "kselect-parts": () => <KSelectDemo />,
  "select-legacy": () => <KSelectDemo />,
  "saved-picks": (t) => <F7View id="f7-filter-advanced" theme={t} />,
  "raw-picks": (t) => <F8View id="inv-dialog" theme={t} />,
  "people-handover": (t) => <F8View id="f8-pick" theme={t} />,
  "people-account": (t) => renderAccount("me-profile", t),
};

export function MockView({ id, theme }: { id: string; theme: Theme }) {
  const render = RENDER[id];
  if (!render) return <p>この状態はまだありません：{id}</p>;
  return render(theme);
}
