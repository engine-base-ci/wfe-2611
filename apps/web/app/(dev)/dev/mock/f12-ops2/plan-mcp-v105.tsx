"use client";
// v1.0.5 T9 の下絵（段 13 の下絵 oq-plans に書き足す）：配るもの › プラン に札「Claude から使う」を足す（プランごとに Kaname の道具のできる・できないを変える）。
//   外枠・行き先・札・記録の形は前の下絵（OpsShell・SkillsNav・PlansChips・PlanLogPage）のまま。足すのは札 1 つと、その札の中身だけ
//   本番と同じ部品（components/k・features/F12/ops の ops-parts・F12/ops2 の SkillsNav・F12/shared の RespTable）で描く。値を受け取って描くだけ（口は呼ばない）
//   共通の部品の候補（印）：①PlansChips に札「Claude から使う」を足す ②可否の表 CapMatrix（押せる版・plan-mcp-v105-matrix.tsx）
//   ③保存していない変えの帯 UnsavedBar（変えた数・元に戻す・確かめて保存） ④入り切り Switch（plan-mcp-v105-matrix.tsx・本番の pc-cards／F7 saved と同じ形）
//   トグルは押すと即その場で切り替わる（下絵の中で本当に動く）。会社に効くのは「確かめて保存する」の後
import { Fingerprint } from "lucide-react";
import { useState, type ReactNode } from "react";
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
import { Card, Chip, Facts, Feed, Note, Stat, StatGrid } from "@/features/F12/ops/ops-parts";
import { SkillsNav } from "@/features/F12/ops2/views-plans";
import { RespTable, type RespColumn } from "@/features/F12/shared/resp-table";
import {
  CHANGES,
  IMPACT_REST,
  IMPACT_ROWS,
  IMPACT_STATS,
  LOG_ITEMS,
  LOG_PLANS,
  NOTICE_TEXT,
  REASON_TEXT,
  type McpGrid,
  type McpImpactRow,
  type McpPlan,
} from "./plan-mcp-v105-data";
import { McpMatrix, countChanged, revertGrid, toggleCell } from "./plan-mcp-v105-matrix";
import "@/features/F12/ops/ops.css";
import "@/features/F12/ops2/ops2.css";
import "./plan-mcp-v105.css";

const BASE = "/dev/mock/f12-ops2";
const OFF = { "aria-disabled": true, tabIndex: -1 } as const;

export type McpView = "now" | "proposal" | "log" | "mcp";
/** 共通の部品の候補 ①：前の下絵の PlansChips（いまのプラン・変える案・記録）に札「Claude から使う」を 1 つ足した形 */
export function McpChips({ on }: { on: McpView }) {
  return (
    <div className="k-op-chips" role="group" aria-label="プランの見方">
      <Chip on={on === "now"}>いまのプラン</Chip>
      <Chip on={on === "proposal"} count={1}>
        変える案
      </Chip>
      <Chip on={on === "log"}>記録</Chip>
      <Chip on={on === "mcp"}>Claude から使う</Chip>
    </div>
  );
}

/** 共通の部品の候補 ③：保存していない変えの帯（本文の下に貼り付く） */
function UnsavedBar({ count, onRevert }: { count: number; onRevert: () => void }) {
  return (
    <div className="k-v105m-unsaved" role="status">
      <span>
        <b>変えたところ {count} つ</b>（まだ保存していません。保存するまで会社には効きません）
      </span>
      <span className="k-oq-acts">
        <Button variant="outlined" onClick={onRevert}>
          元に戻す
        </Button>
        <Button>確かめて保存する…</Button>
      </span>
    </div>
  );
}

export type McpState =
  "now" | "toggled" | "dirty" | "saving" | "saved" | "readonly" | "loading" | "error" | "empty" | "conflict";

export interface PlanMcpPageProps {
  state: McpState;
  grid: McpGrid;
  plans?: readonly McpPlan[];
}

const LOCKED: Partial<Record<McpState, string>> = {
  readonly: "「配るもの」ができる運営の人だけが変えられます",
  saving: "保存しています",
};

function Notice({ state }: { state: McpState }): ReactNode {
  switch (state) {
    case "readonly":
      return (
        <Band
          tone="info"
          title="見るだけです"
          sub="できる・できないを変えられるのは「配るもの」ができる運営の人だけです（運営の人で付けてもらう）"
        />
      );
    case "saved":
      return (
        <Band
          tone="ok"
          title="保存しました。いまから効いています"
          sub="3 つを「できない」にしました。使っていた 8 か所の管理者に知らせました ・ 記録に残しました"
        />
      );
    case "conflict":
      return (
        <Callout tone="danger" title="保存できませんでした">
          ほかの運営の人（佐野）が 10:08
          に先に変えました。読み直すと、あなたの変えは消えます。読み直してから、もう一度変えてください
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

/** 配るもの › プラン › Claude から使う。トグルは押すと即その場で切り替わり、変えた数が下の帯と右上の保存に出る */
export function PlanMcpPage({ state, grid, plans }: PlanMcpPageProps) {
  const [g, setG] = useState<McpGrid>(grid);
  const count = countChanged(g);
  const lockedNote = LOCKED[state];
  const canSave = count > 0 && lockedNote === undefined;
  const body =
    state === "loading" ? (
      <LoadingBody label="Claude から使える物を読み込んでいます…" shape="table" />
    ) : state === "error" ? (
      <ErrorState code={PAGE_ERROR.loadFailed} acts={[`${BASE}/oq-plan-mcp`]} />
    ) : (
      <>
        <Notice state={state} />
        <McpMatrix
          grid={g}
          {...(plans ? { plans } : {})}
          lockedNote={lockedNote}
          onToggle={(p, t) => setG((cur) => toggleCell(cur, p, t))}
        />
        <Note>
          プランで「できる」でも、会社の中の役割で更に分かれます（役割の決まりは Kaname
          の決まりのまま・ここでは変えない）。 新しいプラン・新しい道具は、最初は全部「できる」です
        </Note>
        {count > 0 ? <UnsavedBar count={count} onRevert={() => setG((cur) => revertGrid(cur))} /> : null}
      </>
    );
  return (
    <PageBody labelledBy="v105m-title">
      <PageHeader
        id="v105m-title"
        title="Claude から使える物"
        sub="プランごとに、Claude から使える Kaname の道具を決める。全部のワークスペースに効く"
        actions={
          <Button {...(canSave ? {} : { ...OFF, title: lockedNote ?? "変えたところがありません" })}>
            確かめて保存する…
          </Button>
        }
      />
      <div className="k-op-body">
        <SkillsNav on="plans" />
        <McpChips on="mcp" />
        {body}
      </div>
    </PageBody>
  );
}

const IMPACT_COLS: RespColumn<McpImpactRow>[] = [
  { key: "ws", header: "ワークスペース", card: "title", cell: (r) => r.ws },
  { key: "plan", header: "プラン", nowrap: true, cell: (r) => r.plan },
  { key: "tools", header: "閉じる道具", cell: (r) => r.tools },
  { key: "uses", header: "この 30 日", num: true, cell: (r) => r.uses },
];

/** 保存の確かめ：変わること・影響（使っている会社）・起きること・知らせの文・理由・本人確認 */
export function McpSaveConfirm({ reasonEmpty, busy }: { reasonEmpty?: boolean; busy?: boolean }) {
  return (
    <Confirm
      open
      onOpenChange={() => undefined}
      onConfirm={() => undefined}
      tone="primary"
      confirmLabel={busy ? "保存しています…" : "本人確認をして保存する"}
      confirmDisabled={reasonEmpty}
      busy={busy === true}
      title="Claude から使える物を変える"
      description="保存したらすぐ全部のワークスペースに効きます"
    >
      <div className="k-op-form k-v105m-confirm">
        <Card title="変わること" aside="3 つ">
          <Facts
            rows={CHANGES.map((c) => [
              `${c.plan} ・ ${c.tool}`,
              <span key={c.plan + c.tool}>
                <span className="k-oq-from">{c.from}</span> → <span className="k-oq-to">{c.to}</span>
              </span>,
            ])}
          />
        </Card>
        <Card title="影響" aside="閉じる道具をこの 30 日に使った会社">
          <StatGrid>
            {IMPACT_STATS.map((s) => (
              <Stat key={s.label} label={s.label} value={s.value} sub={s.sub} />
            ))}
          </StatGrid>
          <RespTable
            caption="影響を受けるワークスペース"
            columns={IMPACT_COLS}
            rows={[...IMPACT_ROWS]}
            rowKey={(r) => r.ws}
          />
          <Note>{IMPACT_REST}</Note>
        </Card>
        <Card title="保存すると起きること">
          <ol className="k-oq-numbered">
            <li>その会社の Claude は、次に閉じた道具を使おうとした時から「いまのプランでは使えません」と返す</li>
            <li>Claude の中の Kaname の画面でも、閉じた操作は押せない形（理由つき）になる</li>
            <li>動いている途中の「実行」は最後まで走る（新しく始められないだけ）</li>
            <li>使っていた 8 か所の管理者に鈴で知らせる（文は下）</li>
            <li>誰が・いつ・前後・理由が「記録」に残る（消せない）</li>
          </ol>
        </Card>
        <TextArea label="会社の管理者への知らせ" name="notice" rows={3} readOnly defaultValue={NOTICE_TEXT} />
        <TextArea
          label="理由"
          name="reason"
          rows={2}
          required
          description="必須 ・ 記録に残る"
          {...(reasonEmpty ? { error: "理由を書いてください" } : {})}
          readOnly
          defaultValue={reasonEmpty ? "" : REASON_TEXT}
        />
        <Note>
          <Fingerprint size={14} aria-hidden="true" /> 保存の前に本人確認を取り直します（パスキー）
        </Note>
      </div>
    </Confirm>
  );
}

/** プランの記録：前の下絵（PlanLogPage）のまま。足すのは札「Claude から使う」と、記録の種類で絞る札の並び（Claude から使える物の変えも並ぶ） */
export function McpLogPage() {
  return (
    <PageBody labelledBy="oq-plan-log-title">
      <PageHeader
        id="oq-plan-log-title"
        title="プランの記録"
        sub="値段・中身・Claude から使える物を変えた記録。消せない・直せない"
      />
      <div className="k-op-body">
        <SkillsNav on="plans" />
        <McpChips on="log" />
        <div className="k-op-chips" role="group" aria-label="プラン">
          {LOG_PLANS.map((label, i) => (
            <Chip key={label} on={i === 0}>
              {label}
            </Chip>
          ))}
        </div>
        <div className="k-op-chips" role="group" aria-label="記録の種類">
          <Chip on>すべて</Chip>
          <Chip>値段と中身</Chip>
          <Chip>Claude から使う</Chip>
        </div>
        <Card>
          <Feed label="プランの記録" items={LOG_ITEMS} />
        </Card>
        <Note>消せない・直せない。決めた版は、どのワークスペースがどの版にいるかと一緒に残る</Note>
      </div>
    </PageBody>
  );
}
