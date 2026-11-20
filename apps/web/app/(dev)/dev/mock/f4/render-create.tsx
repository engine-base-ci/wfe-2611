"use client";
// 作る面と小窓の下絵の描き分け（K-442〜K-446・K-453）。持っていない id は null を返す。
//   作る面の骨組みは create-surface.tsx、区画の入力は features/F4/sections、小窓は features/F4/<区画>/views.tsx（本番の部品と同じ物）。
//   見本の日付は「今日 ＝ 11/23（月）」で固定する（期限の小窓の今日・今週の金曜・来週の月曜を毎回同じにする）
import type { ReactNode } from "react";
import { Callout } from "@/components/k";
import { ListViews } from "@/features/F4/ticket-list/list-views";
import { FirstSide } from "@/features/F4/ticket-list/list-side";
import type { SetupTasks } from "@/features/F4/ticket-list/use-ticket-list";
import "@/features/F4/ticket-list/ticket-list.css";
import { DueDialog } from "@/features/F4/due/views";
import { mmddWeek } from "@/features/F4/due/dates";
import { DuplicateDialog, DuplicatePickDialog, type CopyRow } from "@/features/F4/duplicate/views";
import { HomeEmpty } from "@/features/F4/home/views";
import { ParentDialog, type PickItem } from "@/features/F4/parent/views";
import type { SectionInputProps } from "@/features/F4/sections/input-views";
import { WorkTypeDialog, type WorkTypeOption, type WorkTypeState } from "@/features/F4/work-type/views";
import type { Theme } from "@/lib/theme";
import { CreateSurface, type SurfaceCheck, type SurfaceProps } from "./create-surface";
import { DetailFrame, Frame, TICKET } from "./frame";

const TODAY = "2026-11-23";
const NEW_TITLE = "セイコー様へ 12月分の請求書を送る";
const CREATE_CRUMBS = [{ label: "チケット", href: "/tickets" }, { label: "作る" }];
const MISSING = "この区画は書かないと作れません";
const PAST = "期限は今日か、それより後の日にしてください";

// ---------------------------------------------------------------- 区画の見本
const text = (t: string): SectionInputProps["value"] => ({ shape: "text", text: t });
const GOAL: SectionInputProps = {
  label: "目的",
  required: true,
  value: text("セイコー様に 12 月分の保守費を請求し、12/31 までに入金してもらう。"),
};
const DONE: SectionInputProps = {
  label: "完了の条件",
  required: true,
  hint: "テスト仕様の元になる",
  value: text(
    "金額が見積 EG-097 の月額と一致している\nインボイスの必須記載事項を満たしている\nPDF が経理部 山田様 に送られている（CC 鈴木様）",
  ),
};
const PREMISE: SectionInputProps = {
  label: "前提と制約",
  placeholder: "例：支払期日・送り方・使ってはいけないもの",
  value: text(""),
};
const BILLING: SectionInputProps = {
  label: "請求の内訳",
  hint: "業務の型の区画",
  value: {
    shape: "table",
    columns: ["項目", "数量", "単価"],
    rows: [
      ["月額保守費（12 月分）", "1", "80,000"],
      ["追加対応（10 月分）", "2", "15,000"],
    ],
  },
};
const PAY_DATE: SectionInputProps = { label: "支払期日", value: { shape: "date", date: "2026-12-31" } };
const TODO: SectionInputProps = {
  label: "実施事項",
  value: {
    shape: "checklist",
    items: [
      { text: "見積の月額を確かめる", done: false },
      { text: "請求書 PDF を作る", done: false },
      { text: "メールで送る", done: false },
    ],
  },
};
const REFS: SectionInputProps = {
  label: "参照するもの",
  hint: "# でチケット、ナレッジのページ名、添付を置く",
  value: { shape: "bullets", items: [] },
};
const RISKS: SectionInputProps = {
  label: "未決事項と質問・リスクと懸念",
  hint: "「/注意」で注意の枠、「/質問」で質問の枠",
  value: text(""),
};

const ALL_OK: SurfaceCheck[] = ["題名", "種別", "担当者", "期限", "目的", "完了の条件"].map((label) => ({
  label,
  ok: true,
}));
const BASE: SurfaceProps = {
  title: NEW_TITLE,
  parent: null,
  sections: [GOAL, DONE, PREMISE, TODO, REFS, RISKS],
  workType: { kind: "none" },
  due: "2026-12-01",
  start: "2026-11-30",
  checks: ALL_OK,
};

// ---------------------------------------------------------------- 小窓の見本
const OPT_A: WorkTypeOption = { id: "w1", name: "請求書を作る", version: "v3", origin: "ワークスペース", uses: 12 };
const OPT_B: WorkTypeOption = { id: "w2", name: "請求書（シンプル）", version: "v1", origin: "自分", uses: 3 };
const row = (id: string, lead: string, title: string, meta: string, more: Partial<PickItem> = {}): PickItem => ({
  id,
  lead,
  title,
  meta,
  ...more,
});
const PARENTS: PickItem[] = [
  row("p1", "EG-124", "【親】セイコー様 保守契約の更新", "営業 ・ 作業中", { selected: true }),
  row("p2", "EG-097", "セイコー様 保守契約の見積", "営業 ・ 完了"),
  row("p3", "JD-150", "京蟻 保守運用（年間）", "受託開発 ・ 作業中"),
];
const LIMIT_ITEMS: PickItem[] = [
  row("p4", "EG-131", "請求の確認（EG-124 の下）", "営業 ・ 作業中 ・ 2 段目", { selected: true }),
  row("p5", "EG-141", "請求書の宛名を確かめる", "営業 ・ 作業中 ・ 3 段目", {
    blocked: "3 段目のチケットの下には作れません",
  }),
];
const SOURCES: PickItem[] = [
  row("s1", "EG-128", "セイコー様へ 11月分の請求書を送る", "営業 ・ 完了 ・ 期限 11/01", { selected: true }),
  row("s2", "EG-103", "セイコー様へ 10月分の請求書を送る", "営業 ・ 完了 ・ 期限 10/01"),
  row("s3", "KR-024", "10月分 請求書をまとめて出す", "経理 ・ 完了 ・ 期限 10/25"),
];
const COPIES: CopyRow[] = [
  {
    key: "body",
    label: "本文",
    checked: true,
    note: "実施事項のチェックは外して写します。日付や金額は、写したあとで直してください",
  },
  { key: "people", label: "担当者・承認する人", checked: true },
  { key: "spec", label: "テスト仕様", checked: true },
  { key: "refs", label: "参照するもの", checked: true },
  { key: "children", label: "子チケット（0 件）", checked: true },
  { key: "files", label: "添付", checked: false, unavailable: "まだ使えません" },
];
const SETUP: SetupTasks = {
  show: true,
  done: 0,
  total: 2,
  pending: null,
  close: () => undefined,
  skip: () => undefined,
  tasks: [
    {
      key: "passkey",
      label: "パスキーを付ける",
      desc: "まだ付けられません。数には入れていません",
      done: false,
      href: null,
      available: false,
      optional: false,
      skipped: false,
    },
    {
      key: "pc",
      label: "PC をつなぐ",
      desc: "分身はあなたの PC で動く。つなぐまで、分身は話すだけで実行はしない",
      done: false,
      href: "/setup/bridge",
      available: true,
      optional: false,
      skipped: false,
    },
    {
      key: "credentials",
      label: "ログイン情報を預ける",
      desc: "分身に使わせるメール・サービスのログイン。値は誰にも見せない",
      done: false,
      href: "/settings/credentials",
      available: true,
      optional: true,
      skipped: false,
    },
  ],
};

// ---------------------------------------------------------------- 状態ごとの組み立て
function create(theme: Theme, over: Partial<SurfaceProps> = {}, dialog?: ReactNode): ReactNode {
  return (
    <Frame theme={theme} crumbs={CREATE_CRUMBS} dialog={dialog}>
      <CreateSurface {...BASE} {...over} />
    </Frame>
  );
}

const withSections = (...s: SectionInputProps[]): Partial<SurfaceProps> => ({ sections: s });
const wtDialog = (open: boolean) => <WorkTypeDialog open={open} query="" options={[OPT_A, OPT_B]} selectedId="w1" />;
const wtState = (s: WorkTypeState): Partial<SurfaceProps> => ({ workType: s });

const MISSING_SURFACE: Partial<SurfaceProps> = {
  sections: [
    { ...GOAL, value: text(""), error: MISSING },
    { ...DONE, value: text(""), error: MISSING },
    PREMISE,
    TODO,
    REFS,
    RISKS,
  ],
  checks: ALL_OK.map((c) => (c.label === "目的" || c.label === "完了の条件" ? { ...c, ok: false } : c)),
};

const FAILED = (
  <Callout tone="danger" title="作れませんでした">
    ネットがつながっていないか、Kaname
    が混み合っています。書いたものはこの画面に残っています。もう一度「作る」を押してください
  </Callout>
);

function dueDialog(mode: "create" | "change", over: Partial<Parameters<typeof DueDialog>[0]> = {}): ReactNode {
  return <DueDialog open mode={mode} today={TODAY} month="2026-12" selected="2026-12-01" {...over} />;
}

function home(theme: Theme): ReactNode {
  return (
    <Frame theme={theme} crumbs={[{ label: "チケット", href: "/tickets" }, { label: "自分に関わるもの" }]}>
      <div className="k-root k-list-page">
        <header className="k-page-head k-list-head">
          <div className="k-list-head-row">
            <h1 id="tickets-title">チケット</h1>
            <span className="k-list-dim">すべてのグループ</span>
          </div>
          <ListViews view="mine" />
        </header>
        <div className="k-list-body" data-first>
          <HomeEmpty name="高本" canCreate suggestions={["今月の請求書を送る", "問い合わせに返す", "見積を作る"]} />
          <FirstSide setup={SETUP} />
        </div>
      </div>
    </Frame>
  );
}

const DUP_TARGET = `${TICKET.number} ${TICKET.title}`;
const dup = (theme: Theme, notice?: string): ReactNode => (
  <DetailFrame
    theme={theme}
    dialog={
      <DuplicateDialog
        open
        sourceNumber={TICKET.number}
        title={TICKET.title}
        groupName="営業（EG）"
        dueLabel={mmddWeek(TICKET.due_on)}
        copies={COPIES}
        {...(notice ? { notice } : {})}
      />
    }
  />
);

type Builder = (theme: Theme) => ReactNode;
const BUILDERS: Record<string, Builder> = {
  "f4-create-text": (t) =>
    create(t, {
      sections: [
        GOAL,
        DONE,
        { ...PREMISE, value: text("支払期日は月末締め翌月末。請求書は PDF で、経理部の山田様宛に送る。") },
        TODO,
        { ...REFS, value: { shape: "bullets", items: ["EG-097 保守契約の見積", "ナレッジ「請求のルール」"] } },
        RISKS,
      ],
    }),
  "f4-create-checklist": (t) =>
    create(
      t,
      withSections(
        GOAL,
        DONE,
        PREMISE,
        {
          ...TODO,
          value: {
            shape: "checklist",
            items: [
              { text: "見積の月額を確かめる", done: true },
              { text: "請求書 PDF を作る", done: false },
              { text: "メールで送る", done: false },
              { text: "支払期日をメールに書く", done: false },
            ],
          },
        },
        REFS,
        RISKS,
      ),
    ),
  "f4-create-table": (t) =>
    create(t, {
      ...withSections(GOAL, DONE, PREMISE, BILLING, PAY_DATE, TODO, REFS, RISKS),
      workType: { kind: "auto", option: OPT_A },
    }),
  "f4-create-missing": (t) => create(t, MISSING_SURFACE),
  "f4-create-error": (t) => create(t, { notice: FAILED }),
  "f4-parent-dialog": (t) =>
    create(
      t,
      {},
      <ParentDialog
        open
        query="保守"
        items={PARENTS}
        parentDue={mmddWeek("2026-11-30")}
        lateNote={`この子の期限（${mmddWeek("2026-12-01")}）が親の期限（${mmddWeek("2026-11-30")}）より後です。親にしたあと、期限を 11/30 までに直してください`}
        copyChecked
      />,
    ),
  "f4-parent-none": (t) => create(t, {}, <ParentDialog open query="請求書 12月" items={[]} copyChecked />),
  "f4-parent-limit": (t) =>
    create(
      t,
      {},
      <ParentDialog open query="請求" items={LIMIT_ITEMS} parentDue={mmddWeek("2026-12-10")} copyChecked />,
    ),
  "f4-due-dialog": (t) => create(t, {}, dueDialog("create")),
  "f4-due-reason": (t) => (
    <DetailFrame
      theme={t}
      dialog={dueDialog("change", {
        month: "2026-11",
        selected: "2026-11-30",
        target: `${DUP_TARGET} ・ いまの期限 ${mmddWeek(TICKET.due_on)}`,
        notice: "期限を延ばすと、承認する人（高本）に知らせが出る",
        reason: "先方の返事が来週になると連絡があったため",
      })}
    />
  ),
  "f4-due-past": (t) =>
    create(t, { due: null }, dueDialog("create", { month: "2026-11", selected: null, dateError: PAST })),
  "f4-wt-auto": (t) => create(t, wtState({ kind: "auto", option: OPT_A })),
  "f4-wt-pick": (t) => create(t, wtState({ kind: "pick", count: 2 }), wtDialog(true)),
  "f4-wt-none": (t) => create(t, wtState({ kind: "none" })),
  "f4-dup-pick": (t) => create(t, {}, <DuplicatePickDialog open query="請求書" items={SOURCES} />),
  "f4-dup-dialog": (t) => dup(t),
  "f4-dup-error": (t) =>
    dup(
      t,
      "複製できませんでした。ネットがつながっていないか、Kaname が混み合っています。もう一度「複製して開く」を押してください",
    ),
  "f4-home-empty": home,
};

export function renderCreate(id: string, theme: Theme): ReactNode | null {
  const build = BUILDERS[id];
  return build ? build(theme) : null;
}
