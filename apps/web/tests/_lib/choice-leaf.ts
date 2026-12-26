// 丸い選択・四角い選択の置き換えの葉（K-1309〜K-1315）と部品の葉（K-642）が同じに使う道具（K-642 の切る段・2026-11-29）。
//   決まりの正本：~/.claude/rules/common/design-system.md §9（丸・四角は共通の部品だけ・印は字の 1 行目の真ん中・1px を超えたら赤・何も測っていないのに緑にしない）。
//   ・受け持ちの表 CHOICE_FILES：直書きの検査（scripts/ci/choice_direct_gate.py・visual-fidelity の 2026-11-29 の版）が本線 b05d95102c で出した
//     49 ファイル 95 か所と Bridge の窓の 1 ファイルと、直書きの当たりではないが同じ tiptap の箱を描く編集の形（features/F4/doc/editor/extensions.ts・K-1374）の、
//     受け持ちの葉と「どの頁で測るか」。部品に包めないファイルは訳（noparts）を持つ（例外の台帳はここ 1 か所・K-1374）。表の外のファイルの直書きは K642-UI-006 が止め、
//     頁がそのファイルに届かない・測る頁も訳も無いファイルは各葉の UI-001 が止める
//   ・印の持ち主（1 つの決め方）：CHOICE_FILES の各行の mark（そのファイルの置き換えた印だけが持つ目印）。置き換える葉は、ファイルの印の
//     Checkbox・Radio に data-choice="<mark>" を渡す（部品は data-* を input に渡す。tiptap の箱は taskItem の設定の HTMLAttributes で li に）。印から近い順の先祖（自分を含む）で
//     最初に当たった data-choice の mark のファイルの葉がその印の持ち主。mark の無い印だけを、頁の受け持ち（置き場の流れは MOCK_OWNERS・
//     組は fidelityOwner・開発用の頁と素の HTML はその頁を測るファイルの葉）の物とする。自分の葉の物でない印は見えなくして（visibility:hidden）から測る
//     ＝ 1 つの置き場に別の葉の物が出ても、その葉の物だけを測り、違う葉を戻さない。mark を付け忘れた印は頁の受け持ちの葉が測る
//   ・ファイルごとの数：受け持ちのファイルごとに、そのファイルの数える頁（pages の最初）を幅 1440 で開いた全部の状態で、mark の印が DOM に描かれて
//     いる数（不透明度 0 の札の丸も数える・display:none は数えない）が 1 個以上でなければ赤（§9 の 6・1 ファイルの選択が消えた・mark を付け忘れた）
//     クラスでなく data-* にするのは、class_gate が新しい層の k の名前に CSS の決まりを求め、見た目の無い目印のクラスを書けないから
//   ・測る関数は tests/_lib/choice-align.mjs（visual-fidelity の scripts/choice_align.mjs の写し）
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, normalize } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { expect, type Browser, type Page } from "@playwright/test";
import { CHOICE_ALIGN_LIMIT_PX, choiceAlignLines, choiceAlignOf } from "./choice-align.mjs";
import { FIDELITY_STATES } from "./fidelity-states";

const HERE = dirname(fileURLToPath(import.meta.url));
export const ROOT = join(HERE, "../../../..");
export const WEB = join(HERE, "../..");
export const MOCK_DIR = join(WEB, "app/(dev)/dev/mock");
export const LEAVES = [
  "K-642",
  "K-1309",
  "K-1310",
  "K-1311",
  "K-1312",
  "K-1313",
  "K-1314",
  "K-1315",
  "K-1374",
  // v1.0.4（K-1437・R5・D-128.194）：v1.0.4 の下絵の置き場 7 つ（v104-*）と、知らせる人の候補（人の丸を含む字）・Notion の本文の確認項目の四角を測る
  "K-1437",
] as const;
export type Leaf = (typeof LEAVES)[number];

/** 置き場の流れ（app/(dev)/dev/mock/<流れ>/page.tsx）の受け持ち。どの葉の当て先にも当たらない印は、この葉の物として測る */
export const MOCK_OWNERS: Record<string, Leaf> = {
  f1: "K-1309",
  f2: "K-1309",
  f3: "K-1309",
  "f3-pc": "K-1309",
  f4: "K-1309",
  f6: "K-1309",
  k190: "K-1309",
  f4v2: "K-1310",
  "f4v2-editor": "K-1310",
  f5: "K-1311",
  f7: "K-1311",
  f8: "K-1312",
  f9: "K-1312",
  f10: "K-1313",
  f11: "K-1314",
  "f12-ops": "K-1314",
  "f12-ops-invoice": "K-1314",
  "f12-ops-setup": "K-1314",
  "f12-ops2": "K-1314",
  "f12-user": "K-1314",
  // v1.0.4 の下絵の置き場は全部 K-1437 が測る（CS-D の決め 2026-12-02：置き場を運ぶ葉 K-1434・K-1410・K-1408・K-1404・K-1409 ほかに分けず 1 つの葉で）。
  //   後からできた置き場 v104-notion（K-1450）・v104-notion-bands（K-1480）も同じく K-1437（PM の決め 2026-12-03・精査 review2 の F1）
  "v104-controls": "K-1437",
  "v104-detail": "K-1437",
  "v104-fold": "K-1437",
  "v104-loading": "K-1437",
  "v104-notion": "K-1437",
  "v104-notion-bands": "K-1437",
  "v104-pages": "K-1437",
  // v1.0.5 の下絵の置き場 v105-claude-cards（Claude の中のカード・K-1519 ほか）も、版の下絵の置き場をまとめて測る K-1437 に
  //   （PM の決め 2026-12-10・束 v1.0.5-1 の赤 be83：置き場が在るのに測る葉が無く K642-UI-005 が赤）
  "v105-claude-cards": "K-1437",
  // v1.0.6.1 の色のタグの下絵の置き場 v1061-colors（K-1620・K-1622・丸も四角も描かない）も、版の下絵の置き場をまとめて測る K-1437 に（K642-UI-005：受け持ちの無い流れを残さない）
  "v1061-colors": "K-1437",
  // v2 用の下絵の置き場 v2（まだ無い画面 36 個・K-2000〜K-2012）も、版の下絵の置き場をまとめて測る K-1437 に（K642-UI-005：受け持ちの無い流れを残さない）
  v2: "K-1437",
  // v1.0.7 のグレー表示の直しの下絵の置き場 v107-gray（K-1960・K-1961 と案 K-1962・K-1963）も、版の下絵の置き場をまとめて測る K-1437 に（K642-UI-005）
  "v107-gray": "K-1437",
};

/**
 * 測る頁。
 *   mock＝置き場の流れの全部の状態（索引のリンクの先）
 *   page＝開発用の 1 つの頁か置き場の 1 つの状態（source はその頁のソース・path はクエリを含んでよい）。press があれば、その名前のボタンを押して開いてから測る。wait があれば、その要素が見えるまで待ってから測る（後から読み込む部品）
 *         （押さないと出ない選択：表の列の選びの小窓など）
 *   fid＝突き合わせの組（measureFidelity で測る）
 *   file＝素の HTML のファイル（Bridge の窓）
 */
export type ChoicePage =
  | { kind: "mock"; flow: string }
  | { kind: "page"; path: string; source: string; press?: string; wait?: string }
  | { kind: "fid"; id: string }
  | { kind: "file"; path: string };
export interface ChoiceFile {
  /** そのファイルの置き換えた印だけが持つ目印（data-choice の値・ほかのファイルと重ならない）。描かないファイルは持たない */
  mark?: string;
  leaf: Leaf;
  pages: ChoicePage[];
  /** 丸・四角を描かない（検査の当たりが的の字・検索の欄など）。測る頁を持たない訳 */
  norender?: string;
  /**
   * 共通の部品（Checkbox・Radio・RadioGroup）に包めない訳（部品の import と <Checkbox> の検査から外す例外の台帳・K-1374）。
   * 目印（mark）の検査と直書きの検査は外さない。訳は 10 字より長く、外したファイルが部品を使い始めたら赤（使われなくなった例外・K1374-SRC-001）
   */
  noparts?: string;
}
const mock = (flow: string): ChoicePage => ({ kind: "mock", flow });
const W = "apps/web/";
const DEV = `${W}app/(dev)/dev`;
/** K-1309 が作る開発用の頁：知らせの設定（NotifyToggles）の四角 2 つと、会話の「記憶に使わない」（MemoryToggle）を、口もログインも無しで描く */
const CHOICE_AI: ChoicePage = {
  kind: "page",
  path: "/dev/k/choice-ai",
  source: `${DEV}/k/choice-ai/page.tsx`,
};
/** K-1310 が作る開発用の頁：会社の項目の入力（CustomInput）の「複数選ぶ」（選択肢 2 つ）と「チェック」と、色の無い文書の読む形（DocView）の実施事項 2 行を描く（置き場のどの状態にも色の無い文書の実施事項が出ないため） */
const CHOICE_F4: ChoicePage = {
  kind: "page",
  path: "/dev/k/choice-f4",
  source: `${DEV}/k/choice-f4/page.tsx`,
};
/** K-1311 が作る開発用の頁：期限を変える小窓（DuePopover）を先方の締め（clientDeadline）つきで描く（置き場の f7-tidy-due は先方の締めを渡さず、四角が出ないため） */
const CHOICE_F7: ChoicePage = {
  kind: "page",
  path: "/dev/k/choice-f7",
  source: `${DEV}/k/choice-f7/page.tsx`,
};
/** K-1311 が作る開発用の頁：承認の確かめの小窓のチェックの無い確認項目（ApprovePending）を、承認の 1 件の答え（チェックの無い確認項目 2 行）を
 *  React Query の控え（鍵 ["k63", "approval", <id>]）に先に入れて描く（口は呼ばない）。置き場の f5 は more の自前の小窓を描き ApprovePending を描かず、
 *  本番の組 approve-modal は確認項目が 0 件の答えで開くので、どこにも四角が出ないため（段 PM-choice の全部の CI 46258018556 の K1311-UI-002 の赤） */
const CHOICE_F5: ChoicePage = {
  kind: "page",
  path: "/dev/k/choice-f5",
  source: `${DEV}/k/choice-f5/page.tsx`,
  wait: ".k-more-pending",
};
/** 確認項目の欄の置き場（K-450・在る）の作る面に 2 行（行の頭の四角は字の無い印） */
const F4_SPECS: ChoicePage = {
  kind: "page",
  path: "/dev/f4-specs?mode=create&n=2",
  source: `${DEV}/f4-specs/page.tsx`,
};
/** K-1314 が作る開発用の頁：ひな形の項目の小窓（TemplateItemDialog）を part=field で開いて「必須」の四角を描く（色の丸は札の形で不透明度 0） */
const CHOICE_OPS: ChoicePage = {
  kind: "page",
  path: "/dev/k/choice-ops?part=field",
  source: `${DEV}/k/choice-ops/page.tsx`,
};
/** K-1314 が作る開発用の頁：お知らせを書く面（NoticeWriteView）を空の形（誰に＝全員・プランと組の四角は押せない形）で描く（置き場の f12-ops2 は NoticeNewPage を live 無しで描き、NoticeWriteView を描かないため） */
const CHOICE_NOTICE: ChoicePage = {
  kind: "page",
  path: "/dev/k/choice-notice",
  source: `${DEV}/k/choice-notice/page.tsx`,
};
/** 直書きの検査の当たりの 49 ファイル（本線 b05d95102c・スキルの 2026-11-29 の版で 95 か所）と Bridge の窓（例外・部品と同じ形で書く） */
export const CHOICE_FILES: Record<string, ChoiceFile> = {
  [`${W}components/k/search-field.tsx`]: {
    leaf: "K-642",
    pages: [],
    norender:
      "検索の欄（type=search）。spread を type の前に置き直して検査が type を読める形にするだけで、丸・四角を描かない",
  },
  [`${W}components/ai/composer.tsx`]: { mark: "ai-composer", leaf: "K-1309", pages: [CHOICE_AI] },
  [`${W}components/ai/settings.tsx`]: { mark: "ai-settings", leaf: "K-1309", pages: [CHOICE_AI] },
  [`${W}features/F1/consent-terms/consent-terms.tsx`]: {
    mark: "f1-consent",
    leaf: "K-1309",
    pages: [{ kind: "fid", id: "consent-terms" }],
  },
  [`${W}features/F3/connect-pc/pc-row-parts.tsx`]: { mark: "f3-pc-row", leaf: "K-1309", pages: [mock("f3-pc")] },
  // 受け持ちを K-1309 から K-1437 に移した（v1.0.4・候補の行に人の丸が入り、字の 1 行目のそろいを置き場 v104-controls の create-notify で測る）。
  //   置き場 f4 の同じ部品の四角はこの mark で K-1437 の物になり、K-1309 は f4 の mark の無い印だけを測る（同じ部品を v104-controls で測る）
  [`${W}features/F4/create-ticket/notify-picker.tsx`]: {
    mark: "f4-notify-picker",
    leaf: "K-1437",
    pages: [mock("v104-controls")],
  },
  // v1.0.4 の Notion の作法の本文の見本（K-1450 が運ぶ・確認項目の四角）。受け持ちは置き場と同じ K-1437（PM の決め 2026-12-03・精査 review2 の F1）
  [`${W}features/F4/doc/notion/notion-parts.tsx`]: {
    mark: "notion-check",
    leaf: "K-1437",
    pages: [mock("v104-notion")],
  },
  [`${W}features/F4/ticket-list/list-columns.tsx`]: {
    mark: "f4-list-columns",
    leaf: "K-1309",
    pages: [
      {
        kind: "page",
        path: "/dev/mock/f7/f7-mine",
        source: `${W}app/(dev)/dev/mock/f7/states/overview.tsx`,
        press: "表示設定",
      },
    ],
  },
  [`${W}features/F4/ticket-list/list-table.tsx`]: { mark: "f4-list-table", leaf: "K-1309", pages: [mock("f7")] },
  [`${W}features/F4/doc/create-views.tsx`]: { mark: "f4-doc-create", leaf: "K-1310", pages: [mock("f4v2")] },
  [`${W}features/F4/doc/detail-extra.tsx`]: { mark: "f4-doc-detail-extra", leaf: "K-1310", pages: [mock("f4v2")] },
  [`${W}features/F4/doc/editor/doc-view-live.tsx`]: {
    mark: "f4-doc-view-live",
    leaf: "K-1310",
    pages: [
      {
        kind: "page",
        path: "/dev/mock/f4v2-editor/f4v2-editor-tools?doc=colortask&mode=read",
        source: `${W}app/(dev)/dev/mock/f4v2-editor/live.tsx`,
        wait: 'ul[data-type="taskList"] > li',
      },
    ],
    noparts:
      '読むだけの形の箱：編集の部品 tiptap の taskItem が自分で描くネイティブの四角（ul[data-type="taskList"] > li > label > input）で、React の部品に包めない。縦のずれは K1310-UI-003 と K1374-UI-001 が測る',
  },
  /** 編集の形の箱（DocEditor が使う extensions.ts の TaskItem）。直書きの検査の当たりではない（字で丸・四角を書かない）が、同じ tiptap の箱なので測る（K-1374） */
  [`${W}features/F4/doc/editor/extensions.ts`]: {
    mark: "f4-doc-editor",
    leaf: "K-1374",
    pages: [
      {
        kind: "page",
        path: "/dev/mock/f4v2-editor/f4v2-editor-tools?doc=colortask&mode=edit",
        source: `${W}app/(dev)/dev/mock/f4v2-editor/live.tsx`,
        wait: 'ul[data-type="taskList"] > li',
      },
    ],
    noparts:
      '編集の形の箱：編集の部品 tiptap の taskItem が自分で描くネイティブの四角（ul[data-type="taskList"] > li > label > input）で、React の部品に包めない。縦のずれは K1374-UI-002 が測る',
  },
  [`${W}features/F4/doc/editor/doc-view.tsx`]: { mark: "f4-doc-view", leaf: "K-1310", pages: [CHOICE_F4] },
  [`${W}features/F4/doc/views.tsx`]: { mark: "f4-doc-views", leaf: "K-1310", pages: [mock("f4v2")] },
  [`${W}features/F4/duplicate/views.tsx`]: { mark: "f4-duplicate", leaf: "K-1310", pages: [mock("f4")] },
  [`${W}features/F4/items/custom-input.tsx`]: { mark: "f4-custom-input", leaf: "K-1310", pages: [CHOICE_F4] },
  [`${W}features/F4/links/views.tsx`]: { mark: "f4-links-pick", leaf: "K-1310", pages: [mock("f4")] },
  [`${W}features/F4/parent/views.tsx`]: { mark: "f4-parent", leaf: "K-1310", pages: [mock("f4")] },
  [`${W}features/F4/specs/spec-row.tsx`]: { mark: "f4-spec-row", leaf: "K-1310", pages: [F4_SPECS] },
  [`${W}features/F5/approve-complete/approve-confirm.tsx`]: {
    mark: "f5-approve-confirm",
    leaf: "K-1311",
    pages: [{ kind: "fid", id: "approve-modal" }, mock("f5")],
  },
  [`${W}features/F5/approve-complete/return-dialog.tsx`]: {
    mark: "f5-return",
    leaf: "K-1311",
    // 置き場の f5 の差し戻しの小窓は more の自前の物（ReturnMoreDialog）で、このファイルは描かない。本番の組 return-modal で数える
    pages: [{ kind: "fid", id: "return-modal" }],
  },
  // 本番の小窓の差し込み（承認の 1 件にチェックの無い確認項目が在るときだけ描く）。置き場の f5 にも本番の組にも出ないので開発用の頁で数える
  [`${W}features/F5/checks/approve-pending.tsx`]: { mark: "f5-approve-pending", leaf: "K-1311", pages: [CHOICE_F5] },
  [`${W}features/F5/more/choice.tsx`]: { mark: "f5-more-choice", leaf: "K-1311", pages: [mock("f5")] },
  // 承認待ちの頁の差し込み（頭と行の四角）。置き場の f5 は more の自前の表（QueueTable・BulkBar）を描くので、本番の組 approvals で数える
  [`${W}features/F5/more/fills/queue-bulk.tsx`]: {
    mark: "f5-queue-bulk",
    leaf: "K-1311",
    pages: [{ kind: "fid", id: "approvals" }],
  },
  [`${W}features/F5/room/proposal.tsx`]: { mark: "f5-room-proposal", leaf: "K-1311", pages: [mock("f5")] },
  [`${W}features/F7/delete/delete-dialogs.tsx`]: { mark: "f7-delete", leaf: "K-1311", pages: [mock("f7")] },
  [`${W}features/F7/due/due-popover.tsx`]: { mark: "f7-due", leaf: "K-1311", pages: [CHOICE_F7] },
  [`${W}features/F7/gantt/move-impact-dialog.tsx`]: { mark: "f7-move-impact", leaf: "K-1311", pages: [mock("f7")] },
  [`${W}features/F7/notice/notice-filter.tsx`]: { mark: "f7-notice-filter", leaf: "K-1311", pages: [mock("f7")] },
  [`${W}features/F7/saved/parts.tsx`]: { mark: "f7-saved", leaf: "K-1311", pages: [mock("f7")] },
  [`${W}features/F8/handover/views.tsx`]: { mark: "f8-handover", leaf: "K-1312", pages: [mock("f8")] },
  [`${W}app/(dev)/dev/mock/f8/mocks.tsx`]: { mark: "f8-mock", leaf: "K-1312", pages: [mock("f8")] },
  [`${W}features/F9/knowledge/dialogs.tsx`]: { mark: "f9-knowledge-dialogs", leaf: "K-1312", pages: [mock("f9")] },
  [`${W}features/F9/knowledge/ticket-views.tsx`]: { mark: "f9-knowledge-ticket", leaf: "K-1312", pages: [mock("f9")] },
  [`${W}features/F9/settings/field-dialogs.tsx`]: { mark: "f9-field-dialogs", leaf: "K-1312", pages: [mock("f9")] },
  [`${W}features/F9/settings/use-field-edit.ts`]: {
    leaf: "K-1312",
    pages: [],
    norender:
      "焦点を移す的の字（input[type=checkbox] の選び方）が検査に当たるだけで、丸・四角を描かない。的を部品のクラスに替える",
  },
  [`${W}features/F9/settings/views.tsx`]: { mark: "f9-settings", leaf: "K-1312", pages: [mock("f9")] },
  [`${W}features/F10/account/menu.tsx`]: { mark: "f10-menu", leaf: "K-1313", pages: [mock("f10")] },
  [`${W}features/F10/account/notify.tsx`]: { mark: "f10-notify", leaf: "K-1313", pages: [mock("f10")] },
  [`${W}features/F10/account/profile.tsx`]: { mark: "f10-profile", leaf: "K-1313", pages: [mock("f10")] },
  [`${W}features/F10/member/dialog-remove.tsx`]: { mark: "f10-remove", leaf: "K-1313", pages: [mock("f10")] },
  [`${W}features/F10/members/group-dialogs.tsx`]: {
    leaf: "K-1313",
    pages: [],
    norender:
      "色の丸は共通の部品 ColorPick（components/k/color-pick.tsx・目印 color-pick）が描き、このファイルは丸・四角を描かない（K-1626）。置き場 f10 の gr-add・gr-edit の丸は、頁の受け持ち（K-1313）が測る",
  },
  [`${W}features/F11/requests/dialogs.tsx`]: { mark: "f11-requests", leaf: "K-1314", pages: [mock("f11")] },
  [`${W}features/F11/share/views.tsx`]: { mark: "f11-share", leaf: "K-1314", pages: [mock("f11")] },
  [`${W}features/F12/help/views.tsx`]: { mark: "f12-help", leaf: "K-1314", pages: [mock("f12-user")] },
  [`${W}features/F12/ops/ops-parts.tsx`]: { mark: "f12-ops-parts", leaf: "K-1314", pages: [mock("f12-ops")] },
  [`${W}features/F12/ops/views-team.tsx`]: { mark: "f12-ops-team", leaf: "K-1314", pages: [mock("f12-ops")] },
  [`${W}features/F12/ops2/notice-write-view.tsx`]: {
    mark: "f12-notice-write",
    leaf: "K-1314",
    pages: [CHOICE_NOTICE],
  },
  [`${W}features/F12/ops2/template-item-dialog.tsx`]: {
    mark: "f12-template-item",
    leaf: "K-1314",
    pages: [CHOICE_OPS],
  },
  [`${W}features/F12/ops2/views-notices.tsx`]: { mark: "f12-notices", leaf: "K-1314", pages: [mock("f12-ops2")] },
  "apps/bridge/src/renderer/index.html": {
    mark: "bridge-window-browser",
    leaf: "K-1315",
    pages: [{ kind: "file", path: "apps/bridge/src/renderer/index.html" }],
  },
};
export const filesOf = (leaf: Leaf): string[] =>
  Object.keys(CHOICE_FILES)
    .filter((f) => CHOICE_FILES[f]!.leaf === leaf)
    .sort();

/** 置き場の流れのフォルダ（page.tsx を持つ物）。後から段のモックが入っても拾う */
export const MOCK_FLOWS: string[] = existsSync(MOCK_DIR)
  ? readdirSync(MOCK_DIR)
      .filter((d) => existsSync(join(MOCK_DIR, d, "page.tsx")))
      .sort()
  : [];

export interface FidelityGroup {
  id: string;
  app: string;
  state: string;
  widths: number[];
  enrolled: boolean;
}
export const FIDELITY: FidelityGroup[] = (
  JSON.parse(readFileSync(join(ROOT, "04_design/fidelity.json"), "utf8")) as { groups: FidelityGroup[] }
).groups.filter((g) => g.enrolled);
/** 突き合わせの組を測る葉。承認・完了・差し戻しの小窓と帯と承認の一覧は K-1311、ほかは K-1309 */
export function fidelityOwner(id: string): Leaf {
  return /^(approve-modal|complete-modal|return-modal|approvals|approvals-empty|band-)/.test(id) ? "K-1311" : "K-1309";
}

// ---- 静的なつながり（頁のソースから import をたどって、受け持ちのファイルに届くか） ----

const EXTS = [".tsx", ".ts", ".jsx", ".js", ".mjs"];
const IMPORT_RX =
  /(?:import|export)\s[^'";]*?from\s*["']([^"']+)["']|import\s*["']([^"']+)["']|import\(\s*["']([^"']+)["']\s*\)/g;
function resolveImport(from: string, spec: string): string | null {
  let p: string;
  if (spec.startsWith("@/")) p = join(WEB, spec.slice(2));
  else if (spec.startsWith(".")) p = normalize(join(dirname(from), spec));
  else return null;
  for (const c of [p, ...EXTS.map((e) => p + e), ...EXTS.map((e) => join(p, `index${e}`))])
    if (existsSync(c) && statSync(c).isFile() && EXTS.some((e) => c.endsWith(e))) return c;
  return null;
}
function sourcesUnder(dir: string): string[] {
  const out: string[] = [];
  for (const n of readdirSync(dir)) {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) out.push(...sourcesUnder(p));
    else if (EXTS.some((e) => n.endsWith(e))) out.push(p);
  }
  return out;
}
/** 根のファイルから import をたどって届くファイル（ROOT からの相対） */
export function reachFrom(roots: string[]): Set<string> {
  const seen = new Set<string>();
  const stack = roots.map((r) => join(ROOT, r));
  while (stack.length) {
    const f = stack.pop()!;
    if (seen.has(f) || !existsSync(f)) continue;
    seen.add(f);
    const src = readFileSync(f, "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
    for (const m of src.matchAll(IMPORT_RX)) {
      const r = resolveImport(f, m[1] ?? m[2] ?? m[3]!);
      if (r) stack.push(r);
    }
  }
  return new Set([...seen].map((f) => f.slice(ROOT.length + 1)));
}
/** 測る頁がそのファイルに届くか（mock は流れのフォルダの全部・page は頁のソース・fid は組が在るか・file はそのファイル自身） */
export function pageReaches(page: ChoicePage, file: string): boolean {
  if (page.kind === "fid") return FIDELITY.some((g) => g.id === page.id);
  if (page.kind === "file") return page.path === file && existsSync(join(ROOT, file));
  if (page.kind === "mock" && !existsSync(join(MOCK_DIR, page.flow))) return false;
  const roots =
    page.kind === "mock" ? sourcesUnder(join(MOCK_DIR, page.flow)).map((p) => p.slice(ROOT.length + 1)) : [page.source];
  return reachFrom(roots).has(file);
}

// ---- 直書きの検査 ----

export interface GateResult {
  ok: boolean;
  files: number;
  direct: string[];
  errors: string[];
  exceptions: string[];
}
/** 直書きの検査を根で流す（終わり方 0 緑・1 直書きか設定の誤り・2 設定が無い）。出力の JSON を返す */
export function runChoiceGate(root = ROOT): { code: number; out: string; result: GateResult | null } {
  const p = spawnSync("python3", ["scripts/ci/choice_direct_gate.py", "--root", root, "--json"], {
    cwd: ROOT,
    encoding: "utf8",
    timeout: 120_000,
  });
  let result: GateResult | null;
  try {
    result = JSON.parse(p.stdout) as GateResult;
  } catch {
    result = null;
  }
  return { code: p.status ?? -1, out: `${p.stdout}${p.stderr}`, result };
}
/** 直書きの当たり（「<ファイル>:<行> <形>：<字>」）のうち、files のどれかのもの */
export function directIn(files: readonly string[]): string[] {
  const r = runChoiceGate();
  expect(r.result, `choice_direct_gate.py の出力が JSON でない：\n${r.out}`).not.toBeNull();
  expect(r.result!.files, "直書きの検査が読んだファイルが少ない").toBeGreaterThan(100);
  const set = new Set(files);
  return r.result!.direct.filter((d) => set.has(d.split(":")[0]!));
}

const noComments = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
/** ファイルが共通の部品（components/k の Checkbox・Radio・RadioGroup のどれか）を import して使っているか */
export function usesChoiceParts(rel: string): boolean {
  const src = noComments(readFileSync(join(ROOT, rel), "utf8"));
  const imp = [...src.matchAll(/import\s*\{([^}]*)\}\s*from\s*["'](?:@\/components\/k|[./]+components\/k)["']/g)]
    .map((m) => m[1]!)
    .join(",");
  return ["Checkbox", "Radio", "RadioGroup"].some(
    (n) => new RegExp(`\\b${n}\\b`).test(imp) && new RegExp(`<${n}\\b`).test(src),
  );
}

// ---- 実ブラウザ ----

/**
 * React の描き終わりを数える（頁を開く前に入れる・ブラウザの中で動く）。React は読み込みのときに
 * __REACT_DEVTOOLS_GLOBAL_HOOK__ があれば描くたびに onCommitFiberRoot を呼ぶので、その回数と最後の時刻を持つ
 */
function countCommits() {
  type Hook = { onCommitFiberRoot?: (...a: unknown[]) => unknown; [k: string]: unknown };
  const w = window as unknown as { __kCommits: number; __kLast: number; __REACT_DEVTOOLS_GLOBAL_HOOK__?: Hook };
  w.__kCommits = 0;
  w.__kLast = 0;
  const renderers = new Map<number, unknown>();
  const hook: Hook = w.__REACT_DEVTOOLS_GLOBAL_HOOK__ ?? {
    supportsFiber: true,
    renderers,
    inject: (r: unknown) => {
      renderers.set(renderers.size + 1, r);
      return renderers.size;
    },
    onCommitFiberUnmount: () => undefined,
    onPostCommitFiberRoot: () => undefined,
    onScheduleFiberRoot: () => undefined,
    checkDCE: () => undefined,
  };
  const orig = hook.onCommitFiberRoot;
  hook.onCommitFiberRoot = (...a: unknown[]) => {
    w.__kCommits += 1;
    w.__kLast = performance.now();
    return orig?.(...a);
  };
  w.__REACT_DEVTOOLS_GLOBAL_HOOK__ = hook;
}
/** 描き終わりの待ちの上限（ms）。描き直しが 300ms より短い間隔で続く頁は、ここで頁の名前を出して赤にする */
export const SETTLE_LIMIT_MS = 20_000;
/**
 * 描き終わるまで待つ：React が 1 回以上描き、待ちを呼んだ時刻と最後に描いた時刻の遅い方から 300ms 描いていない（組み上がりの後に開く小窓・押して開いた小窓・
 * 遅く読む部品・幅を替えた後の描き直しまで描いてから測る）。上限 SETTLE_LIMIT_MS を超えたら where を出して赤
 */
export async function settled(page: Page, where: string) {
  // 300ms は「待ちを呼んだ時刻」と「最後に描いた時刻」の遅い方から数える（幅を替えた・押した直後は、まだ描き直す前でも頁が先に静まっているので、呼んだ時刻からも 300ms 待つ）
  const since = await page.evaluate(() => performance.now());
  const done = await page
    .waitForFunction(
      (from: number) => {
        const w = window as unknown as { __kCommits?: number; __kLast?: number };
        return (w.__kCommits ?? 0) > 0 && performance.now() - Math.max(from, w.__kLast ?? 0) > 300;
      },
      since,
      { timeout: SETTLE_LIMIT_MS },
    )
    .then(
      () => true,
      () => false,
    );
  expect(
    done,
    `${where} が ${SETTLE_LIMIT_MS / 1000} 秒で描き終わらない（描き直しが続く・React が 1 回も描かない）`,
  ).toBe(true);
}

const counted = new WeakSet<Page>();
/** 描き終わりを数える仕掛けを頁に 1 回だけ入れる（開く前に） */
async function withCommitCounter(page: Page) {
  if (counted.has(page)) return;
  counted.add(page);
  await page.addInitScript(countCommits);
}

/** 口と本人の Bridge に届かせない（置き場は口を呼ばない） */
export async function guard(page: Page) {
  await page.route(/127\.0\.0\.1:38617/, (route) => route.fulfill({ status: 404, body: "" }));
  await page.route(/\/api\//, (route) => route.fulfill({ status: 599, body: "置き場は口を呼ばない" }));
}
export async function open(page: Page, path: string, width: number) {
  await withCommitCounter(page);
  await page.setViewportSize({ width, height: width === 375 ? 812 : 900 });
  const res = await page.goto(path);
  expect(res?.status(), `${path} を開けない`).toBe(200);
  await page.locator("main").first().waitFor({ state: "visible" });
  await settled(page, path);
  await page.evaluate(() => document.fonts.ready);
}

/** mark → 葉 */
export const MARK_LEAF: Record<string, Leaf> = Object.fromEntries(
  Object.values(CHOICE_FILES)
    .filter((e) => e.mark)
    .map((e) => [e.mark!, e.leaf]),
);
export const markOf = (file: string): string => CHOICE_FILES[file]!.mark ?? "";
/** ファイルの数える頁（pages の最初） */
export const countPageOf = (file: string): ChoicePage | undefined => CHOICE_FILES[file]!.pages[0];
const pageKey = (p: ChoicePage) => JSON.stringify(p);

/**
 * 持ち主を決め、自分の葉の物でない印を見えなくする（ブラウザの中で動く・外の変数を使わない）。
 * 戻り値は mark ごとの描かれた印の数（見えなくする前に数える・不透明度 0 も数える・display:none は数えない）
 */
function keepOwn(arg: { me: string; marks: Record<string, string>; fallback: string }): Record<string, number> {
  const SEL = 'input[type="checkbox"], input[type="radio"], [role="checkbox"], [role="radio"], [role="switch"]';
  const seen: Record<string, number> = {};
  for (const el of document.querySelectorAll<HTMLElement>(SEL)) {
    const mark = el.closest("[data-choice]")?.getAttribute("data-choice") ?? "";
    const owner = arg.marks[mark] ?? arg.fallback;
    if (mark && el.getClientRects().length > 0) seen[mark] = (seen[mark] ?? 0) + 1;
    if (owner !== arg.me) el.style.setProperty("visibility", "hidden", "important");
  }
  return seen;
}
async function measureOwn(page: Page, me: Leaf, fallback: string) {
  await page.evaluate(() => document.fonts.ready);
  const seen = await page.evaluate(keepOwn, { me, marks: MARK_LEAF, fallback });
  return { r: await choiceAlignOf(page), seen };
}

export interface OwnResult {
  /** 測った状態の数（mock は索引のリンクの先の数） */
  pages: number;
  /** 幅 1440 で、mark ごとの描かれた印の数（全部の状態の合計） */
  seen: Record<string, number>;
  bad: string[];
}
/** 頁の受け持ち（mark の無い印の持ち主）。置き場の流れは MOCK_OWNERS、開発用の頁と素の HTML はその頁を測るファイルの葉 */
export function pageOwner(cp: ChoicePage): string {
  if (cp.kind === "mock") return MOCK_OWNERS[cp.flow] ?? "";
  if (cp.kind === "fid") return fidelityOwner(cp.id);
  const f = Object.keys(CHOICE_FILES).find((x) => CHOICE_FILES[x]!.pages.some((p) => pageKey(p) === pageKey(cp)));
  return f ? CHOICE_FILES[f]!.leaf : "";
}
/** 置き場の流れの状態（索引のリンクの先） */
export async function statesOf(page: Page, flow: string): Promise<string[]> {
  await open(page, `/dev/mock/${flow}`, 1440);
  const hrefs = await page
    .locator(`a[href^="/dev/mock/${flow}/"]`)
    .evaluateAll((as) => [...new Set(as.map((a) => a.getAttribute("href") ?? ""))]);
  const states = hrefs.filter((h) => new RegExp(`^/dev/mock/${flow}/[^/?#]+$`).test(h)).sort();
  expect(states.length, `/dev/mock/${flow} の索引に状態のリンクが無い`).toBeGreaterThan(0);
  return states;
}
/** 1 つの測る頁で、自分の葉の印だけを幅 1440 と 375 で測る。mock は流れの全部の状態（索引のリンクの先） */
export async function measurePage(page: Page, cp: ChoicePage, me: Leaf): Promise<OwnResult> {
  const bad: string[] = [];
  const seen: Record<string, number> = {};
  const fallback = pageOwner(cp);
  // react：React の頁か（素の HTML の Bridge の窓は React を持たないので、描き終わりを待たない）
  const at = async (where: string, go: () => Promise<void>, react = true) => {
    await go();
    if (react) await settled(page, `${where}@1440`);
    for (const w of [1440, 375]) {
      if (w === 375) {
        await page.setViewportSize({ width: 375, height: 812 });
        if (react) await settled(page, `${where}@375`);
      }
      const { r, seen: s } = await measureOwn(page, me, fallback);
      if (w === 1440) for (const [m, n] of Object.entries(s)) seen[m] = (seen[m] ?? 0) + n;
      if (r.bad.length) bad.push(...choiceAlignLines(r, `${where}@${w}`));
    }
  };
  await guard(page);
  if (cp.kind === "mock") {
    const states = await statesOf(page, cp.flow);
    for (const st of states) await at(st, () => open(page, st, 1440));
    return { pages: states.length, seen, bad };
  }
  if (cp.kind === "page") {
    await at(cp.path, async () => {
      await open(page, cp.path, 1440);
      if (cp.press) await page.getByRole("button", { name: cp.press, exact: true }).first().click();
      if (cp.wait) await page.locator(cp.wait).first().waitFor({ state: "visible" });
    });
    return { pages: 1, seen, bad };
  }
  if (cp.kind === "file") {
    await at(
      cp.path,
      async () => {
        await page.setViewportSize({ width: 1440, height: 900 });
        await page.goto(pathToFileURL(join(ROOT, cp.path)).href);
        await page.locator("main").first().waitFor({ state: "visible" });
      },
      false,
    );
    return { pages: 1, seen, bad };
  }
  throw new Error("fid の頁は measureFidelity で測る");
}

/**
 * 突き合わせの組の画面を、組の道具（FIDELITY_STATES）で整えて、組の幅の広い方と狭い方で、自分の葉の印だけを測る。
 * least は幅ごとの自分の印（字のある印＋字の無い印）の数の少ない方。seen は広い幅の mark ごとの描かれた印の数
 */
export async function measureFidelity(browser: Browser, g: FidelityGroup, me: Leaf) {
  const wide = Math.max(...g.widths);
  const narrow = Math.min(...g.widths);
  const page = await browser.newPage({ viewport: { width: wide, height: 1000 }, colorScheme: "light" });
  await withCommitCounter(page);
  await FIDELITY_STATES[g.state]!(page, g.app);
  await settled(page, `組 ${g.id}@${wide}`);
  const bad: string[] = [];
  let least = Number.POSITIVE_INFINITY;
  let seen: Record<string, number> = {};
  for (const w of wide === narrow ? [wide] : [wide, narrow]) {
    if (w !== wide) {
      await page.setViewportSize({ width: w, height: 1000 });
      await settled(page, `組 ${g.id}@${w}`);
    }
    const { r, seen: s } = await measureOwn(page, me, fidelityOwner(g.id));
    if (w === wide) seen = s;
    least = Math.min(least, r.measured + r.bare.length);
    if (r.bad.length) bad.push(...choiceAlignLines(r, `${g.id}@${w}`));
  }
  await page.close();
  return { least, bad, wide, narrow, seen };
}

/** 葉が測る頁（fid は別）：受け持ちのファイルの頁と、受け持ちの置き場の流れ（mark の無い印だけを測る）。files はその頁を数える頁に持つ受け持ちのファイル */
export function pagesOf(me: Leaf): { page: ChoicePage; files: string[]; why: string }[] {
  const out = new Map<string, { page: ChoicePage; files: string[]; why: string }>();
  for (const f of filesOf(me))
    for (const p of CHOICE_FILES[f]!.pages)
      if (p.kind !== "fid") {
        const was = out.get(pageKey(p)) ?? { page: p, files: [], why: "" };
        const counts = countPageOf(f) && pageKey(countPageOf(f)!) === pageKey(p);
        out.set(pageKey(p), { ...was, files: counts ? [...was.files, f] : was.files });
      }
  for (const [flow, o] of Object.entries(MOCK_OWNERS))
    if (o === me && !out.has(pageKey(mock(flow))))
      out.set(pageKey(mock(flow)), { page: mock(flow), files: [], why: "" });
  return [...out.values()].map((e) => ({
    ...e,
    why: e.files.length
      ? `数えるファイル：${e.files.map((f) => `${f.split("/").slice(-2).join("/")}（${markOf(f)}）`).join("・")}`
      : "受け持ちの流れ。この葉のファイルを数えない（mark の無い印だけを測る）",
  }));
}
/** 頁で数えたファイルのうち、mark の印が 1 個も描かれていない物 */
export function missingFiles(files: readonly string[], seen: Record<string, number>): string[] {
  return files.filter((f) => !((seen[markOf(f)] ?? 0) > 0)).map((f) => `${f}（data-choice="${markOf(f)}"）`);
}
export const pageName = (p: ChoicePage): string =>
  p.kind === "mock" ? `/dev/mock/${p.flow}` : p.kind === "fid" ? `組 ${p.id}` : p.path;

/**
 * 編集の部品 tiptap の実施事項の箱（ul[data-type="taskList"] > li の label の中の input）と、行の字（li > div の字の 1 行目）の縦の真ん中の差を測る
 * （ブラウザの中で動く・外の変数を使わない）。箱の label に字が無いので、choice-align.mjs では字の無い印になり縦を測らないため
 */
export function taskBoxAlign(limit: number): { n: number; total: number; bad: string[] } {
  const bad: string[] = [];
  let n = 0;
  const items = [...document.querySelectorAll<HTMLElement>('ul[data-type="taskList"] > li')];
  for (const li of items) {
    const box = li.querySelector<HTMLInputElement>(':scope > label input[type="checkbox"]');
    const body = li.querySelector<HTMLElement>(":scope > div");
    const name = (body?.textContent ?? li.textContent ?? "").trim().slice(0, 20);
    if (!box || !body || box.getClientRects().length === 0) {
      bad.push(`「${name}」の箱が描かれていない（label の中の input か li > div が無い・箱の矩形が無い）`);
      continue;
    }
    const walker = document.createTreeWalker(body, NodeFilter.SHOW_TEXT);
    let line: DOMRect | null = null;
    for (let t = walker.nextNode(); t && !line; t = walker.nextNode()) {
      if (!t.textContent?.trim()) continue;
      const range = document.createRange();
      range.selectNodeContents(t);
      line = [...range.getClientRects()].find((x) => x.width > 0 && x.height > 0) ?? null;
    }
    if (!line) {
      bad.push(`「${name}」の行の字の 1 行目が取れない`);
      continue;
    }
    n += 1;
    const b = box.getBoundingClientRect();
    const diff = b.top + b.height / 2 - (line.top + line.height / 2);
    if (Math.abs(diff) > limit) bad.push(`「${name}」の箱が字の 1 行目の真ん中から ${diff.toFixed(2)}px`);
  }
  return { n, total: items.length, bad };
}

/** 幅ごとの tiptap の実施事項の箱の測り（taskBoxWidths の 1 幅分）。total は li の数、n は測れた箱の数 */
export interface TaskBoxWidth {
  w: number;
  n: number;
  total: number;
  bad: string[];
}
/**
 * tiptap の実施事項の箱を描く頁を幅 1440 と 375 で開き（箱が見えた後と幅を替えた後に描き終わりを待つ・settled の上限 20 秒）、幅ごとに taskBoxAlign で測る
 * （K1310-UI-003・K1374-UI-001・002 が同じに使う・K-1374）。測った後の頁は幅 375 のまま開いておく（呼んだ側が続けて li を見られる）
 */
export async function taskBoxWidths(page: Page, path: string): Promise<TaskBoxWidth[]> {
  await guard(page);
  await open(page, path, 1440);
  await page.locator('ul[data-type="taskList"] > li').first().waitFor({ state: "visible" });
  await settled(page, `${path}@1440`);
  const out: TaskBoxWidth[] = [];
  for (const w of [1440, 375]) {
    if (w === 375) {
      await page.setViewportSize({ width: 375, height: 812 });
      await settled(page, `${path}@375`);
    }
    await page.evaluate(() => document.fonts.ready);
    const r = await page.evaluate(taskBoxAlign, CHOICE_ALIGN_LIMIT_PX);
    out.push({ w, n: r.n, total: r.total, bad: r.bad.map((b) => `${path}@${w}：${b}`) });
  }
  return out;
}
