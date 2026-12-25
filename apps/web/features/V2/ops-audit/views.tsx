"use client";
// 運営：運営の記録 /ops/audit（K-2011・D-042・D-074.4・D-075.6・D-077.7）。見た目だけ（値は props・口は呼ばない）
//   全部のワークスペースをまたいで、運営の誰が・どこに・何をしたかと、セキュリティの出来事を見る入口。
//   行のワークスペースを押すと、そのワークスペースの詳細の「記録」に着く。運営の人のできることを変えるのは「運営の人」の画面
import { Download, UserCog } from "lucide-react";
import { Badge, Button, Empty, PageBody, PageHeader, Tabs, TextLink, type BadgeTone } from "@/components/k";
import { RespTable, type RespColumn } from "@/features/F12/shared/resp-table";
import { Item, List, Note, Stack } from "@/features/V2/parts";

export type OpsAuditTab = "log" | "security" | "people";

/** 行の相手のワークスペース。全部に効く操作は href を持たない */
export interface AuditPlace {
  name: string;
  /** そのワークスペースの詳細の「記録」の道 */
  href?: string;
}
export interface AuditLogRow {
  id: string;
  at: string;
  /** 運営の人の名前。仕組みが自分でした事は「自動」 */
  who: string;
  place: AuditPlace;
  what: string;
  reason: string;
}
export type SecurityState = "waiting" | "done";
export interface SecurityRow {
  id: string;
  at: string;
  what: string;
  place: AuditPlace;
  person: string;
  /** 仕組みか運営がした手当て */
  handled: string;
  state: SecurityState;
}
export interface OpsPersonRow {
  id: string;
  name: string;
  role: string;
  /** できること（「運営の人」の画面の言葉） */
  can: string;
  /** 自分の行 */
  self?: boolean;
}
export interface OpsAuditViewProps {
  tab: OpsAuditTab;
  onTab?: (tab: OpsAuditTab) => void;
  logs: readonly AuditLogRow[];
  security: readonly SecurityRow[];
  people: readonly OpsPersonRow[];
  /** 「運営の人」の画面の道 */
  teamHref: string;
  onExport?: () => void;
}

const SECURITY_STATE: Record<SecurityState, { label: string; tone: BadgeTone }> = {
  waiting: { label: "本人の確かめを待っている", tone: "warning" },
  done: { label: "済み", tone: "success" },
};

function Place({ place }: { place: AuditPlace }) {
  return place.href ? <TextLink href={place.href}>{place.name}</TextLink> : <span>{place.name}</span>;
}

const LOG_COLUMNS: RespColumn<AuditLogRow>[] = [
  { key: "at", header: "いつ", nowrap: true, cell: (r) => r.at },
  { key: "who", header: "運営の誰が", nowrap: true, cell: (r) => r.who },
  { key: "place", header: "ワークスペース", cell: (r) => <Place place={r.place} /> },
  { key: "what", header: "何をした", card: "title", cell: (r) => r.what },
  { key: "reason", header: "理由", cell: (r) => r.reason },
];

const SECURITY_COLUMNS: RespColumn<SecurityRow>[] = [
  { key: "at", header: "いつ", nowrap: true, cell: (r) => r.at },
  { key: "what", header: "出来事", card: "title", cell: (r) => r.what },
  { key: "place", header: "ワークスペース", cell: (r) => <Place place={r.place} /> },
  { key: "person", header: "人", nowrap: true, cell: (r) => r.person },
  { key: "handled", header: "手当て", cell: (r) => r.handled },
  {
    key: "state",
    header: "状態",
    nowrap: true,
    cell: (r) => <Badge tone={SECURITY_STATE[r.state].tone}>{SECURITY_STATE[r.state].label}</Badge>,
  },
];

function LogPanel({ logs }: { logs: readonly AuditLogRow[] }) {
  if (logs.length === 0)
    return (
      <Empty title="まだ運営の記録はありません">
        運営の人がワークスペースに何かをすると、ここに 1 行ずつ残ります。消すことはできません。
      </Empty>
    );
  return (
    <Stack>
      <RespTable caption="運営の記録" columns={LOG_COLUMNS} rows={[...logs]} rowKey={(r) => r.id} />
      <Note>
        同じ記録は、相手のワークスペースの「ワークスペースの管理 ›
        記録」にも出ます。ワークスペースの名前を押すと、そのワークスペースの記録だけを見られます。
      </Note>
    </Stack>
  );
}

function SecurityPanel({ security }: { security: readonly SecurityRow[] }) {
  if (security.length === 0)
    return (
      <Empty title="セキュリティの出来事はありません">
        続けて失敗したログイン・失効した鍵・いつもと違う場所からの接続があると、ここに出ます。
      </Empty>
    );
  return (
    <Stack>
      <RespTable
        stack="wide"
        caption="セキュリティの出来事"
        columns={SECURITY_COLUMNS}
        rows={[...security]}
        rowKey={(r) => r.id}
      />
      <Note>同じ出来事は、そのワークスペースの記録にも出ます。</Note>
    </Stack>
  );
}

function PeoplePanel({ people, teamHref }: { people: readonly OpsPersonRow[]; teamHref: string }) {
  return (
    <Stack>
      <List label="運営の人とできること">
        {people.map((m) => (
          <Item
            key={m.id}
            lead={<UserCog size={16} aria-hidden="true" />}
            title={m.self ? `${m.name}（自分）` : m.name}
            note={`できること：${m.can}`}
            side={<Badge>{m.role}</Badge>}
          />
        ))}
      </List>
      <Note>
        運営の人を足す・外す・できることを変えるのは <TextLink href={teamHref}>運営の人</TextLink>{" "}
        の画面で行います。変えたことは、この画面の記録に残ります。
      </Note>
    </Stack>
  );
}

export function OpsAuditView(p: OpsAuditViewProps) {
  const waiting = p.security.filter((s) => s.state === "waiting").length;
  return (
    <PageBody labelledBy="ops-audit-title">
      <PageHeader
        id="ops-audit-title"
        title="運営の記録"
        sub="運営の誰が・どのワークスペースに・何をしたか。運営がしたことは全部ここに残ります"
        actions={
          <Button
            icon={<Download size={14} />}
            disabled={p.logs.length === 0}
            {...(p.onExport ? { onClick: p.onExport } : {})}
          >
            書き出す
          </Button>
        }
      />
      <Stack>
        <Tabs
          label="運営の記録の中"
          value={p.tab}
          onValueChange={(v) => p.onTab?.(v as OpsAuditTab)}
          items={[
            { value: "log", label: `運営の記録 ${p.logs.length}`, panel: <LogPanel logs={p.logs} /> },
            {
              value: "security",
              label: waiting > 0 ? `セキュリティの出来事 ${waiting}` : "セキュリティの出来事",
              panel: <SecurityPanel security={p.security} />,
            },
            {
              value: "people",
              label: `運営の人 ${p.people.length}`,
              panel: <PeoplePanel people={p.people} teamHref={p.teamHref} />,
            },
          ]}
        />
      </Stack>
    </PageBody>
  );
}
