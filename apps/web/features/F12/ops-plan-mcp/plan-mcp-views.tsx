"use client";
// 配るもの › プラン › Claude から使う（/ops/skills/plans/mcp・K-1518）の部品。下絵 plan-mcp-v105.tsx の PlanMcpPage・UnsavedBar・McpSaveConfirm・Notice を本番へ移した。
//   値と押したときの関数を props で受けて描くだけ（口を呼ばない・状態を持たない）。本番もモック（/dev/mock/f12-ops2/oq-plan-mcp*）もこれで描く
import { Fingerprint } from "lucide-react";
import type { ReactNode } from "react";
import {
  Band,
  Button,
  Callout,
  Confirm,
  ErrorState,
  LoadingBody,
  PAGE_ERROR,
  PageBody,
  PageHeader,
  TextArea,
} from "@/components/k";
import { Card, Facts, Note, Stat, StatGrid } from "@/features/F12/ops/ops-parts";
import { PlansChips, SkillsNav, type PlansHrefs } from "@/features/F12/ops2/views-plans";
import { RespTable, type RespColumn } from "@/features/F12/shared/resp-table";
import { MCP_PLAN_CLOSED_TEXT } from "@/features/F7/notice/notice-text";
import { McpMatrix } from "./plan-mcp-matrix";
import {
  countChanged,
  type ChangeRowView,
  type McpGrid,
  type McpGroup,
  type McpImpactRowView,
  type McpImpactView,
  type McpPlanRow,
} from "./plan-mcp-shape";
import "@/features/F12/ops/ops.css";
import "@/features/F12/ops2/ops2.css";
import "./plan-mcp.css";

const OFF = { "aria-disabled": true, tabIndex: -1 } as const;
const OPEN_CONFIRM = "確かめて保存する…";
const NOTHING = "変えたところがありません";

/** 上の帯の知らせ（1 つだけ・強い順は入れ物が決める） */
export type McpNotice =
  | { kind: "readonly" }
  | { kind: "conflict"; text: string }
  | { kind: "preview_failed" }
  | { kind: "saved"; title: string; sub: string }
  | { kind: "empty" };

function Notice({ notice }: { notice: McpNotice | null }): ReactNode {
  switch (notice?.kind) {
    case "readonly":
      return (
        <Band
          tone="info"
          title="見るだけです"
          sub="できる・できないを変えられるのは「配るもの」ができる運営の人だけです（運営の人で付けてもらう）"
        />
      );
    case "saved":
      return <Band tone="ok" title={notice.title} sub={notice.sub} />;
    case "conflict":
      return (
        <Callout tone="danger" title="保存できませんでした">
          {notice.text}
        </Callout>
      );
    case "preview_failed":
      return (
        <Callout tone="danger" title="影響を読み込めませんでした">
          もう一度「確かめて保存する」を押してください
        </Callout>
      );
    case "empty":
      return (
        <Callout tone="info" title="まだどの会社も Claude につないでいません">
          いま変えても困る会社はありません。つないだ会社の数は各プランの見出しに出ます
        </Callout>
      );
    default:
      return null;
  }
}

/** 保存していない変えの帯（本文の下に貼り付く） */
function UnsavedBar({
  count,
  lockedNote,
  onRevert,
  onOpenConfirm,
}: {
  count: number;
  lockedNote?: string | undefined;
  onRevert?: (() => void) | undefined;
  onOpenConfirm?: (() => void) | undefined;
}) {
  const lock = lockedNote === undefined ? {} : { ...OFF, title: lockedNote };
  return (
    <div className="k-pm-unsaved" role="status">
      <span>
        <b>変えたところ {count} つ</b>（まだ保存していません。保存するまで会社には効きません）
      </span>
      <span className="k-oq-acts">
        <Button variant="outlined" {...lock} {...(lockedNote === undefined && onRevert ? { onClick: onRevert } : {})}>
          元に戻す
        </Button>
        <Button {...lock} {...(lockedNote === undefined && onOpenConfirm ? { onClick: onOpenConfirm } : {})}>
          {OPEN_CONFIRM}
        </Button>
      </span>
    </div>
  );
}

export interface PlanMcpPageProps {
  load: "loading" | "error" | "ready";
  groups: readonly McpGroup[];
  plans: readonly McpPlanRow[];
  grid: McpGrid;
  notice: McpNotice | null;
  /** 押せない訳（見るだけ・保存中）。あればトグル・保存・帯のボタンを押せない（隠さない） */
  lockedNote?: string | undefined;
  hrefs?: PlansHrefs;
  proposals?: number;
  /** 札で移る前に通す（書きかけの確かめ） */
  guard?: (go: () => void) => void;
  onToggle?: (plan: string, group: string) => void;
  onRevert?: () => void;
  onOpenConfirm?: () => void;
  onRetry?: () => void;
}

/** 配るもの › プラン › Claude から使う。トグルは押すと即その場で切り替わり、変えた数が下の帯と右上の保存に出る */
export function PlanMcpPage(props: PlanMcpPageProps) {
  const {
    load,
    groups,
    plans,
    grid,
    notice,
    lockedNote,
    hrefs,
    proposals,
    guard,
    onToggle,
    onRevert,
    onOpenConfirm,
    onRetry,
  } = props;
  const count = countChanged(grid);
  const canSave = load === "ready" && count > 0 && lockedNote === undefined;
  const body =
    load === "loading" ? (
      <LoadingBody label="Claude から使える物を読み込んでいます…" shape="table" />
    ) : load === "error" ? (
      <ErrorState code={PAGE_ERROR.loadFailed} acts={[onRetry ?? (() => undefined)]} />
    ) : (
      <>
        <Notice notice={notice} />
        <McpMatrix groups={groups} plans={plans} grid={grid} lockedNote={lockedNote} onToggle={onToggle} />
        <Note>
          プランで「できる」でも、会社の中の役割で更に分かれます（役割の決まりは Kaname
          の決まりのまま・ここでは変えない）。 新しいプラン・新しい道具は、最初は全部「できる」です
        </Note>
        {count > 0 ? (
          <UnsavedBar count={count} lockedNote={lockedNote} onRevert={onRevert} onOpenConfirm={onOpenConfirm} />
        ) : null}
      </>
    );
  return (
    <PageBody labelledBy="k-pm-title">
      <PageHeader
        id="k-pm-title"
        title="Claude から使える物"
        sub="プランごとに、Claude から使える Kaname の道具を決める。全部のワークスペースに効く"
        actions={
          <Button
            {...(canSave
              ? onOpenConfirm
                ? { onClick: onOpenConfirm }
                : {}
              : { ...OFF, title: lockedNote ?? NOTHING })}
          >
            {OPEN_CONFIRM}
          </Button>
        }
      />
      <div className="k-op-body">
        <SkillsNav on="plans" {...(hrefs?.nav ? { hrefs: hrefs.nav } : {})} />
        <PlansChips on="mcp" {...(hrefs?.chips ? { hrefs: hrefs.chips } : {})} count={proposals ?? 1} guard={guard} />
        {body}
      </div>
    </PageBody>
  );
}

const IMPACT_COLS: RespColumn<McpImpactRowView>[] = [
  { key: "ws", header: "ワークスペース", card: "title", cell: (r) => r.ws },
  { key: "plan", header: "プラン", nowrap: true, cell: (r) => r.plan },
  { key: "tools", header: "閉じる道具", cell: (r) => r.tools },
  { key: "uses", header: "この 30 日", num: true, cell: (r) => r.uses },
];

export interface McpSaveConfirmProps {
  open: boolean;
  changes: readonly ChangeRowView[];
  impact: McpImpactView;
  /** 閉じる道具をこの 30 日に使った会社の数（0 なら表の代わりに注） */
  places: number;
  /** 起きること（happenings の 5 行） */
  steps: readonly string[];
  reason: string;
  onReason?: (v: string) => void;
  busy?: boolean;
  /** 送ったが保存できなかった（小窓の中に出す） */
  error?: string | null;
  onConfirm?: () => void;
  onCancel?: () => void;
}

const REASON_MAX = 500;

/** 保存の確かめ：変わること・影響（使っている会社）・起きること・知らせの文・理由・本人確認 */
export function McpSaveConfirm(props: McpSaveConfirmProps) {
  const {
    open,
    changes,
    impact,
    places,
    steps,
    reason,
    onReason,
    busy = false,
    error = null,
    onConfirm,
    onCancel,
  } = props;
  const empty = reason.trim() === "";
  return (
    <Confirm
      open={open}
      onOpenChange={(o) => {
        if (!o) onCancel?.();
      }}
      onConfirm={() => onConfirm?.()}
      tone="primary"
      confirmLabel={busy ? "保存しています…" : "本人確認をして保存する"}
      confirmDisabled={empty}
      busy={busy}
      title="Claude から使える物を変える"
      description="保存したらすぐ全部のワークスペースに効きます"
    >
      <div className="k-op-form k-pm-confirm">
        {error ? (
          <div role="alert" className="k-op-alert">
            {error}
          </div>
        ) : null}
        <Card title="変わること" aside={`${changes.length} つ`}>
          <Facts
            rows={changes.map((c) => [
              c.label,
              <span key={c.key}>
                <span className="k-oq-from">{c.from}</span> → <span className="k-oq-to">{c.to}</span>
              </span>,
            ])}
          />
        </Card>
        <Card title="影響" aside="閉じる道具をこの 30 日に使った会社">
          <StatGrid>
            {impact.stats.map((s) => (
              <Stat key={s.label} label={s.label} value={s.value} sub={s.sub} />
            ))}
          </StatGrid>
          {places > 0 ? (
            <>
              <RespTable
                caption="影響を受けるワークスペース"
                columns={IMPACT_COLS}
                rows={impact.rows}
                rowKey={(r) => r.key}
              />
              {impact.rest ? <Note>{impact.rest}</Note> : null}
            </>
          ) : (
            <Note>閉じる道具をこの 30 日に使った会社はありません</Note>
          )}
        </Card>
        <Card title="保存すると起きること">
          <ol className="k-oq-numbered">
            {steps.map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ol>
        </Card>
        <TextArea label="会社の管理者への知らせ" name="notice" rows={3} readOnly value={MCP_PLAN_CLOSED_TEXT} />
        <TextArea
          label="理由"
          name="reason"
          rows={2}
          required
          description="必須 ・ 記録に残る"
          maxLength={REASON_MAX}
          value={reason}
          readOnly={!onReason || busy}
          onChange={(e) => onReason?.(e.target.value)}
          {...(empty ? { error: "理由を書いてください" } : {})}
        />
        <Note>
          <Fingerprint size={14} aria-hidden="true" /> 保存の前に本人確認を取り直します（パスキー）
        </Note>
      </div>
    </Confirm>
  );
}
