"use client";
// 運営：公開の審査 /ops/review（K-2011・D-027・D-074.4・D-077.3）。見た目だけ（値は props・口は呼ばない）
//   ワークスペースが自分で「公開する」と決めたテンプレ・担当業務を、全部のワークスペースをまたいで並べる入口。
//   匿名化を 4 つの観点で確かめ、承認して公開する・置き換えを頼んで差し戻す・却下する。承認の前には確かめの小窓（Confirm）、
//   差し戻す・却下するは理由を書く小窓（Dialog）を挟む
//   形は三画面（features/V2/detail.tsx の Panes）：左に出されたものの一覧（今の運営の画面と同じ表・状態の札と探す欄＝features/V2/ops-list.tsx の OpsList）、
//   右に選んだ 1 件（Detail：何の件か → 何を決めるか → 匿名化の確かめ → 公開したらどうなるか → この件の動き。押す物は下の端）。
//   1023 以下は一覧 → 行を押すと中身 →「一覧へ」
import { Check, Undo2, X } from "lucide-react";
import { Badge, Button, Checkbox, Confirm, Dialog } from "@/components/k";
import { Empty, PageBody, PageHeader } from "@/components/k";
import { TextArea, TextLink, type BadgeTone } from "@/components/k";
import { type RespColumn } from "@/features/F12/shared/resp-table";
import { Detail, DetailSection, Facts, Lanes, Panes, Paper } from "@/features/V2/detail";
import { type StepData, type TagData } from "@/features/V2/detail";
import { OpsList, type OpsFilter } from "@/features/V2/ops-list";
import { Meter, Note, Stack, Text } from "@/features/V2/parts";
import "./ops-review.css";

/** 一覧の絞り込み（状態の札）：審査待ち・承認した・却下した */
export type ReviewTab = "waiting" | "approved" | "rejected";
export type ReviewKind = "テンプレ" | "担当業務";
/** 開いている小窓：承認の確かめ・差し戻す（頼む中身）・却下する（理由） */
export type ReviewDialog = "approve" | "return" | "reject";

/** 一覧の 1 行（審査待ち・承認した・却下したを同じ表に出す） */
export interface ReviewRow {
  id: string;
  name: string;
  status: ReviewTab;
  /** この行の中身を開く道 */
  href: string;
  /** 出したワークスペース。承認したものは匿名の出どころ（「受託開発の会社」） */
  workspace: string;
  /** 出したワークスペースの詳細の道（承認したものは匿名なので持たない） */
  workspaceHref?: string;
  kind: ReviewKind;
  /** 結果の短い字：審査待ち＝機械が見た匿名化の結果／承認した＝使っているワークスペースの数／却下した＝理由 */
  result: string;
  resultTone?: BadgeTone;
  /** 出した日・公開した日・却下した日 */
  at: string;
}
export interface CheckItem {
  id: string;
  title: string;
  /** 機械が見た結果と、残っている所 */
  note: string;
  ok: boolean;
}
/** 選んだ 1 件の中身 */
export interface CheckTarget {
  id: string;
  name: string;
  workspace: string;
  status: ReviewTab;
  tags: readonly TagData[];
  /** 何を決めるか・次の一手（題名のすぐ下の 1 行） */
  ask: string;
  facts: readonly { k: string; v: string; href?: string }[];
  /** 匿名化の 4 つの観点（審査待ちだけ） */
  items?: readonly CheckItem[];
  /** 公開したらどうなるか（項目と中身） */
  after?: readonly { k: string; v: string }[];
  /** 却下の理由（却下したものだけ） */
  reason?: string;
  /** この件の動き（誰が・いつ・何を） */
  log: readonly StepData[];
}
export interface OpsReviewViewProps {
  tab: ReviewTab;
  rows: readonly ReviewRow[];
  /** 選んだ 1 件（選んでいなければ null） */
  target: CheckTarget | null;
  /** 1023 以下でどちらを出すか（一覧 → 行を押すと中身）。広い幅は両方出る */
  mview: "list" | "detail";
  /** 中身から一覧へ戻る道（1023 以下） */
  backHref: string;
  dialog?: ReviewDialog | null;
  /** 小窓に書いた字（差し戻すときに頼む中身・却下の理由） */
  message?: string;
  onCheck?: (itemId: string, ok: boolean) => void;
  onAsk?: (dialog: ReviewDialog) => void;
  onMessage?: (text: string) => void;
  onDecide?: (dialog: ReviewDialog) => void;
  onClose?: () => void;
}

const noop = () => undefined;

/** 審査の判定（審査待ち・承認した・却下した）の札。チケットの状態ではないので、色は選ぶマスタを持たず決まった色で出す */
const VERDICT: Record<ReviewTab, { label: string; tone: BadgeTone }> = {
  waiting: { label: "審査待ち", tone: "warning" },
  approved: { label: "承認した", tone: "success" },
  rejected: { label: "却下した", tone: "neutral" },
};
function VerdictBadge({ of }: { of: ReviewTab }) {
  const v = VERDICT[of];
  return <Badge tone={v.tone}>{v.label}</Badge>;
}

const STATUS_FILTERS: readonly OpsFilter<ReviewRow>[] = (["waiting", "approved", "rejected"] as const).map((s) => ({
  key: s,
  label: VERDICT[s].label,
  test: (r: ReviewRow) => r.status === s,
}));

const ROW_COLUMNS: RespColumn<ReviewRow>[] = [
  {
    key: "name",
    header: "出されたもの",
    card: "title",
    cell: (r) => (
      <a className="k-link" href={r.href}>
        {r.name}
      </a>
    ),
  },
  {
    key: "workspace",
    header: "ワークスペース",
    cell: (r) => (r.workspaceHref ? <TextLink href={r.workspaceHref}>{r.workspace}</TextLink> : r.workspace),
  },
  { key: "kind", header: "種類", nowrap: true, cell: (r) => <Badge>{r.kind}</Badge> },
  {
    key: "status",
    header: "状態",
    nowrap: true,
    cell: (r) => <VerdictBadge of={r.status} />,
  },
  {
    key: "result",
    header: "匿名化・結果",
    cell: (r) => (r.resultTone ? <Badge tone={r.resultTone}>{r.result}</Badge> : r.result),
  },
  { key: "at", header: "日付", nowrap: true, cell: (r) => r.at },
];

/** 選んだ 1 件：何の件か → 何を決めるか → 匿名化の確かめ → 公開したらどうなるか → この件の動き。押す物は下の端に残る */
function ReviewDetail({ p, target }: { p: OpsReviewViewProps; target: CheckTarget }) {
  const items = target.items ?? [];
  const left = items.filter((i) => !i.ok).length;
  const acts =
    target.status === "waiting" ? (
      <>
        <Button icon={<Check size={14} />} disabled={left > 0} onClick={() => p.onAsk?.("approve")}>
          承認して公開する
        </Button>
        <Button variant="outlined" icon={<Undo2 size={14} />} onClick={() => p.onAsk?.("return")}>
          置き換えを頼んで差し戻す
        </Button>
        <Button variant="ghost" icon={<X size={14} />} onClick={() => p.onAsk?.("reject")}>
          却下する
        </Button>
      </>
    ) : undefined;
  return (
    <Detail tags={target.tags} title={target.name} ask={target.ask} {...(acts ? { acts } : {})}>
      <DetailSection title="この件について">
        <Facts
          items={target.facts.map((f) => ({ k: f.k, v: f.href ? <TextLink href={f.href}>{f.v}</TextLink> : f.v }))}
        />
      </DetailSection>
      {items.length > 0 ? (
        <DetailSection title="匿名化の確かめ">
          <Meter
            label="印が付いた観点"
            value={items.length - left}
            max={items.length}
            text={`${items.length - left} / ${items.length}`}
            {...(left === 0 ? { tone: "success" as const } : {})}
          />
          <Stack gap="sm">
            {items.map((i) => (
              <Checkbox
                key={i.id}
                name="anonymize"
                value={i.id}
                checked={i.ok}
                description={i.note}
                onChange={(e) => p.onCheck?.(i.id, e.target.checked)}
              >
                {i.title}
              </Checkbox>
            ))}
          </Stack>
          {left > 0 ? <Note>{`あと ${left} つに印が付くと、承認して公開できます。`}</Note> : null}
        </DetailSection>
      ) : null}
      {target.reason ? (
        <DetailSection title="却下の理由">
          <Paper>
            <Text>{target.reason}</Text>
          </Paper>
        </DetailSection>
      ) : null}
      {target.after ? (
        <DetailSection title="公開したらどうなるか">
          <Facts items={target.after} />
        </DetailSection>
      ) : null}
      <DetailSection title="この件の動き">
        <Lanes label="この件の動き" log={target.log} />
      </DetailSection>
    </Detail>
  );
}

/** 差し戻す・却下するの小窓（理由を書く）と、承認の確かめ */
function ReviewDialogs({ p, target }: { p: OpsReviewViewProps; target: CheckTarget }) {
  const close = (open: boolean) => {
    if (!open) p.onClose?.();
  };
  if (p.dialog === "approve")
    return (
      <Confirm
        open
        tone="primary"
        title="承認して公開しますか"
        description={`「${target.name}」を、全部のワークスペースが使える形で公開します。出どころは匿名で出ます。`}
        caution={["公開した版は固定されます。出したワークスペースが後で直しても、公開した中身は変わりません。"]}
        confirmLabel="承認して公開する"
        onOpenChange={close}
        onConfirm={() => p.onDecide?.("approve")}
      />
    );
  if (p.dialog !== "return" && p.dialog !== "reject") return null;
  const back = p.dialog === "return";
  return (
    <Dialog
      open
      title={back ? "置き換えを頼んで差し戻す" : "却下する"}
      target={`${target.name} ・ ${target.workspace}`}
      onOpenChange={close}
      actions={
        <>
          <Button variant="outlined" onClick={p.onClose ?? noop}>
            やめる
          </Button>
          <Button variant={back ? "primary" : "danger"} onClick={() => p.onDecide?.(back ? "return" : "reject")}>
            {back ? "差し戻す" : "却下する"}
          </Button>
        </>
      }
    >
      <TextArea
        name="message"
        required
        rows={4}
        label={back ? "頼むこと" : "理由"}
        description={
          back
            ? "出したワークスペースの管理者に届きます。直して出し直すと、また審査待ちに入ります。"
            : "出したワークスペースの管理者に届きます。却下したものは「却下した」に残ります。"
        }
        value={p.message ?? ""}
        onChange={(e) => p.onMessage?.(e.target.value)}
      />
    </Dialog>
  );
}

export function OpsReviewView(p: OpsReviewViewProps) {
  const picked = p.target?.id;
  return (
    <PageBody labelledBy="ops-review-title" fixed>
      <PageHeader
        id="ops-review-title"
        title="公開の審査"
        sub="ワークスペースが自分で「公開する」と決めたものの匿名化を確かめ、公開してよいかを決める所です。自動では集めません"
      />
      {p.rows.length === 0 ? (
        <Empty title="審査を待っているものはありません">
          ワークスペースがテンプレか担当業務を「公開する」と決めると、ここに並びます。
        </Empty>
      ) : (
        <div className="k-fixed k-v2opsrev">
          <Panes
            label="公開の審査"
            wide
            mview={p.mview}
            back={p.backHref}
            list={
              <div className="k-v2d-pane-top">
                <OpsList
                  caption="審査に出されたもの"
                  name="review"
                  columns={ROW_COLUMNS}
                  rows={p.rows}
                  rowKey={(r) => r.id}
                  rowAttrs={(r) => ({ "data-picked": r.id === picked ? "" : undefined })}
                  filters={STATUS_FILTERS}
                  filtersLabel="状態"
                  filter={p.tab}
                  find="出されたもの・ワークスペースで探す"
                  text={(r) => `${r.name} ${r.workspace} ${r.kind} ${r.result}`}
                />
              </div>
            }
            detail={p.target ? <ReviewDetail p={p} target={p.target} /> : <Note>行を選ぶと、ここに中身が出ます。</Note>}
          />
        </div>
      )}
      {p.target ? <ReviewDialogs p={p} target={p.target} /> : null}
    </PageBody>
  );
}
