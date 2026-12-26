"use client";
// 運営：配るもの /ops/catalog（K-2011・D-027・D-037・D-026・D-076.10・D-077.5）。見た目だけ（値は props・口は呼ばない）
//   運営が配る AI社員・担当業務・ルール・テンプレ・目標スキルを版で持ち、プランごとに出し分ける。プランの定義もここで見る。
//   版を出す前には確かめの小窓（Confirm）を挟む（全部のワークスペースに効くため）。
//   6 つの種類はどれも、今の運営の画面と同じ表（絞り込みの札・探す欄・幅で出し分ける表＝features/V2/ops-list.tsx の OpsList）。AI社員も同じ表で出す
import { Eye, Lock, Plus, Upload } from "lucide-react";
import type { ReactNode } from "react";
import { Badge, Button, Callout, Checkbox, Confirm } from "@/components/k";
import { Empty, PageBody, PageHeader, Row, Tabs } from "@/components/k";
import { TextLink } from "@/components/k";
import { type RespColumn } from "@/features/F12/shared/resp-table";
import { OpsList, type OpsFilter } from "@/features/V2/ops-list";
import { Note, Stack } from "@/features/V2/parts";
import { TabsScroll } from "@/features/V2/tabs-scroll";

export type CatalogTab = "staff" | "duties" | "rules" | "templates" | "skills" | "plans";
export type PlanKey = "free" | "team" | "business";

export interface CatalogStaff {
  id: string;
  name: string;
  summary: string;
  /** 「v6 ・ 12/20」 */
  version: string;
  plans: readonly PlanKey[];
  using: number;
  stopped: number;
  duties: number;
}
export interface CatalogDuty {
  id: string;
  name: string;
  staff: string;
  version: string;
  plans: readonly PlanKey[];
  using: number;
}
export interface CatalogRule {
  id: string;
  name: string;
  reason: string;
  version: string;
  /** 固定でない行だけが持つ、元の台帳の道（サービス台帳） */
  ledgerHref?: string;
}
export interface CatalogTemplate {
  id: string;
  name: string;
  use: string;
  version: string;
  plans: readonly PlanKey[];
}
export interface CatalogSkill {
  id: string;
  name: string;
  industry: string;
  decides: string;
  version: string;
  plans: readonly PlanKey[];
  using: number;
}
export interface CatalogPlan {
  key: PlanKey;
  /** 「¥15,000」 */
  price: string;
  places: number;
  people: string;
  staff: string;
  duties: string;
  runs: string;
  gives: string;
}
/** 版を出す確かめに出す中身 */
export interface ReleaseDraft {
  name: string;
  from: string;
  to: string;
  /** 配る先（「全部のプラン」など） */
  to_plans: string;
  using: number;
}
export interface OpsCatalogViewProps {
  tab: CatalogTab;
  onTab?: (tab: CatalogTab) => void;
  staff: readonly CatalogStaff[];
  duties: readonly CatalogDuty[];
  rules: readonly CatalogRule[];
  templates: readonly CatalogTemplate[];
  skills: readonly CatalogSkill[];
  plans: readonly CatalogPlan[];
  /** プランの定義の版（「v1 ・ 11/01」） */
  planVersion: string;
  /** プランを変える案を作る画面の道（配るもの › プラン） */
  plansHref: string;
  /** 版を出す確かめの小窓（開いているときだけ中身を持つ） */
  release?: ReleaseDraft | null;
  onCreate?: (tab: CatalogTab) => void;
  onRelease?: (id: string) => void;
  onOpen?: (id: string) => void;
  onTogglePlan?: (id: string, plan: PlanKey, on: boolean) => void;
  onReleaseConfirm?: () => void;
  onReleaseClose?: () => void;
}

const noop = () => undefined;
const PLAN_ORDER: readonly PlanKey[] = ["free", "team", "business"];
const PLAN_LABEL: Record<PlanKey, string> = { free: "無料", team: "チーム", business: "ビジネス" };
/** 作れるタブと、頭のボタンの字（ルールとプランの定義は、ここでは作らない） */
const CREATE_LABEL: Partial<Record<CatalogTab, string>> = {
  staff: "AI社員を作る",
  duties: "担当業務を作る",
  templates: "テンプレを作る",
  skills: "目標スキルを作る",
};

function PlanBadges({ plans }: { plans: readonly PlanKey[] }) {
  return (
    <Row>
      {PLAN_ORDER.filter((k) => plans.includes(k)).map((k) => (
        <Badge key={k} tone={k === "free" ? "neutral" : "progress"}>
          {PLAN_LABEL[k]}
        </Badge>
      ))}
    </Row>
  );
}

function ReleaseButton({ name, onClick }: { name: string; onClick: (() => void) | undefined }) {
  return (
    <Button
      size="sm"
      variant="outlined"
      icon={<Upload size={14} />}
      aria-label={`${name} の新しい版を出す`}
      onClick={onClick ?? noop}
    >
      版を出す
    </Button>
  );
}

type Acts = Pick<OpsCatalogViewProps, "onRelease" | "onOpen" | "onTogglePlan">;
const releaseOf = (a: Acts, id: string) => (a.onRelease ? () => a.onRelease?.(id) : undefined);

/** 行の「版を出す」の列（担当業務・テンプレ・目標スキルで同じ） */
function releaseColumn<R extends { id: string; name: string }>(acts: Acts): RespColumn<R> {
  return {
    key: "act",
    header: "操作",
    card: "action",
    cell: (r) => <ReleaseButton name={r.name} onClick={releaseOf(acts, r.id)} />,
  };
}

/** 配るプランで絞る札（無料・チーム・ビジネス）。配るプランを持つ行の表で同じ */
function planFilters<R extends { plans: readonly PlanKey[] }>(): OpsFilter<R>[] {
  return PLAN_ORDER.map((k) => ({ key: k, label: PLAN_LABEL[k], test: (r: R) => r.plans.includes(k) }));
}

function staffColumns(acts: Acts): RespColumn<CatalogStaff>[] {
  return [
    {
      key: "name",
      header: "AI社員",
      card: "title",
      cell: (r) => (
        <span className="k-op-name">
          <b>{r.name}</b>
          <span>{r.summary}</span>
        </span>
      ),
    },
    { key: "version", header: "版", nowrap: true, cell: (r) => r.version },
    {
      key: "plans",
      header: "配るプラン",
      cell: (r) => (
        <Row>
          {PLAN_ORDER.map((k) => (
            <Checkbox
              key={k}
              size="sm"
              name={`plan-${r.id}`}
              value={k}
              checked={r.plans.includes(k)}
              onChange={(e) => acts.onTogglePlan?.(r.id, k, e.target.checked)}
            >
              {PLAN_LABEL[k]}
            </Checkbox>
          ))}
        </Row>
      ),
    },
    { key: "using", header: "使っているワークスペース", num: true, cell: (r) => r.using },
    { key: "stopped", header: "止まっている", num: true, cell: (r) => r.stopped },
    { key: "duties", header: "担当業務", num: true, cell: (r) => r.duties },
    {
      key: "act",
      header: "操作",
      card: "action",
      cell: (r) => (
        <Row>
          <ReleaseButton name={r.name} onClick={releaseOf(acts, r.id)} />
          <Button
            size="sm"
            variant="ghost"
            icon={<Eye size={14} />}
            aria-label={`${r.name} の中身を見る`}
            onClick={() => acts.onOpen?.(r.id)}
          >
            中身
          </Button>
        </Row>
      ),
    },
  ];
}

function TablePanel<R>({
  caption,
  name,
  lead,
  foot,
  empty,
  columns,
  rows,
  rowKey,
  filters,
  filtersLabel,
  find,
  text,
}: {
  caption: string;
  /** 探す欄の name に使う半角の短い名前 */
  name: string;
  lead: ReactNode;
  foot?: ReactNode;
  /** 0 件のときの題 */
  empty: string;
  columns: RespColumn<R>[];
  rows: readonly R[];
  rowKey: (r: R) => string;
  filters?: readonly OpsFilter<R>[];
  filtersLabel?: string;
  find: string;
  text: (r: R) => string;
}) {
  if (rows.length === 0) return <Empty title={empty}>{lead}</Empty>;
  return (
    <Stack>
      <Note>{lead}</Note>
      <OpsList
        stack="wide"
        caption={caption}
        name={name}
        columns={columns}
        rows={rows}
        rowKey={rowKey}
        find={find}
        text={text}
        {...(filters ? { filters, filtersLabel: filtersLabel ?? "配るプラン" } : {})}
      />
      {foot ? <Callout>{foot}</Callout> : null}
    </Stack>
  );
}

const RULE_FILTERS: readonly OpsFilter<CatalogRule>[] = [
  { key: "fixed", label: "固定", test: (r) => r.ledgerHref === undefined },
  { key: "ledger", label: "サービス台帳で変える", test: (r) => r.ledgerHref !== undefined },
];

function dutyColumns(acts: Acts): RespColumn<CatalogDuty>[] {
  return [
    { key: "name", header: "担当業務", card: "title", cell: (r) => r.name },
    { key: "staff", header: "AI社員", nowrap: true, cell: (r) => r.staff },
    { key: "version", header: "版", nowrap: true, cell: (r) => r.version },
    { key: "plans", header: "配るプラン", cell: (r) => <PlanBadges plans={r.plans} /> },
    { key: "using", header: "使っているワークスペース", num: true, cell: (r) => r.using },
    releaseColumn(acts),
  ];
}

const RULE_COLUMNS: RespColumn<CatalogRule>[] = [
  { key: "name", header: "ルール", card: "title", cell: (r) => r.name },
  { key: "reason", header: "理由", cell: (r) => r.reason },
  { key: "version", header: "版", cell: (r) => r.version },
  {
    key: "act",
    header: "変え方",
    nowrap: true,
    cell: (r) =>
      r.ledgerHref ? (
        <TextLink href={r.ledgerHref}>サービス台帳で変える</TextLink>
      ) : (
        <Badge>
          <Lock size={12} aria-hidden="true" /> 固定
        </Badge>
      ),
  },
];

function templateColumns(acts: Acts): RespColumn<CatalogTemplate>[] {
  return [
    { key: "name", header: "テンプレ", card: "title", cell: (r) => r.name },
    { key: "use", header: "使いみち", cell: (r) => r.use },
    { key: "version", header: "版", nowrap: true, cell: (r) => r.version },
    { key: "plans", header: "配るプラン", cell: (r) => <PlanBadges plans={r.plans} /> },
    releaseColumn(acts),
  ];
}

function skillColumns(acts: Acts): RespColumn<CatalogSkill>[] {
  return [
    { key: "name", header: "目標スキル", card: "title", cell: (r) => r.name },
    { key: "industry", header: "業種", nowrap: true, cell: (r) => r.industry },
    { key: "decides", header: "何を決めるか", cell: (r) => r.decides },
    { key: "version", header: "版", nowrap: true, cell: (r) => r.version },
    { key: "plans", header: "配るプラン", cell: (r) => <PlanBadges plans={r.plans} /> },
    { key: "using", header: "使っているワークスペース", num: true, cell: (r) => r.using },
    releaseColumn(acts),
  ];
}

const PLAN_COLUMNS: RespColumn<CatalogPlan>[] = [
  { key: "plan", header: "プラン", card: "title", cell: (r) => PLAN_LABEL[r.key] },
  { key: "price", header: "月の値段（税別）", num: true, cell: (r) => r.price },
  { key: "places", header: "ワークスペース", num: true, cell: (r) => r.places },
  { key: "people", header: "人数", nowrap: true, cell: (r) => r.people },
  { key: "staff", header: "AI社員", nowrap: true, cell: (r) => r.staff },
  { key: "duties", header: "担当業務", nowrap: true, cell: (r) => r.duties },
  { key: "runs", header: "自分で動く回数（1 日）", nowrap: true, cell: (r) => r.runs },
  { key: "gives", header: "配るもの", cell: (r) => r.gives },
];

function ReleaseConfirm({ p }: { p: OpsCatalogViewProps }) {
  const d = p.release;
  if (!d) return null;
  return (
    <Confirm
      open
      tone="primary"
      title={`${d.name} の ${d.to} を出しますか`}
      description={`いまの版は ${d.from} です。${d.to_plans}の、使っているワークスペース ${d.using} か所に、出した時から効きます。`}
      caution={["出した版は取り消せません。戻すときは、前の中身で新しい版を出します。"]}
      confirmLabel="版を出す"
      onOpenChange={(o) => {
        if (!o) p.onReleaseClose?.();
      }}
      onConfirm={p.onReleaseConfirm ?? noop}
    />
  );
}

export function OpsCatalogView(p: OpsCatalogViewProps) {
  const acts: Acts = {
    ...(p.onRelease ? { onRelease: p.onRelease } : {}),
    ...(p.onOpen ? { onOpen: p.onOpen } : {}),
    ...(p.onTogglePlan ? { onTogglePlan: p.onTogglePlan } : {}),
  };
  const create = CREATE_LABEL[p.tab];
  return (
    <PageBody labelledBy="ops-catalog-title">
      <PageHeader
        id="ops-catalog-title"
        title="配るもの"
        sub="運営が配るものの版を出し、どのプランに配るかを決める所です。全部のワークスペースに効きます"
        {...(create
          ? {
              actions: (
                <Button icon={<Plus size={14} />} onClick={() => p.onCreate?.(p.tab)}>
                  {create}
                </Button>
              ),
            }
          : {})}
      />
      <Stack>
        <TabsScroll>
          <Tabs
            label="配るものの種類"
            value={p.tab}
            onValueChange={(v) => p.onTab?.(v as CatalogTab)}
            items={[
              {
                value: "staff",
                label: `AI社員 ${p.staff.length}`,
                panel: (
                  <TablePanel
                    caption="運営が配る AI社員"
                    name="staff"
                    empty="まだ配る AI社員がありません"
                    lead={
                      p.staff.length === 0
                        ? "作ると、選んだプランのワークスペースに既定で入ります。"
                        : "既定で入ります。ワークスペースごとに使わない形にできます。中身を直せるのは運営だけです（ワークスペースは写して自分用にします）。"
                    }
                    columns={staffColumns(acts)}
                    rows={p.staff}
                    rowKey={(r) => r.id}
                    filters={planFilters<CatalogStaff>()}
                    find="AI社員の名前・することで探す"
                    text={(r) => `${r.name} ${r.summary} ${r.version}`}
                  />
                ),
              },
              {
                value: "duties",
                label: `担当業務 ${p.duties.length}`,
                panel: (
                  <TablePanel
                    caption="運営が配る担当業務"
                    name="duties"
                    filters={planFilters<CatalogDuty>()}
                    find="担当業務・AI社員で探す"
                    text={(r) => `${r.name} ${r.staff} ${r.version}`}
                    empty="まだ配る担当業務がありません"
                    lead="AI社員にぶら下がります。ワークスペースは「使う・使わない」だけを選びます。写せば自分用に直せます。"
                    columns={dutyColumns(acts)}
                    rows={p.duties}
                    rowKey={(r) => r.id}
                  />
                ),
              },
              {
                value: "rules",
                label: `ルール ${p.rules.length}`,
                panel: (
                  <TablePanel
                    caption="運営のルール"
                    name="rules"
                    filters={RULE_FILTERS}
                    filtersLabel="変え方"
                    find="ルール・理由で探す"
                    text={(r) => `${r.name} ${r.reason} ${r.version}`}
                    empty="運営のルールがありません"
                    lead="全部のワークスペースに同じく効き、誰も上書きできません。変えると全部に効くので、版と理由を残します。"
                    foot="運営のルールは、ワークスペースのルールの画面では鍵つきで出ます（運営の札）。"
                    columns={RULE_COLUMNS}
                    rows={p.rules}
                    rowKey={(r) => r.id}
                  />
                ),
              },
              {
                value: "templates",
                label: `テンプレ ${p.templates.length}`,
                panel: (
                  <TablePanel
                    caption="運営が配るテンプレ"
                    name="templates"
                    filters={planFilters<CatalogTemplate>()}
                    find="テンプレ・使いみちで探す"
                    text={(r) => `${r.name} ${r.use} ${r.version}`}
                    empty="まだ配るテンプレがありません"
                    lead="AI社員が作るものの書式です。ワークスペースは写して自分用にできます。"
                    foot="ほかのワークスペースが作ったものは、自動では配りません。そのワークスペースが「公開する」と決めたものだけが、匿名化と運営の審査を通ってここに入ります。"
                    columns={templateColumns(acts)}
                    rows={p.templates}
                    rowKey={(r) => r.id}
                  />
                ),
              },
              {
                value: "skills",
                label: `目標スキル ${p.skills.length}`,
                panel: (
                  <TablePanel
                    caption="目標スキル"
                    name="skills"
                    filters={planFilters<CatalogSkill>()}
                    find="目標スキル・業種・何を決めるかで探す"
                    text={(r) => `${r.name} ${r.industry} ${r.decides} ${r.version}`}
                    empty="まだ配る目標スキルがありません"
                    lead="目標の立て方・工程・数・ふりかえりの観点の型です。"
                    foot="ワークスペースの目標の画面には「どの目標スキルで組んだか」が出ます。目標スキルを直しても、ワークスペースの目標は版を上げるまで変わりません。"
                    columns={skillColumns(acts)}
                    rows={p.skills}
                    rowKey={(r) => r.id}
                  />
                ),
              },
              {
                value: "plans",
                label: `プランの定義 ${p.plans.length}`,
                panel: (
                  <TablePanel
                    caption="プランの定義"
                    name="plans"
                    find="プラン・配るもので探す"
                    text={(r) => `${PLAN_LABEL[r.key]} ${r.price} ${r.gives}`}
                    empty="プランがありません"
                    lead={
                      <>
                        {`${p.planVersion}。値段と上限と配るもの。変えるときは `}
                        <TextLink href={p.plansHref}>プランを変える案を作る</TextLink>
                        {" から（案を作る人と決める人を分けます）。"}
                      </>
                    }
                    foot="プランは運営が決めます。ワークスペースの中の決まり（誰が作れるか・承認が要るか）は、そのワークスペースの管理者が決めます。"
                    columns={PLAN_COLUMNS}
                    rows={p.plans}
                    rowKey={(r) => r.key}
                  />
                ),
              },
            ]}
          />
        </TabsScroll>
      </Stack>
      <ReleaseConfirm p={p} />
    </PageBody>
  );
}
