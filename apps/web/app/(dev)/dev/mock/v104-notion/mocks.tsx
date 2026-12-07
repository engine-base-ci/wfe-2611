"use client";
// v1.0.4 の下絵：チケットの詳細を Notion の頁の作法に寄せる（代表の要望・R15）。部品先行（design-system §8）：
//   題名・属性の並び・本文の行・「/」の小窓・字を選んだ帯は features/F4/doc/notion、選ぶ欄と日付は components/k の KSelect・DateField（D2）、
//   右の窓・中央の窓は features/F4/ticket-peek（R6・R11）。窓の後ろには段 8 の下絵（自分に関わるもの f7-mine）を敷く。
//   1 つの id ＝ 1 つの状態。状態の並びは { id, screen, label, ticket, leaf } の順と引用符を崩さない（機械が読む）
import { useRouter } from "next/navigation";
import type { ReactNode } from "react";
import { Button, Confirm, Radio, RadioGroup, Shell, Toaster, type Crumb } from "@/components/k";
import {
  NotionDetailPage,
  NotionTicket,
  TITLE,
  type DocMode,
  type OpenProp,
} from "@/features/F4/doc/notion/notion-parts";
import { NotionDetailSkeleton } from "@/features/F4/doc/notion/notion-skeleton";
import { TicketPeek, type PeekPlace } from "@/features/F4/ticket-peek/ticket-peek";
import { GROUPS, NOOP } from "@/features/F7/saved/sample";
import type { Theme } from "@/lib/theme";
import { MOCKS as F7_MOCKS } from "../f7/mocks";

export interface MockEntry {
  id: string;
  screen: "tickets";
  label: string;
  ticket: string;
  leaf: string;
}

// prettier-ignore
export const MOCKS: readonly MockEntry[] = [
  { id: "v104-notion-page", screen: "tickets", label: "詳細の頁（大きな題名・属性の並び・本文・やり取り）", ticket: "K-1454", leaf: "K-1454" },
  { id: "v104-notion-side", screen: "tickets", label: "右の窓", ticket: "K-1454", leaf: "K-1454" },
  { id: "v104-notion-center", screen: "tickets", label: "中央の窓", ticket: "K-1454", leaf: "K-1454" },
  { id: "v104-notion-slash", screen: "tickets", label: "行の頭で「/」を打った（部品の小窓）", ticket: "K-1452", leaf: "K-1452" },
  { id: "v104-notion-bubble", screen: "tickets", label: "字を選んで小さな帯が浮いた", ticket: "K-1451", leaf: "K-1451" },
  { id: "v104-notion-hover", screen: "tickets", label: "確認項目の行にホバー（＋・⋮⋮）", ticket: "K-1453", leaf: "K-1453" },
  { id: "v104-notion-prop-stage", screen: "tickets", label: "属性の「状態」を押して開いた", ticket: "K-1455", leaf: "K-1455" },
  { id: "v104-notion-prop-due", screen: "tickets", label: "属性の「期限」を押して開いた", ticket: "K-1455", leaf: "K-1455" },
  { id: "v104-notion-side-slash", screen: "tickets", label: "右の窓の中で「/」を打った", ticket: "K-1452", leaf: "K-1452" },
  { id: "v104-notion-center-bubble", screen: "tickets", label: "中央の窓の中で字を選んだ", ticket: "K-1451", leaf: "K-1451" },
  { id: "v104-notion-create", screen: "tickets", label: "チケットを作る（道具の帯なし・題名と属性と本文）", ticket: "K-1460", leaf: "K-1460" },
  { id: "v104-notion-specs", screen: "tickets", label: "確認項目（済は線で消す・足した直後の行にホバーで＋と⋮⋮・＋ 確認項目を足す）", ticket: "K-1459", leaf: "K-1459" },
  { id: "v104-notion-title-edit", screen: "tickets", label: "題名を直している最中（入力の印）と種別の選ぶ欄を開いた", ticket: "K-1458", leaf: "K-1458" },
  { id: "v104-notion-loading", screen: "tickets", label: "詳細の頁を読み込んでいる間（題名・属性の並び・本文・右のパネルの形の棒）", ticket: "K-1482", leaf: "K-1482" },
  { id: "v104-notion-move-children", screen: "tickets", label: "子のあるチケットをほかのグループへ移す：移し方を選ぶ小窓を開いた", ticket: "K-1501", leaf: "K-1501" },
];

const BASE = "/dev/mock/v104-notion";
const at = (id: string): string => `${BASE}/${id}`;

function Frame({ theme, crumbs, children }: { theme: Theme; crumbs: Crumb[]; children: ReactNode }) {
  return (
    <Toaster>
      <Shell
        role="R1"
        screen="tickets"
        crumbs={crumbs}
        workspace={{ name: "ENGINE BASE", initial: "E" }}
        member={{ name: "高本", initial: "高" }}
        groups={GROUPS}
        badges={{ approvals: 2 }}
        notices={3}
        bridgeConnected
        theme={theme}
        onCreate={NOOP}
      >
        {children}
      </Shell>
    </Toaster>
  );
}

/** 詳細の頁（広い画面は 2 列・1023 以下は 1 列・answer=995d11b3a16a） */
function NotionPage({
  theme,
  mode = "read",
  open = null,
  titleEditing = false,
}: {
  theme: Theme;
  mode?: DocMode;
  open?: OpenProp;
  titleEditing?: boolean;
}) {
  return (
    <Frame theme={theme} crumbs={[{ label: "チケット", href: "/tickets" }, { label: "EG-128" }]}>
      <NotionDetailPage mode={mode} open={open} titleEditing={titleEditing} />
    </Frame>
  );
}

/** 右の窓・中央の窓（後ろは段 8 の下絵の自分に関わるもの） */
function NotionPeek({ theme, place, mode = "read" }: { theme: Theme; place: PeekPlace; mode?: DocMode }) {
  const router = useRouter();
  const back = F7_MOCKS.find((m) => m.id === "f7-mine");
  return (
    <>
      {back ? back.render(theme) : null}
      <TicketPeek
        place={place}
        open
        onOpenChange={(o) => {
          if (!o) router.push("/dev/mock/f7/f7-mine" as never);
        }}
        onExpand={() => router.push(at("v104-notion-center") as never)}
        pageHref={at("v104-notion-page")}
        label={`EG-128 ${TITLE}`}
      >
        <NotionTicket compact mode={mode} />
      </TicketPeek>
    </>
  );
}

/** チケットを作る：題名は空の案内・番号と操作の行は無い・本文は空の行（「/」の案内）・足に作る */
function NotionCreate({ theme }: { theme: Theme }) {
  return (
    <Frame theme={theme} crumbs={[{ label: "チケット", href: "/tickets" }, { label: "チケットを作る" }]}>
      <div className="k-root">
        <NotionTicket
          title=""
          mode="empty"
          activity={false}
          creating
          foot={
            <>
              <Button variant="outlined">下書きのまま閉じる</Button>
              <Button>作る</Button>
            </>
          }
        />
      </div>
    </Frame>
  );
}

/** 子のあるチケットの「グループ」でほかのグループを選んだ：移し方を選ぶ小窓（K-1501〔K-1499 から画面を切り出した〕・answer=391710f74fb2・D-128.214）。
 *  共通の Confirm に共通の RadioGroup を入れる。開いたときはどちらも選ばない・選ぶまで「移す」は押せない。後ろは詳細の頁 */
function MoveChildren({ theme }: { theme: Theme }) {
  return (
    <>
      <NotionPage theme={theme} />
      <Confirm
        title="子のチケットが 2 件あります。どう移しますか？"
        confirmLabel="移す"
        tone="primary"
        open
        onOpenChange={NOOP}
        onConfirm={NOOP}
        confirmDisabled
      >
        <RadioGroup legend="移し方" name="move-children" size="sm">
          <Radio value="with">子も一緒に移す</Radio>
          <Radio value="only">このチケットだけ移す</Radio>
        </RadioGroup>
      </Confirm>
    </>
  );
}

export function MockView({ id, theme }: { id: string; theme: Theme }) {
  switch (id) {
    case "v104-notion-page":
      return <NotionPage theme={theme} />;
    case "v104-notion-side":
      return <NotionPeek theme={theme} place="side" />;
    case "v104-notion-center":
      return <NotionPeek theme={theme} place="center" />;
    case "v104-notion-slash":
      return <NotionPage theme={theme} mode="slash" />;
    case "v104-notion-bubble":
      return <NotionPage theme={theme} mode="bubble" />;
    case "v104-notion-hover":
      return <NotionPage theme={theme} mode="hover" />;
    case "v104-notion-prop-stage":
      return <NotionPage theme={theme} open="stage" />;
    case "v104-notion-prop-due":
      return <NotionPage theme={theme} open="due" />;
    case "v104-notion-side-slash":
      return <NotionPeek theme={theme} place="side" mode="slash" />;
    case "v104-notion-center-bubble":
      return <NotionPeek theme={theme} place="center" mode="bubble" />;
    case "v104-notion-specs":
      return <NotionPage theme={theme} mode="specs" />;
    case "v104-notion-title-edit":
      return <NotionPage theme={theme} open="kind" titleEditing />;
    case "v104-notion-loading":
      return (
        <Frame theme={theme} crumbs={[{ label: "チケット", href: "/tickets" }, { label: "EG-128" }]}>
          <NotionDetailSkeleton />
        </Frame>
      );
    case "v104-notion-create":
      return <NotionCreate theme={theme} />;
    case "v104-notion-move-children":
      return <MoveChildren theme={theme} />;
    default:
      return <p>この状態はまだありません：{id}</p>;
  }
}
