"use client";
// AI社員（/ai-staff）の見た目だけの部品（K-2006）。入力は props だけ。仮の値は sample.ts
import { Bot, Plus } from "lucide-react";
import { Badge, Button, Callout, Dialog, Empty, type BadgeTone } from "@/components/k";
import { PageBody, PageHeader, Section, TextLink } from "@/components/k";
import { Radio, RadioGroup, Select, TextField, type SelectOption } from "@/components/k";
import { Card, Grid, Item, List, Note, Stack, Text } from "@/features/V2/parts";

export interface AiStaffCard {
  id: string;
  name: string;
  /** 出どころ（運営が配布・ワークスペースで作成・個人で作成） */
  source: string;
  duties: readonly string[];
  /** 効く範囲（ワークスペース全体・グループの名前） */
  scope: string;
  entrustedTo: string;
  state: { label: string; tone: BadgeTone };
}
export interface AiStaffCatalogItem {
  key: string;
  name: string;
  does: string;
  /** 選べない訳（プランに無い など）。無ければ選べる */
  locked?: string;
}
export interface AiStaffCreate {
  sources: readonly { value: string; label: string; note: string }[];
  source: string;
  shareOptions: SelectOption[];
  share: string;
  catalog: readonly AiStaffCatalogItem[];
  catalogNote: string;
}
export interface AiStaffViewProps {
  /** 自分のAI の名前（「高本AI」） */
  cloneName: string;
  cloneNote: string;
  staff: readonly AiStaffCard[];
  /** ほかの人から託されたAI社員 */
  entrusted: readonly AiStaffCard[];
  used: number;
  limit: number;
  /** AI が止まっているとき：直す画面の道 */
  stopped?: { repairHref: string };
  /** 「AI社員を作る」の小窓を開いた形 */
  create?: AiStaffCreate;
}

function StaffCard({ s }: { s: AiStaffCard }) {
  return (
    <Card
      title={
        <TextLink href={`/ai-staff/${s.id}`}>
          <Bot size={16} aria-hidden="true" /> {s.name}
        </TextLink>
      }
      acts={<Badge>{s.source}</Badge>}
    >
      <Text>{s.duties.join(" ／ ")}</Text>
      <Note>
        効く範囲：{s.scope}・託されている人：{s.entrustedTo}
      </Note>
      <div>
        <Badge tone={s.state.tone}>{s.state.label}</Badge>
      </div>
    </Card>
  );
}

function CreateDialog({ c, cloneName }: { c: AiStaffCreate; cloneName: string }) {
  return (
    <Dialog
      title="AI社員を作る"
      size="connect"
      open
      onOpenChange={() => undefined}
      actions={
        <>
          <Button variant="ghost">やめる</Button>
          <Button>{cloneName}と担当業務を決める</Button>
        </>
      }
    >
      <Stack>
        <TextField label="名前" name="staff-name" placeholder="例：見積社員" />
        <RadioGroup legend="どこから" name="staff-source" defaultValue={c.source}>
          {c.sources.map((o) => (
            <Radio key={o.value} value={o.value} description={o.note}>
              {o.label}
            </Radio>
          ))}
        </RadioGroup>
        <Select label="誰に託す" name="staff-share" options={c.shareOptions} defaultValue={c.share} />
        <List label="運営が配っているAI社員">
          {c.catalog.map((it) => (
            <Item
              key={it.key}
              lead={<Bot size={16} aria-hidden="true" />}
              title={it.name}
              note={it.does}
              {...(it.locked ? { tone: "quiet" as const } : {})}
              side={
                it.locked ? (
                  <Badge>{it.locked}</Badge>
                ) : (
                  <Button variant="outlined" size="sm">
                    選ぶ
                  </Button>
                )
              }
            />
          ))}
        </List>
        <Note>{c.catalogNote}</Note>
      </Stack>
    </Dialog>
  );
}

export function AiStaffView(p: AiStaffViewProps) {
  const left = Math.max(p.limit - p.used, 0);
  const none = p.staff.length === 0 && p.entrusted.length === 0;
  return (
    <PageBody labelledBy="ai-staff-title">
      <PageHeader
        id="ai-staff-title"
        title="AI社員"
        sub="いるAI社員を見て、増やす・人に託す"
        actions={
          <Button icon={<Plus size={16} />} disabled={left === 0}>
            AI社員を作る
          </Button>
        }
      />
      {p.stopped ? (
        <Callout tone="warn" title="AI は止まっています">
          人が見る・押すものはそのままです。AI社員が拾う・配る・一次確認する部分だけ止まっています。止まった理由と直し方は{" "}
          <TextLink href={p.stopped.repairHref}>止まっているものを直す</TextLink> にあります。
        </Callout>
      ) : null}
      {none ? (
        <Empty
          title="まだAI社員がいません"
          icon={<Bot size={24} />}
          action={
            <Button variant="outlined" icon={<Plus size={16} />}>
              AI社員を作る
            </Button>
          }
        >
          最初の 1 体を作るとここに並びます。運営が配っているAI社員から選ぶか、{p.cloneName}
          と一緒に担当業務を決めて作れます。
        </Empty>
      ) : (
        <>
          <Card tone="ai" title={p.cloneName}>
            <Text>{p.cloneNote}</Text>
          </Card>
          <Section title={`ワークスペースのAI社員　${p.used} 体（上限 ${p.limit} 体）`}>
            <Grid cols={3}>
              {p.staff.map((s) => (
                <StaffCard key={s.id} s={s} />
              ))}
              <Card tone="quiet" label="空きの枠">
                <Text>{left > 0 ? `あと ${left} 体 作れます` : "プランの上限まで作っています"}</Text>
                <Note>体数の上限はプランで決まります。</Note>
              </Card>
            </Grid>
          </Section>
          <Section title={`託されたAI社員　${p.entrusted.length} 体`}>
            {p.entrusted.length === 0 ? (
              <Note>ほかの人から託されたAI社員はいません。託されると、ここに並びます。</Note>
            ) : (
              <Grid cols={3}>
                {p.entrusted.map((s) => (
                  <StaffCard key={s.id} s={s} />
                ))}
              </Grid>
            )}
          </Section>
        </>
      )}
      {p.create ? <CreateDialog c={p.create} cloneName={p.cloneName} /> : null}
    </PageBody>
  );
}
