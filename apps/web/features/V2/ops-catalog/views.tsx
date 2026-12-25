"use client";
// 運営：配るもの /ops/catalog（K-2011・D-027・D-037・D-026・D-076.10・D-077.5）。見た目だけ（値は props・口は呼ばない）
//   運営が配る AI社員・担当業務・ルール・テンプレ・目標スキルを版で持ち、プランごとに出し分ける。プランの定義もここで見る。
//   版を出す前には確かめの小窓（Confirm）を挟む（全部のワークスペースに効くため）
import { Eye, Lock, Plus, Upload } from "lucide-react";
import type { ReactNode } from "react";
import { Badge, Button, Callout, Checkbox, Confirm } from "@/components/k";
import { Empty, PageBody, PageHeader, Row, Tabs } from "@/components/k";
import { TextLink } from "@/components/k";
import { RespTable, type RespColumn } from "@/features/F12/shared/resp-table";
import { Card, Grid, Note, Stack, Text } from "@/features/V2/parts";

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

function StaffPanel({ staff, acts }: { staff: readonly CatalogStaff[]; acts: Acts }) {
  if (staff.length === 0)
    return <Empty title="まだ配る AI社員がありません">作ると、選んだプランのワークスペースに既定で入ります。</Empty>;
  return (
    <Stack>
      <Note>
        既定で入ります。ワークスペースごとに使わない形にできます。中身を直せるのは運営だけです（ワークスペースは写して自分用にします）。
      </Note>
      <Grid cols={3}>
        {staff.map((s) => (
          <Card key={s.id} title={s.name} acts={<Badge>{s.version}</Badge>}>
            <Text>{s.summary}</Text>
            <Row>
              {PLAN_ORDER.map((k) => (
                <Checkbox
                  key={k}
                  size="sm"
                  name={`plan-${s.id}`}
                  value={k}
                  checked={s.plans.includes(k)}
                  onChange={(e) => acts.onTogglePlan?.(s.id, k, e.target.checked)}
                >
                  {PLAN_LABEL[k]}
                </Checkbox>
              ))}
            </Row>
            <Note>{`使っているワークスペース ${s.using} ・ 止まっている ${s.stopped} ・ 担当業務 ${s.duties}`}</Note>
            <Row>
              <ReleaseButton name={s.name} onClick={releaseOf(acts, s.id)} />
              <Button
                size="sm"
                variant="ghost"
                icon={<Eye size={14} />}
                aria-label={`${s.name} の中身を見る`}
                onClick={() => acts.onOpen?.(s.id)}
              >
                中身
              </Button>
            </Row>
          </Card>
        ))}
      </Grid>
    </Stack>
  );
}

function TablePanel<R>({
  caption,
  lead,
  foot,
  empty,
  columns,
  rows,
  rowKey,
}: {
  caption: string;
  lead: ReactNode;
  foot?: ReactNode;
  /** 0 件のときの題 */
  empty: string;
  columns: RespColumn<R>[];
  rows: readonly R[];
  rowKey: (r: R) => string;
}) {
  if (rows.length === 0) return <Empty title={empty}>{lead}</Empty>;
  return (
    <Stack>
      <Note>{lead}</Note>
      <RespTable stack="wide" caption={caption} columns={columns} rows={[...rows]} rowKey={rowKey} />
      {foot ? <Callout>{foot}</Callout> : null}
    </Stack>
  );
}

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
        sub="運営が配るものを版で持ち、プランごとに出し分けます。全部のワークスペースに効きます"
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
        <Tabs
          label="配るものの種類"
          value={p.tab}
          onValueChange={(v) => p.onTab?.(v as CatalogTab)}
          items={[
            {
              value: "staff",
              label: `AI社員 ${p.staff.length}`,
              panel: <StaffPanel staff={p.staff} acts={acts} />,
            },
            {
              value: "duties",
              label: `担当業務 ${p.duties.length}`,
              panel: (
                <TablePanel
                  caption="運営が配る担当業務"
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
      </Stack>
      <ReleaseConfirm p={p} />
    </PageBody>
  );
}
