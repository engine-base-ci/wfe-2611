"use client";
// AI の経路 /settings/llm（K-2009・下絵）。値を受け取って描くだけ（口は呼ばない）。
//   区画は 5 つ：既定の経路・PC が閉じているとき・API キー・使える機能（3 社で同じ）・使用量。キーは預けるだけで、画面には出ない。
//   「保存する」はスマホ幅（767 以下）で下のタブの上に残る（llm-routes.css）
//   表はチケットの一覧と同じ表（ListTable）。API キーは提供者の数だけ・使える機能は決まった数行なので、絞り込みと検索は付けない
import { Badge, Button, Callout, Dialog, PageBody } from "@/components/k";
import { PageHeader, PasswordField, Radio, RadioGroup } from "@/components/k";
import { Row, Section, TextLink, type BadgeTone } from "@/components/k";
import { ListTable, type ListColumn } from "@/features/V2/list-table";
import { Bar, Card, KV, Meter, Note, Stack, Text } from "@/features/V2/parts";
import "./llm-routes.css";

export interface RouteOption {
  value: string;
  label: string;
  note: string;
}

export type KeyState = "有効" | "未登録" | "無効";
const KEY_TONE: Record<KeyState, BadgeTone> = { 有効: "success", 未登録: "neutral", 無効: "danger" };
const KEY_ACT: Record<KeyState, string> = { 有効: "失効させる", 未登録: "預ける", 無効: "新しいキーを預ける" };

export interface KeyView {
  provider: string;
  state: KeyState;
  /** 預けた日（未登録は無し） */
  since?: string;
  /** 提供者に確かめた日時（未登録は無し） */
  checked?: string;
}

export interface CapabilityView {
  name: string;
  /** 3 社とも使える（1 社でも無い機能は、どの経路でも出さない） */
  available: boolean;
}

export interface UsageView {
  label: string;
  /** 右に出す字（例「62 万 / 100 万」） */
  text: string;
  /** 上限のある物だけ棒にする */
  meter?: { value: number; max: number; tone?: "danger" | "warning" };
}

export interface RouteAlert {
  title: string;
  body: string;
  /** 主の操作（1 つ目）と戻す操作（2 つ目） */
  acts: readonly [string, string];
}

export interface LlmRoutesViewProps {
  /** 自分のAI の名前（例「高本AI」） */
  aiName: string;
  defaults: readonly RouteOption[];
  defaultValue: string;
  offline: readonly RouteOption[];
  offlineValue: string;
  /** 提供者の名前（能力の表の列） */
  providers: readonly string[];
  keys: readonly KeyView[];
  capabilities: readonly CapabilityView[];
  usage: readonly UsageView[];
  /** 自分のAI が先に言う見通し（無ければ出さない） */
  forecast?: string;
  /** キーが無効・上限に届いた などの注意（上に出す） */
  alerts?: readonly RouteAlert[];
  /** AI が止まっている（上に注意を出す）。直す画面の道 */
  stoppedHref?: string;
  /** 「キーを預ける」の小窓を開いた形（提供者の名前） */
  keyDialogFor?: string;
}

const KEY_COLUMNS: ListColumn<KeyView>[] = [
  { key: "provider", header: "提供者", cell: (r) => r.provider },
  { key: "state", header: "状態", cell: (r) => <Badge tone={KEY_TONE[r.state]}>{r.state}</Badge> },
  { key: "since", header: "預けた", cell: (r) => r.since ?? "—" },
  { key: "checked", header: "最終確認", cell: (r) => r.checked ?? "—" },
  {
    key: "act",
    header: "操作",
    cell: (r) => (
      <Button variant="ghost" size="sm" aria-label={`${r.provider}：${KEY_ACT[r.state]}`}>
        {KEY_ACT[r.state]}
      </Button>
    ),
  },
];

function capabilityColumns(providers: readonly string[]): ListColumn<CapabilityView>[] {
  return [
    { key: "name", header: "機能", cell: (r) => r.name },
    ...providers.map((name): ListColumn<CapabilityView> => ({
      key: name,
      header: name,
      cell: (r) => (r.available ? <Badge tone="success">使える</Badge> : <Badge>出さない</Badge>),
    })),
  ];
}

function RouteChoice({
  legend,
  name,
  options,
  value,
}: {
  legend: string;
  name: string;
  options: readonly RouteOption[];
  value: string;
}) {
  return (
    <RadioGroup legend={legend} hideLegend name={name} defaultValue={value}>
      {options.map((o) => (
        <Radio key={o.value} value={o.value} description={o.note}>
          {o.label}
        </Radio>
      ))}
    </RadioGroup>
  );
}

function KeyDialog({ provider }: { provider: string }) {
  return (
    <Dialog
      title="API キーを預ける"
      subtitle={provider}
      open
      onOpenChange={() => undefined}
      actions={
        <>
          <Button variant="ghost">やめる</Button>
          <Button>確かめて預ける</Button>
        </>
      }
    >
      <Stack gap="sm">
        <PasswordField
          label="API キー"
          name="llm-api-key"
          autoComplete="off"
          description="貼り付けた瞬間に暗号化して保管され、画面には二度と出ません。提供者に 1 回だけ確かめます。"
        />
        <Callout tone="info">
          キーは AI社員にも運営にも渡りません。使うのは、Kaname のサーバーで AI を動かすときだけです。
        </Callout>
      </Stack>
    </Dialog>
  );
}

export function LlmRoutesView(p: LlmRoutesViewProps) {
  return (
    <PageBody labelledBy="llm-routes-title">
      <PageHeader
        id="llm-routes-title"
        title="AI の経路"
        sub="AI をどこで動かすかを、会社の既定と PC が閉じているときの分として選びます"
      />
      {p.stoppedHref || (p.alerts && p.alerts.length > 0) ? (
        <Section label="注意">
          <Stack gap="sm">
            {p.stoppedHref ? (
              <Callout tone="warn" title="AI は止まっています">
                人が見る・押すものはそのままです。AI
                が拾う・配る・一次確認する部分だけ止まっています。止まった理由と直し方は{" "}
                <TextLink href={p.stoppedHref}>止まっているものを直す</TextLink> にあります。
              </Callout>
            ) : null}
            {(p.alerts ?? []).map((a) => (
              <Card key={a.title} title={a.title} tone="warning">
                <Text>{a.body}</Text>
                <Row>
                  <Button>{a.acts[0]}</Button>
                  <Button variant="outlined">{a.acts[1]}</Button>
                </Row>
              </Card>
            ))}
          </Stack>
        </Section>
      ) : null}
      <Section title="既定の経路">
        <Stack gap="sm">
          <Note>{`AI社員と ${p.aiName} が普段どこで動くか`}</Note>
          <RouteChoice legend="既定の経路" name="llm-default" options={p.defaults} value={p.defaultValue} />
        </Stack>
      </Section>
      <Section title="PC が閉じているとき">
        <Stack gap="sm">
          <Note>Bridge が止まっている間、溜まった仕事をどこで動かすか</Note>
          <RouteChoice legend="PC が閉じているとき" name="llm-offline" options={p.offline} value={p.offlineValue} />
          <div className="k-v2llm-save">
            <Row>
              <Button>保存する</Button>
            </Row>
          </div>
        </Stack>
      </Section>
      <Section title="API キー">
        <Stack gap="sm">
          <Bar
            left={<Note>預けるだけです。中身は画面にも記録にも出ません。</Note>}
            right={<Button variant="outlined">キーを預ける</Button>}
          />
          <ListTable label="提供者ごとの API キー" columns={KEY_COLUMNS} rows={p.keys} rowKey={(r) => r.provider} />
          <Note>預けたときに 1 回だけ提供者に確かめます。失効はすぐに効き、そのキーで動いている仕事は止まります。</Note>
        </Stack>
      </Section>
      <Section title={`使える機能は ${p.providers.length} 社で同じ`}>
        <Stack gap="sm">
          <ListTable
            label="提供者ごとの使える機能"
            columns={capabilityColumns(p.providers)}
            rows={p.capabilities}
            rowKey={(r) => r.name}
          />
          <Note>1 社でも使えない機能は、どの経路でも出しません。経路を変えても、できることは変わりません。</Note>
        </Stack>
      </Section>
      <Section title="使用量（今月）">
        <Stack gap="sm">
          <Note>提供者ごと。運営マネージドはプランの上限に含みます。</Note>
          {p.usage.map((u) =>
            u.meter ? (
              <Meter
                key={u.label}
                label={u.label}
                value={u.meter.value}
                max={u.meter.max}
                text={u.text}
                {...(u.meter.tone ? { tone: u.meter.tone } : {})}
              />
            ) : (
              <KV key={u.label} items={[{ k: u.label, v: u.text }]} />
            ),
          )}
          {p.forecast ? (
            <Card title={p.aiName} tone="ai">
              <Text>{p.forecast}</Text>
            </Card>
          ) : null}
        </Stack>
      </Section>
      {p.keyDialogFor ? <KeyDialog provider={p.keyDialogFor} /> : null}
    </PageBody>
  );
}
