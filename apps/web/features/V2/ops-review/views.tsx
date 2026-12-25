"use client";
// 運営：公開の審査 /ops/review（K-2011・D-027・D-074.4・D-077.3）。見た目だけ（値は props・口は呼ばない）
//   ワークスペースが自分で「公開する」と決めたテンプレ・担当業務を、全部のワークスペースをまたいで並べる入口。
//   匿名化を 4 つの観点で確かめ、承認して公開する・置き換えを頼んで差し戻す・却下する。承認の前には確かめの小窓（Confirm）、
//   差し戻す・却下するは理由を書く小窓（Dialog）を挟む
import { Check, Undo2, X } from "lucide-react";
import { Badge, Button, Checkbox, Confirm, Dialog } from "@/components/k";
import { Empty, PageBody, PageHeader, Row, Tabs } from "@/components/k";
import { TextArea, TextLink, type BadgeTone } from "@/components/k";
import { RespTable, type RespColumn } from "@/features/F12/shared/resp-table";
import { Card, KV, Note, Split, Stack } from "@/features/V2/parts";

export type ReviewTab = "waiting" | "check" | "approved" | "rejected";
export type ReviewKind = "テンプレ" | "担当業務";
/** 開いている小窓：承認の確かめ・差し戻す（頼む中身）・却下する（理由） */
export type ReviewDialog = "approve" | "return" | "reject";

export interface WaitingRow {
  id: string;
  name: string;
  workspace: string;
  /** 出したワークスペースの詳細の道 */
  workspaceHref: string;
  kind: ReviewKind;
  /** 機械が見た匿名化の結果（「固有の名前 2 か所」など） */
  anonymized: string;
  anonymizedTone: BadgeTone;
  at: string;
}
export interface CheckItem {
  id: string;
  title: string;
  /** 機械が見た結果と、残っている所 */
  note: string;
  ok: boolean;
}
export interface CheckTarget {
  id: string;
  name: string;
  workspace: string;
  kind: ReviewKind;
  items: readonly CheckItem[];
  /** 公開したらどうなるか（項目と中身） */
  after: readonly { k: string; v: string }[];
}
export interface ApprovedRow {
  id: string;
  name: string;
  /** 匿名の出どころ（「受託開発の会社」） */
  source: string;
  kind: ReviewKind;
  using: number;
  at: string;
}
export interface RejectedRow {
  id: string;
  name: string;
  workspace: string;
  reason: string;
  at: string;
}
export interface OpsReviewViewProps {
  tab: ReviewTab;
  onTab?: (tab: ReviewTab) => void;
  waiting: readonly WaitingRow[];
  /** 匿名化を確かめている 1 件（選んでいなければ null） */
  target: CheckTarget | null;
  approved: readonly ApprovedRow[];
  rejected: readonly RejectedRow[];
  dialog?: ReviewDialog | null;
  /** 小窓に書いた字（差し戻すときに頼む中身・却下の理由） */
  message?: string;
  onPick?: (id: string) => void;
  onCheck?: (itemId: string, ok: boolean) => void;
  onAsk?: (dialog: ReviewDialog) => void;
  onMessage?: (text: string) => void;
  onDecide?: (dialog: ReviewDialog) => void;
  onClose?: () => void;
}

const noop = () => undefined;

function waitingColumns(onPick: OpsReviewViewProps["onPick"]): RespColumn<WaitingRow>[] {
  return [
    { key: "name", header: "出したもの", card: "title", cell: (r) => r.name },
    {
      key: "workspace",
      header: "ワークスペース",
      cell: (r) => <TextLink href={r.workspaceHref}>{r.workspace}</TextLink>,
    },
    { key: "kind", header: "種類", nowrap: true, cell: (r) => <Badge>{r.kind}</Badge> },
    {
      key: "anonymized",
      header: "匿名化",
      nowrap: true,
      cell: (r) => <Badge tone={r.anonymizedTone}>{r.anonymized}</Badge>,
    },
    { key: "at", header: "出した日", nowrap: true, cell: (r) => r.at },
    {
      key: "act",
      header: "操作",
      card: "action",
      cell: (r) => (
        <Button size="sm" variant="outlined" aria-label={`${r.name} を審査する`} onClick={() => onPick?.(r.id)}>
          審査する
        </Button>
      ),
    },
  ];
}

const APPROVED_COLUMNS: RespColumn<ApprovedRow>[] = [
  { key: "name", header: "公開したもの", card: "title", cell: (r) => r.name },
  { key: "source", header: "出どころ（匿名）", cell: (r) => r.source },
  { key: "kind", header: "種類", nowrap: true, cell: (r) => <Badge>{r.kind}</Badge> },
  { key: "using", header: "使っているワークスペース", num: true, cell: (r) => r.using },
  { key: "at", header: "公開した日", nowrap: true, cell: (r) => r.at },
];

const REJECTED_COLUMNS: RespColumn<RejectedRow>[] = [
  { key: "name", header: "却下したもの", card: "title", cell: (r) => r.name },
  { key: "workspace", header: "ワークスペース", cell: (r) => r.workspace },
  { key: "reason", header: "理由", cell: (r) => r.reason },
  { key: "at", header: "却下した日", nowrap: true, cell: (r) => r.at },
];

function CheckPanel({ p, target }: { p: OpsReviewViewProps; target: CheckTarget }) {
  const left = target.items.filter((i) => !i.ok).length;
  return (
    <Split
      main={
        <Card title="匿名化の確かめ" acts={<Badge>{target.kind}</Badge>}>
          <Note>{`${target.name} ・ ${target.workspace}`}</Note>
          <Stack gap="sm">
            {target.items.map((i) => (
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
          <Row>
            <Button icon={<Check size={14} />} disabled={left > 0} onClick={() => p.onAsk?.("approve")}>
              承認して公開する
            </Button>
            <Button variant="outlined" icon={<Undo2 size={14} />} onClick={() => p.onAsk?.("return")}>
              置き換えを頼んで差し戻す
            </Button>
            <Button variant="ghost" icon={<X size={14} />} onClick={() => p.onAsk?.("reject")}>
              却下する
            </Button>
          </Row>
        </Card>
      }
      side={
        <Card title="公開したらどうなるか">
          <KV items={target.after} />
        </Card>
      }
    />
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
  return (
    <PageBody labelledBy="ops-review-title">
      <PageHeader
        id="ops-review-title"
        title="公開の審査"
        sub="ワークスペースが自分で「公開する」と決めたものだけが並びます。自動では集めません"
      />
      <Stack>
        <Tabs
          label="公開の審査の中"
          value={p.tab}
          onValueChange={(v) => p.onTab?.(v as ReviewTab)}
          items={[
            {
              value: "waiting",
              label: p.waiting.length > 0 ? `審査待ち ${p.waiting.length}` : "審査待ち",
              panel:
                p.waiting.length === 0 ? (
                  <Empty title="審査を待っているものはありません">
                    ワークスペースがテンプレか担当業務を「公開する」と決めると、ここに並びます。
                  </Empty>
                ) : (
                  <RespTable
                    stack="wide"
                    caption="審査待ち"
                    columns={waitingColumns(p.onPick)}
                    rows={[...p.waiting]}
                    rowKey={(r) => r.id}
                  />
                ),
            },
            {
              value: "check",
              label: "匿名化の確かめ",
              panel: p.target ? (
                <CheckPanel p={p} target={p.target} />
              ) : (
                <Empty title="確かめるものを選んでいません">「審査待ち」の行の「審査する」から開きます。</Empty>
              ),
            },
            {
              value: "approved",
              label: `承認した ${p.approved.length}`,
              panel:
                p.approved.length === 0 ? (
                  <Empty title="まだ公開したものはありません" />
                ) : (
                  <RespTable
                    caption="承認して公開したもの"
                    columns={APPROVED_COLUMNS}
                    rows={[...p.approved]}
                    rowKey={(r) => r.id}
                  />
                ),
            },
            {
              value: "rejected",
              label: `却下した ${p.rejected.length}`,
              panel:
                p.rejected.length === 0 ? (
                  <Empty title="却下したものはありません" />
                ) : (
                  <Stack>
                    <Note>理由をつけて、出したワークスペースに返したものです。</Note>
                    <RespTable
                      caption="却下したもの"
                      columns={REJECTED_COLUMNS}
                      rows={[...p.rejected]}
                      rowKey={(r) => r.id}
                    />
                  </Stack>
                ),
            },
          ]}
        />
      </Stack>
      {p.target ? <ReviewDialogs p={p} target={p.target} /> : null}
    </PageBody>
  );
}
