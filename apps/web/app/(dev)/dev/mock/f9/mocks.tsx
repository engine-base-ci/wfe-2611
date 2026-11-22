"use client";
// 段 10（F9）の下絵の作り直し（2026-11-21・代表とのすり合わせ）。やりたいことは 1 つ：
//   AI がチケットを不備なく進められるよう、会社・部署・個人のナレッジを貯めて、AI が読んで守る。
//   本番と同じ部品（components/k・features/F9・features/F10/invite・features/F6/thread）で並べる。1 つの id ＝ 1 つの状態。
//   状態の並びは { id, no, screen, label, ticket, leaf } の順と引用符を崩さない（機械が読む）。
//   no は下絵の頁の番号（まとまり-枝）。持ち主（ticket）は葉を切るまで段 10 の親 K-69
import { BookOpen } from "lucide-react";
import type { ReactNode } from "react";
import { Button, Empty, ErrorState, Loading, NoAccess, PAGE_ERROR } from "@/components/k";
import { ApprovalsView, ReviewView } from "@/features/F9/knowledge/admin-views";
import { MustFullDialog, RaiseDialog, ShareDialog, SimilarDialog } from "@/features/F9/knowledge/dialogs";
import {
  CopyBand,
  DeclinedBand,
  PageEdit,
  PageView,
  SharedBand,
  WaitingBand,
  type PageAct,
} from "@/features/F9/knowledge/page-views";
import {
  APPROVALS,
  BROKEN,
  CONFLICTS,
  EXPENSE,
  ExpenseDoc,
  INVOICE,
  InvoiceDoc,
  MUST_COMPANY,
  MY_DISCOUNT,
  MyDiscountDoc,
  PLACE,
  QUOTE,
  QuoteDoc,
  SIMILAR,
  UNUSED,
  treeFor,
} from "@/features/F9/knowledge/samples";
import type { Theme } from "@/lib/theme";
import { KnowledgeFrame } from "./frame";
import { renderTicket } from "./ticket-mocks";
import { renderWorkspace } from "./ws-mocks";

export interface MockEntry {
  id: string;
  /** 下絵の頁の番号（まとまり-枝） */
  no: string;
  screen: "knowledge" | "tickets" | "masters" | "members";
  label: string;
  ticket: string;
  leaf: string;
}

export const MOCKS: readonly MockEntry[] = [
  {
    id: "kn-tree",
    no: "1",
    screen: "knowledge",
    label: "ナレッジ：木とページ（会社・部署・自分の棚）",
    ticket: "K-69",
    leaf: "K-69",
  },
  {
    id: "kn-write",
    no: "2",
    screen: "knowledge",
    label: "ナレッジ：ページを書いている（題名・1 行の説明・本文）",
    ticket: "K-69",
    leaf: "K-69",
  },
  { id: "kn-must", no: "3-1", screen: "knowledge", label: "必ず守る：付けた所", ticket: "K-69", leaf: "K-69" },
  { id: "kn-must-full", no: "3-2", screen: "knowledge", label: "必ず守る：上限に届いた", ticket: "K-69", leaf: "K-69" },
  { id: "kn-raise", no: "4-1", screen: "knowledge", label: "上の棚に上げる：頼む小窓", ticket: "K-69", leaf: "K-69" },
  {
    id: "kn-raise-waiting",
    no: "4-2",
    screen: "knowledge",
    label: "上の棚に上げる：承認待ち",
    ticket: "K-69",
    leaf: "K-69",
  },
  {
    id: "kn-raise-declined",
    no: "4-3",
    screen: "knowledge",
    label: "上の棚に上げる：断られた（理由つき）",
    ticket: "K-69",
    leaf: "K-69",
  },
  { id: "kn-approvals", no: "5", screen: "knowledge", label: "管理：承認する側の一覧", ticket: "K-69", leaf: "K-69" },
  { id: "kn-share", no: "6-1", screen: "knowledge", label: "部署を選んで共有：選ぶ小窓", ticket: "K-69", leaf: "K-69" },
  {
    id: "kn-shared-view",
    no: "6-2",
    screen: "knowledge",
    label: "部署を選んで共有：共有された側の見え方",
    ticket: "K-69",
    leaf: "K-69",
  },
  { id: "kn-copy", no: "7", screen: "knowledge", label: "写して直す：自分の棚の写し", ticket: "K-69", leaf: "K-69" },
  { id: "kn-similar", no: "8", screen: "knowledge", label: "似たページが出た所", ticket: "K-69", leaf: "K-69" },
  {
    id: "kn-review",
    no: "9",
    screen: "knowledge",
    label: "管理：見直すページ（使われていない・食い違い・よく破られる）",
    ticket: "K-69",
    leaf: "K-69",
  },
  { id: "kn-empty", no: "10-1", screen: "knowledge", label: "まだ 1 枚も無い", ticket: "K-69", leaf: "K-69" },
  { id: "kn-loading", no: "10-2", screen: "knowledge", label: "読み込み中", ticket: "K-69", leaf: "K-69" },
  { id: "kn-failed", no: "10-3", screen: "knowledge", label: "読めなかった", ticket: "K-69", leaf: "K-69" },
  {
    id: "kn-noaccess",
    no: "10-4",
    screen: "knowledge",
    label: "見られないページを開いた",
    ticket: "K-69",
    leaf: "K-69",
  },
  { id: "kn-drawer", no: "11", screen: "knowledge", label: "狭い幅：木は引き出し", ticket: "K-69", leaf: "K-69" },
  {
    id: "tk-guard",
    no: "12",
    screen: "tickets",
    label: "チケット：始める前の「このチケットで守る物」",
    ticket: "K-69",
    leaf: "K-69",
  },
  {
    id: "tk-opened",
    no: "13",
    screen: "tickets",
    label: "チケット：AI が開いたページがやり取りに残る",
    ticket: "K-69",
    leaf: "K-69",
  },
  {
    id: "tk-blocked",
    no: "14",
    screen: "tickets",
    label: "チケット：全部付くまで完了に進めない",
    ticket: "K-69",
    leaf: "K-69",
  },
  {
    id: "set-kinds",
    no: "15",
    screen: "masters",
    label: "設定：種別（名前・色・本文のひな形）",
    ticket: "K-69",
    leaf: "K-69",
  },
  {
    id: "set-stages",
    no: "16",
    screen: "masters",
    label: "設定：状態（名前・色・並び）",
    ticket: "K-69",
    leaf: "K-69",
  },
  {
    id: "set-fields",
    no: "17",
    screen: "masters",
    label: "設定：項目（会社が足す項目）",
    ticket: "K-69",
    leaf: "K-69",
  },
  {
    id: "mem-depts",
    no: "18",
    screen: "members",
    label: "メンバー：部署ごと → 部署を押すとメンバー",
    ticket: "K-69",
    leaf: "K-69",
  },
];

// 管理の入口に出す数（管理者の高本・営業のマネージャーの佐藤）
const ADMIN_TAKA = { approvals: 1, review: UNUSED.length + CONFLICTS.length + BROKEN.length };
const ADMIN_SATO = { approvals: APPROVALS.length, review: 3 };

const noop = (): void => undefined;
const ACTS_ADMIN: readonly PageAct[] = ["must-on", "edit"];
const ACTS_MINE: readonly PageAct[] = ["must-off", "raise", "edit"];

function invoice(theme: Theme, extra: { drawer?: boolean } = {}): ReactNode {
  return (
    <KnowledgeFrame
      theme={theme}
      viewer="taka"
      path={["会社", "経理", INVOICE.title]}
      tree={{ data: treeFor("taka"), current: "p-invoice", admin: ADMIN_TAKA, drawerOpen: Boolean(extra.drawer) }}
    >
      <PageView
        place={PLACE.invoice}
        title={INVOICE.title}
        desc={INVOICE.desc}
        acts={ACTS_ADMIN}
        must
        foot={INVOICE.foot}
      >
        <InvoiceDoc />
      </PageView>
    </KnowledgeFrame>
  );
}

function expense(theme: Theme, o: { must: boolean; dialog?: ReactNode }): ReactNode {
  return (
    <KnowledgeFrame
      theme={theme}
      viewer="taka"
      path={["会社", "経理", EXPENSE.title]}
      tree={{ data: treeFor("taka", o.must ? { must: ["p-expense"] } : {}), current: "p-expense", admin: ADMIN_TAKA }}
      dialog={o.dialog}
    >
      <PageView
        place={PLACE.expense}
        title={EXPENSE.title}
        desc={EXPENSE.desc}
        acts={o.must ? ACTS_ADMIN : ["must-off", "edit"]}
        must={o.must}
        foot={EXPENSE.foot}
      >
        <ExpenseDoc />
      </PageView>
    </KnowledgeFrame>
  );
}

/** 鈴木さんの自分の棚のページ（上の棚に上げる 3 つの状態） */
function myDiscount(
  theme: Theme,
  o: { mark?: "waiting" | "declined"; bands?: ReactNode; dialog?: ReactNode },
): ReactNode {
  return (
    <KnowledgeFrame
      theme={theme}
      viewer="suzu"
      path={["自分", MY_DISCOUNT.title]}
      tree={{ data: treeFor("suzu", o.mark ? { marks: { "p-my-discount": o.mark } } : {}), current: "p-my-discount" }}
      dialog={o.dialog}
    >
      <PageView
        place={PLACE.mine}
        title={MY_DISCOUNT.title}
        desc={MY_DISCOUNT.desc}
        acts={o.mark === "waiting" ? ["must-off", "edit"] : ACTS_MINE}
        bands={o.bands}
        foot={MY_DISCOUNT.foot}
      >
        <MyDiscountDoc />
      </PageView>
    </KnowledgeFrame>
  );
}

function quote(theme: Theme, viewer: "sato" | "tana", dialog?: ReactNode): ReactNode {
  const shared = viewer === "tana";
  return (
    <KnowledgeFrame
      theme={theme}
      viewer={viewer}
      path={["部署", "営業", "見積もり", QUOTE.title]}
      tree={{ data: treeFor(viewer), current: "p-quote", ...(shared ? {} : { admin: ADMIN_SATO }) }}
      dialog={dialog}
    >
      <PageView
        place={PLACE.quote}
        title={QUOTE.title}
        desc={QUOTE.desc}
        acts={shared ? ["copy"] : ["must-off", "raise", "share", "edit"]}
        bands={shared ? <SharedBand from="営業" writer="営業のマネージャー（佐藤 花子さん）" /> : undefined}
        foot={QUOTE.foot}
      >
        <QuoteDoc />
      </PageView>
    </KnowledgeFrame>
  );
}

function writing(theme: Theme, o: { title: string; desc: string; fresh?: boolean; dialog?: ReactNode }): ReactNode {
  return (
    <KnowledgeFrame
      theme={theme}
      viewer="suzu"
      path={["自分", o.title]}
      tree={
        o.fresh
          ? { data: treeFor("suzu", { myExtra: { id: "p-new", title: o.title } }), current: "p-new" }
          : { data: treeFor("suzu"), current: "p-my-discount" }
      }
      dialog={o.dialog}
    >
      <PageEdit place={PLACE.mine} title={o.title} desc={o.desc} saved="自動で保存しました（10:42）">
        <MyDiscountDoc writing />
      </PageEdit>
    </KnowledgeFrame>
  );
}

/** 本文の場所に、空・読み込み・失敗・見られない を出す */
function stateOnly(theme: Theme, kind: "empty" | "loading" | "failed" | "noaccess"): ReactNode {
  const viewer = kind === "noaccess" ? "suzu" : "taka";
  return (
    <KnowledgeFrame
      theme={theme}
      viewer={viewer}
      path={kind === "empty" ? [] : kind === "noaccess" ? ["部署", "受託開発"] : ["会社", "経理"]}
      tree={{
        data: treeFor(viewer, kind === "empty" ? { empty: true } : {}),
        state: kind === "loading" ? "loading" : "ready",
        ...(viewer === "taka" && kind !== "loading" ? { admin: { approvals: 0, review: 0 } } : {}),
      }}
    >
      {kind === "empty" ? (
        <Empty
          title="まだページがありません"
          icon={<BookOpen size={28} />}
          action={<Button>最初のページを書く</Button>}
        >
          会社のやり方・気をつけることを、ページに書いて貯めます。AI がチケットを進めるときに読んで、守ります。
        </Empty>
      ) : (
        <div className="k-f9-card">
          {kind === "loading" ? (
            <Loading delayMs={0} />
          ) : kind === "failed" ? (
            <ErrorState code={PAGE_ERROR.loadFailed} acts={[noop]} />
          ) : (
            <NoAccess acts={[noop]} />
          )}
        </div>
      )}
    </KnowledgeFrame>
  );
}

function admin(theme: Theme, list: "approvals" | "review"): ReactNode {
  const viewer = list === "approvals" ? "sato" : "taka";
  return (
    <KnowledgeFrame
      theme={theme}
      viewer={viewer}
      path={["管理", list === "approvals" ? "承認待ち" : "見直すページ"]}
      tree={{
        data: treeFor(viewer),
        admin: list === "approvals" ? ADMIN_SATO : ADMIN_TAKA,
        view: "admin",
        adminList: list,
      }}
    >
      {list === "approvals" ? (
        <ApprovalsView items={APPROVALS} />
      ) : (
        <ReviewView unused={UNUSED} conflicts={CONFLICTS} broken={BROKEN} />
      )}
    </KnowledgeFrame>
  );
}

export function MockView({ id, theme }: { id: string; theme: Theme }): ReactNode {
  switch (id) {
    case "kn-tree":
      return invoice(theme);
    case "kn-drawer":
      return invoice(theme, { drawer: true });
    case "kn-write":
      return writing(theme, { title: MY_DISCOUNT.title, desc: MY_DISCOUNT.desc });
    case "kn-must":
      return expense(theme, { must: true });
    case "kn-must-full":
      return expense(theme, {
        must: false,
        dialog: (
          <MustFullDialog shelf="会社" limit={15} target={`会社 › 経理 › ${EXPENSE.title}`} pages={MUST_COMPANY} />
        ),
      });
    case "kn-raise":
      return myDiscount(theme, {
        dialog: (
          <RaiseDialog
            target={`自分 › ${MY_DISCOUNT.title}`}
            to="営業"
            approver="佐藤 花子さん（営業のマネージャー）"
            folders={["営業（いちばん上）", "見積もり"]}
            folder="見積もり"
            message="新しく入った人にも同じ返し方をしてほしいので、営業の棚に上げたいです"
          />
        ),
      });
    case "kn-raise-waiting":
      return myDiscount(theme, {
        mark: "waiting",
        bands: <WaitingBand to="営業" who="佐藤 花子さん（営業のマネージャー）" at="11/21 16:20" />,
      });
    case "kn-raise-declined":
      return myDiscount(theme, {
        mark: "declined",
        bands: (
          <DeclinedBand
            to="営業"
            who="佐藤 花子さん（営業のマネージャー）"
            at="11/22 09:10"
            reason="営業 › 見積もり に「値引きの決まり」があります。「5% まで」の所だけ、そのページに足してください。"
          />
        ),
      });
    case "kn-approvals":
      return admin(theme, "approvals");
    case "kn-review":
      return admin(theme, "review");
    case "kn-share":
      return quote(
        theme,
        "sato",
        <ShareDialog
          target={`部署：営業 › 見積もり › ${QUOTE.title}`}
          from="営業"
          depts={[
            { code: "JD", name: "受託開発", manager: "田中 美咲さん", checked: true },
            { code: "KR", name: "経理", manager: "山口 恵さん", checked: false },
            { code: "HM", name: "法務", manager: "木下 浩さん", checked: true, state: "共有している" },
          ]}
        />,
      );
    case "kn-shared-view":
      return quote(theme, "tana");
    case "kn-copy":
      return (
        <KnowledgeFrame
          theme={theme}
          viewer="suzu"
          path={["自分", "請求書の送り方（自分用）"]}
          tree={{ data: treeFor("suzu"), current: "p-invoice-copy" }}
        >
          <PageView
            place={PLACE.mine}
            title="請求書の送り方（自分用）"
            desc="請求書を送る前の確かめに、自分の担当の取引先の分を足したもの。"
            acts={["must-off", "edit"]}
            bands={<CopyBand from="会社 › 経理 の「請求書の送り方」" must />}
            foot="写した：11/19 ・ 最後に直した：鈴木 一郎 11/20 ・ 版 2"
          >
            <InvoiceDoc />
          </PageView>
        </KnowledgeFrame>
      );
    case "kn-similar":
      return writing(theme, {
        title: "請求書を送る手順",
        desc: "請求書を送るときの順番と、気をつけること。",
        fresh: true,
        dialog: <SimilarDialog when="save" target="自分 › 請求書を送る手順" pages={SIMILAR} />,
      });
    case "kn-empty":
      return stateOnly(theme, "empty");
    case "kn-loading":
      return stateOnly(theme, "loading");
    case "kn-failed":
      return stateOnly(theme, "failed");
    case "kn-noaccess":
      return stateOnly(theme, "noaccess");
    default:
      return renderTicket(id, theme) ?? renderWorkspace(id, theme) ?? <p>この状態はまだありません：{id}</p>;
  }
}
