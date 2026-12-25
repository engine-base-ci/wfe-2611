// 外部サービスの連携 /services（K-2009・下絵）。値を受け取って描くだけ（口は呼ばない）。
//   区画は 3 つ：使っているサービス（自動操作の可否と理由）・正規連携（つなぐ・外す）・今の接続。
import { Badge, Button, Callout, Empty, PageBody } from "@/components/k";
import { PageHeader, Section, Table, TextLink } from "@/components/k";
import { type BadgeTone, type Column } from "@/components/k";
import { Bar, Card, Grid, Item, List, Note, Stack, Text } from "@/features/V2/parts";

/** 自動操作の可否：正規連携／ブラウザ操作してよい／規約をまだ確かめていない／銀行／規約で禁止 */
export type ServiceRule = "api" | "allowed" | "unspecified" | "bank" | "forbidden";
const RULE_TONE: Record<ServiceRule, BadgeTone> = {
  api: "success",
  allowed: "success",
  unspecified: "neutral",
  bank: "danger",
  forbidden: "danger",
};

export interface ServiceView {
  id: string;
  name: string;
  rule: ServiceRule;
  /** 札の字（例「正規連携（API）」「ブラウザ操作 OK（投稿は承認必須）」） */
  ruleLabel: string;
  /** 可否の理由と、どう扱うか */
  why: string;
  /** 今の接続（例「つながっている · 12/25 06:30 に読んだ」） */
  connection: string;
  /** 接続に注意がある（画面が変わって止まっている など） */
  attention?: boolean;
}

export interface LinkView {
  id: string;
  name: string;
  scope: string;
  since: string;
  state: "有効" | "切れた";
}

export type ConnectionState = "ok" | "warning" | "danger";
const CONNECTION_TONE: Record<ConnectionState, BadgeTone> = { ok: "success", warning: "warning", danger: "danger" };

export interface ConnectionView {
  id: string;
  name: string;
  note: string;
  state: ConnectionState;
  /** 札の字（例「正常」「覚え直しが要る」） */
  label: string;
  /** 直す・変える画面へのリンク */
  link?: { href: string; label: string };
}

export interface ServicesViewProps {
  /** 自分のAI の名前（例「高本AI」） */
  aiName: string;
  services: readonly ServiceView[];
  links: readonly LinkView[];
  connections: readonly ConnectionView[];
  /** AI が止まっている（上に注意を出す）。直す画面の道 */
  stoppedHref?: string;
}

const LINK_COLUMNS: Column<LinkView>[] = [
  { key: "name", header: "サービス", cell: (r) => r.name },
  { key: "scope", header: "範囲", cell: (r) => r.scope },
  { key: "since", header: "つないだ", cell: (r) => r.since },
  {
    key: "state",
    header: "状態",
    cell: (r) => <Badge tone={r.state === "有効" ? "success" : "danger"}>{r.state}</Badge>,
  },
  {
    key: "act",
    header: "操作",
    cell: (r) => (
      <Button variant="ghost" size="sm" aria-label={`${r.name} を外す`}>
        外す
      </Button>
    ),
  },
];

function ServiceCard({ s }: { s: ServiceView }) {
  return (
    <Card title={s.name} acts={<Badge tone={RULE_TONE[s.rule]}>{s.ruleLabel}</Badge>}>
      <Text>{s.why}</Text>
      <Note>{s.attention ? <Badge tone="warning">{s.connection}</Badge> : s.connection}</Note>
    </Card>
  );
}

export function ServicesView(p: ServicesViewProps) {
  const head = (
    <PageHeader
      id="services-title"
      title="外部サービスの連携"
      sub="使っているサービスごとに、AI が自動で操作してよいか・その理由・今の接続を見ます"
    />
  );
  if (p.services.length === 0) {
    return (
      <PageBody labelledBy="services-title">
        {head}
        <Section label="使っているサービス">
          <Empty title="まだ外部サービスがありません" action={<Button>つなぐ</Button>}>
            使っている外部サービスごとに、自動操作の可否と理由・正規連携（API）のつなぎ方・今の接続を見る画面です。最初の
            1 件が入るとここに並びます。
          </Empty>
        </Section>
      </PageBody>
    );
  }
  return (
    <PageBody labelledBy="services-title">
      {head}
      {p.stoppedHref ? (
        <Section label="AI の状態">
          <Callout tone="warn" title="AI は止まっています">
            人が見る・押すものはそのままです。AI
            が拾う・配る・一次確認する部分だけ止まっています。止まった理由と直し方は{" "}
            <TextLink href={p.stoppedHref}>止まっているものを直す</TextLink> にあります。
          </Callout>
        </Section>
      ) : null}
      <Section title={`使っているサービス（${p.services.length}）`}>
        <Stack gap="sm">
          <Note>
            {`可否と理由は運営のサービス台帳で決まります。禁止と銀行は、AI が下書きまで作り、外に出す操作は人が自分の手で行います。なぜ触れないかは ${p.aiName} が答えます。`}
          </Note>
          <Grid cols={3}>
            {p.services.map((s) => (
              <ServiceCard key={s.id} s={s} />
            ))}
          </Grid>
        </Stack>
      </Section>
      <Section title={`正規連携（${p.links.length}）`}>
        <Stack gap="sm">
          <Bar
            left={<Note>サービスの画面で許可してつなぎます。ログイン情報は預けません。</Note>}
            right={<Button>つなぐ</Button>}
          />
          <Table
            caption="正規連携でつないでいるサービス"
            columns={LINK_COLUMNS}
            rows={[...p.links]}
            rowKey={(r) => r.id}
          />
        </Stack>
      </Section>
      <Section title="今の接続">
        <Stack gap="sm">
          <Note>今どこを通って動いているか。止まっているものは札の色が変わります。</Note>
          <List label="今の接続">
            {p.connections.map((c) => (
              <Item
                key={c.id}
                title={c.name}
                note={
                  c.link ? (
                    <>
                      {`${c.note} `}
                      <TextLink href={c.link.href}>{c.link.label}</TextLink>
                    </>
                  ) : (
                    c.note
                  )
                }
                side={<Badge tone={CONNECTION_TONE[c.state]}>{c.label}</Badge>}
                {...(c.state === "ok" ? {} : { tone: c.state })}
              />
            ))}
          </List>
        </Stack>
      </Section>
    </PageBody>
  );
}
