"use client";
// 外部サービスの連携 /services（K-2009・下絵）。値を受け取って描くだけ（口は呼ばない）。
//   三画面（features/V2/detail の Panes）：左に「使っているサービス」の表（絞り込みと検索つき）と「今の接続」の表・右に選んだ 1 件（Detail）。
//   右の 1 件：自動操作の可否と理由・今の接続・正規連携（範囲・つないだ日・状態）。押す物（つなぐ・外す・覚え直させる）は下の端。
//   表はチケットの一覧と同じ表（features/V2/list-table の ListTable）。1023 以下は一覧 → 行を押すと中身 →「一覧へ」
import { Badge, Button, Callout, Empty, PageBody } from "@/components/k";
import { PageHeader, Section, TextLink } from "@/components/k";
import { type BadgeTone } from "@/components/k";
import { ListTable, type ListColumn } from "@/features/V2/list-table";
import { Detail, DetailSection, Facts, Panes, type TagData } from "@/features/V2/detail";
import { Note, Text } from "@/features/V2/parts";

/** 自動操作の可否：正規連携／ブラウザ操作してよい／規約をまだ確かめていない／銀行／規約で禁止 */
export type ServiceRule = "api" | "allowed" | "unspecified" | "bank" | "forbidden";
const RULE_TONE: Record<ServiceRule, BadgeTone> = {
  api: "success",
  allowed: "success",
  unspecified: "neutral",
  bank: "danger",
  forbidden: "danger",
};
/** 絞り込みの切り口（AI がどう触るか） */
type RuleGroup = "api" | "browser" | "hands-off";
const RULE_GROUP: Record<ServiceRule, RuleGroup> = {
  api: "api",
  allowed: "browser",
  unspecified: "hands-off",
  bank: "hands-off",
  forbidden: "hands-off",
};
/** 右の 1 件の「何をする所か」の 1 行（可否ごとの扱い） */
const RULE_ASK: Record<ServiceRule, string> = {
  api: "正規連携（API）で読み書きします。つなぐ・外すはここで行います",
  allowed: "本人がログインしたままのブラウザで、AI が操作します",
  unspecified: "規約をまだ確かめていません。確かめるまで AI は触りません",
  bank: "AI は触りません。入金は会計ソフトの正規連携を通してだけ読みます",
  forbidden: "AI は下書きまで作ります。外に出す操作は、人が自分の手で行います",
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
  /** 行を押して右に開く先（下絵では状態の道） */
  href?: string;
  /** 直す画面へのリンク（注意がある時） */
  repair?: { href: string; label: string };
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
  /** 正規連携でつないでいるサービス（id はサービスの id と同じ） */
  links: readonly LinkView[];
  connections: readonly ConnectionView[];
  /** AI が止まっている（上に注意を出す）。直す画面の道 */
  stoppedHref?: string;
  /** 右に開いているサービスの id（無ければ 1 つ目） */
  selectedId?: string;
  /** 1023 以下でどちらを出すか（一覧 → 行を押すと中身）。広い幅は両方出る */
  mview?: "list" | "detail";
  /** 中身から一覧へ戻る先（1023 以下） */
  backHref?: string;
}

const SERVICE_COLUMNS: ListColumn<ServiceView>[] = [
  {
    key: "name",
    header: "サービス",
    cell: (r) =>
      r.href ? (
        <a className="k-list-link" href={r.href}>
          {r.name}
        </a>
      ) : (
        <span className="k-list-link">{r.name}</span>
      ),
  },
  { key: "rule", header: "自動操作", cell: (r) => <Badge tone={RULE_TONE[r.rule]}>{r.ruleLabel}</Badge> },
  {
    key: "connection",
    header: "今の接続",
    wrap: true,
    cellAttrs: (r) => (r.attention ? { "data-late": "" } : {}),
    cell: (r) => r.connection,
  },
];

const CONNECTION_COLUMNS: ListColumn<ConnectionView>[] = [
  { key: "name", header: "どこを通るか", cell: (r) => r.name },
  { key: "state", header: "状態", cell: (r) => <Badge tone={CONNECTION_TONE[r.state]}>{r.label}</Badge> },
  {
    key: "note",
    header: "補足",
    wrap: true,
    cell: (r) =>
      r.link ? (
        <>
          {`${r.note} `}
          <TextLink href={r.link.href}>{r.link.label}</TextLink>
        </>
      ) : (
        r.note
      ),
  },
];

/** 選んだ 1 件：何のサービスか（可否の札と名前）→ どう扱うか → 理由 → 今の接続 → 正規連携。押す物は下の端 */
function ServiceDetail({ s, link, aiName }: { s: ServiceView; link: LinkView | undefined; aiName: string }) {
  const tags: readonly TagData[] = [
    { label: s.ruleLabel, tone: RULE_TONE[s.rule] },
    ...(s.attention ? [{ label: "注意あり", tone: "warning" as const }] : []),
  ];
  const acts = link ? (
    <Button variant="outlined" aria-label={`${s.name} を外す`}>
      外す
    </Button>
  ) : s.rule === "api" ? (
    <Button aria-label={`${s.name} をつなぐ`}>つなぐ</Button>
  ) : s.repair ? (
    <TextLink href={s.repair.href}>{s.repair.label}</TextLink>
  ) : undefined;
  return (
    <Detail tags={tags} title={s.name} ask={RULE_ASK[s.rule]} {...(acts ? { acts } : {})}>
      <DetailSection title="自動操作の可否と理由">
        <Text>{s.why}</Text>
        <Note>{`可否と理由は運営のサービス台帳で決まります。なぜ触れないかは ${aiName} が答えます。`}</Note>
      </DetailSection>
      <DetailSection title="今の接続">
        <Facts
          items={[
            { k: "状態", v: s.attention ? <Badge tone="warning">{s.connection}</Badge> : s.connection },
            ...(s.repair ? [{ k: "直す", v: <TextLink href={s.repair.href}>{s.repair.label}</TextLink> }] : []),
          ]}
        />
      </DetailSection>
      <DetailSection title="正規連携">
        {link ? (
          <Facts
            items={[
              { k: "範囲", v: link.scope },
              { k: "つないだ", v: link.since },
              { k: "状態", v: <Badge tone={link.state === "有効" ? "success" : "danger"}>{link.state}</Badge> },
            ]}
          />
        ) : (
          <Note>
            {s.rule === "api"
              ? "まだつないでいません。サービスの画面で許可してつなぎます。ログイン情報は預けません。"
              : "このサービスは、正規連携ではつなぎません。"}
          </Note>
        )}
      </DetailSection>
    </Detail>
  );
}

export function ServicesView(p: ServicesViewProps) {
  const head = (
    <PageHeader
      id="services-title"
      title="外部サービスの連携"
      sub="使っているサービスごとに、AI が自動で操作してよいか・その理由・今の接続を見て、正規連携をつなぎます"
      {...(p.services.length > 0 ? { actions: <Button>つなぐ</Button> } : {})}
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
  const selected = p.services.find((s) => s.id === p.selectedId) ?? p.services[0];
  return (
    <PageBody labelledBy="services-title" fixed>
      {head}
      <Panes
        label="外部サービス"
        wide="half"
        {...(p.mview ? { mview: p.mview } : {})}
        {...(p.backHref ? { back: p.backHref } : {})}
        {...(p.stoppedHref
          ? {
              head: (
                <Callout tone="warn" title="AI は止まっています">
                  人が見る・押すものはそのままです。AI
                  が拾う・配る・一次確認する部分だけ止まっています。止まった理由と直し方は{" "}
                  <TextLink href={p.stoppedHref}>止まっているものを直す</TextLink> にあります。
                </Callout>
              ),
            }
          : {})}
        list={
          <div className="k-v2d-pane-top">
            <Section title={`使っているサービス（${p.services.length}）`}>
              <Note>禁止と銀行は、AI が下書きまで作り、外に出す操作は人が自分の手で行います。</Note>
              <ListTable
                label="使っているサービス"
                columns={SERVICE_COLUMNS}
                rows={p.services}
                rowKey={(r) => r.id}
                {...(selected ? { openKey: selected.id } : {})}
                groups={[
                  {
                    label: "AI の触り方",
                    options: [
                      { value: "api", label: "正規連携" },
                      { value: "browser", label: "ブラウザ操作" },
                      { value: "hands-off", label: "触らない" },
                    ],
                    of: (r) => RULE_GROUP[r.rule],
                  },
                ]}
                search={{ label: "サービスを探す", text: (r) => `${r.name} ${r.ruleLabel}` }}
              />
            </Section>
            <Section title="今の接続">
              <Note>今どこを通って動いているか。止まっているものは札の色が変わります。</Note>
              <ListTable label="今の接続" columns={CONNECTION_COLUMNS} rows={p.connections} rowKey={(r) => r.id} />
            </Section>
          </div>
        }
        detail={
          selected ? (
            <ServiceDetail s={selected} link={p.links.find((l) => l.id === selected.id)} aiName={p.aiName} />
          ) : (
            <Note>行を選ぶと、ここに中身が出ます。</Note>
          )
        }
      />
    </PageBody>
  );
}
