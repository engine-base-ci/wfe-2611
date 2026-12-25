// 業務の型の画面（K-2008・/ai/work-types）。置き場（運営の全社向け・運営が作った会社向け・会社・グループ・自分）ごとに、型を見る・作る・広げる。
//   見せるのは欄（いつ使う・確かめること・書式・注意と禁止・使う操作）と説明だけ（D-126.21）。見た目だけ（値は props）。
//   元の下絵は無い：画面の定義と決定ログ（D-126.4・D-126.6・D-126.9・D-126.21・D-127.11）から起こした案。
import { Building2, Globe, Send, User, Users } from "lucide-react";
import type { ReactNode } from "react";
import { Badge, Button, Callout, Dialog, Empty } from "@/components/k";
import { ErrorState, PAGE_ERROR, PageBody, PageHeader } from "@/components/k";
import { RadioGroup, Radio, Row, Section, Select } from "@/components/k";
import { TextArea, TextField, TextLink } from "@/components/k";
import { type SelectOption } from "@/components/k";
import { Card, Grid, Item, KV, List, Note, Stack, Steps, Text } from "@/features/V2/parts";

export type TypePlace = "ops-all" | "ops-company" | "company" | "group" | "mine";

export interface WorkTypeCard {
  id: string;
  name: string;
  /** 1〜2 行の説明 */
  desc: string;
  /** 使える人（例：営業に入っている人のAI） */
  usedBy: string;
  /** 運営が作成の印（運営が作った会社向け） */
  opsMade?: boolean;
  /** 広げる申請を出している先（例：営業）。出していなければ無し */
  asked?: string;
  /** 見ている人が「広げる」を押せる（自分が作った型） */
  canSpread?: boolean;
}

export interface WorkTypeGroup {
  place: TypePlace;
  title: string;
  /** 見出しの下の 1 行（だれが作り、だれが直せるか） */
  note: string;
  types: readonly WorkTypeCard[];
}

/** 広げたいの申請（その置き場を確かめる人にだけ出す） */
export interface SpreadRequest {
  id: string;
  /** 例：鈴木 一郎さんが「見積の一次返信」を 営業 で使いたい */
  text: string;
  reason: string;
}

/** 欄の中身（5 つの欄） */
export interface TypeFields {
  when: string;
  check: string;
  format: string;
  caution: string;
  /** 使う操作（運営が用意した操作の名前） */
  ops: readonly string[];
}

export type WorkTypeDialog =
  /** 型を開いた（読むだけ・直せる人には「欄を直す」） */
  | { kind: "detail"; name: string; desc: string; placeLabel: string; fields: TypeFields; edit: "none" | "fields" }
  /** 型を作る ①：どこから作るか */
  | {
      kind: "create";
      aiName: string;
      from: "talk" | "ticket";
      place: string;
      placeOptions: readonly SelectOption[];
      /** 話して作るなら頼む文・チケットから作るなら元のチケット */
      ask: string;
    }
  /** 型を作る ②：自分のAIが埋めた下書きを欄ごとに直す */
  | { kind: "draft"; aiName: string; name: string; fields: TypeFields; check: "ok" | "secret" }
  /** 広げる：グループか会社で使いたいと申請する */
  | {
      kind: "spread";
      name: string;
      to: string;
      toOptions: readonly SelectOption[];
      reason: string;
      /** 確かめる人（例：営業のマネージャー 佐藤 花子さん） */
      reviewer: string;
    };

export interface WorkTypesViewProps {
  /** 見ている人のAIの名前（例：高本AI） */
  aiName: string;
  groups: readonly WorkTypeGroup[];
  requests: readonly SpreadRequest[];
  dialog?: WorkTypeDialog;
  failed?: boolean;
  onRetry?: () => void;
}

const idle = (): void => undefined;
const STEPS = ["どこから作るか", "下書きを直す", "保存する"];

const PLACE_ICON: Record<TypePlace, ReactNode> = {
  "ops-all": <Globe size={16} aria-hidden="true" />,
  "ops-company": <Building2 size={16} aria-hidden="true" />,
  company: <Building2 size={16} aria-hidden="true" />,
  group: <Users size={16} aria-hidden="true" />,
  mine: <User size={16} aria-hidden="true" />,
};

function TypeCard({ t }: { t: WorkTypeCard }) {
  return (
    <Card
      title={t.name}
      acts={
        t.opsMade ? (
          <Badge>運営が作成</Badge>
        ) : t.asked ? (
          <Badge tone="progress">{`${t.asked}に申請中`}</Badge>
        ) : undefined
      }
    >
      <Stack gap="sm">
        <Text>{t.desc}</Text>
        <Note>{`使える人：${t.usedBy}`}</Note>
        <Row>
          <Button variant="outlined" size="sm">
            開く
          </Button>
          {t.canSpread && !t.asked ? (
            <Button variant="ghost" size="sm" icon={<Send size={14} aria-hidden="true" />}>
              広げる
            </Button>
          ) : null}
        </Row>
      </Stack>
    </Card>
  );
}

function FieldsRead({ f }: { f: TypeFields }) {
  return (
    <KV
      items={[
        { k: "いつ使う", v: f.when },
        { k: "確かめること", v: f.check },
        { k: "書式", v: f.format },
        { k: "注意と禁止", v: f.caution },
        { k: "使う操作", v: f.ops.join(" ・ ") },
      ]}
    />
  );
}

function FieldsEdit({ f }: { f: TypeFields }) {
  return (
    <Stack>
      <TextArea label="いつ使う" name="when" value={f.when} readOnly rows={2} required />
      <TextArea label="確かめること" name="check" value={f.check} readOnly rows={3} required />
      <TextArea label="書式" name="format" value={f.format} readOnly rows={2} />
      <TextArea label="注意と禁止" name="caution" value={f.caution} readOnly rows={2} />
      <TextField
        label="使う操作"
        name="ops"
        value={f.ops.join(" ・ ")}
        readOnly
        description="操作は運営が用意した物から選びます。欲しい操作は問い合わせで頼めます"
      />
    </Stack>
  );
}

function DialogView({ d }: { d: WorkTypeDialog }) {
  switch (d.kind) {
    case "detail":
      return (
        <Dialog
          open
          title={d.name}
          subtitle={d.placeLabel}
          actions={
            <>
              <Button variant="outlined">閉じる</Button>
              {d.edit === "fields" ? <Button>欄を直す</Button> : null}
            </>
          }
        >
          <Stack>
            <Text>{d.desc}</Text>
            <FieldsRead f={d.fields} />
            {d.edit === "none" ? (
              <Callout title="この型の欄は直せません">
                会社に合わせたいことは
                <TextLink href="/ai/rules">ルール</TextLink>
                に書くと、この型の上に重なって効きます
              </Callout>
            ) : null}
          </Stack>
        </Dialog>
      );
    case "create":
      return (
        <Dialog
          open
          title="型を作る"
          actions={
            <>
              <Button variant="outlined">やめる</Button>
              <Button>下書きを作ってもらう</Button>
            </>
          }
        >
          <Stack>
            <Steps items={STEPS} now={0} />
            <RadioGroup legend="どこから作るか" name="from" value={d.from}>
              <Radio value="talk">{`${d.aiName}と話して作る`}</Radio>
              <Radio value="ticket">終わったチケットから作る</Radio>
            </RadioGroup>
            <TextArea
              label={d.from === "talk" ? "どんな仕事の型ですか" : "元にするチケット"}
              name="ask"
              value={d.ask}
              readOnly
              rows={3}
            />
            <Select
              label="置き場"
              name="place"
              options={[...d.placeOptions]}
              value={d.place}
              description={`自分の型は${d.aiName}だけが使います。良ければ、あとでグループや会社に広げられます`}
            />
          </Stack>
        </Dialog>
      );
    case "draft":
      return (
        <Dialog
          open
          title="型を作る"
          subtitle={`${d.aiName}が欄を埋めました。欄ごとに直せます`}
          actions={
            <>
              <Button variant="outlined">戻る</Button>
              <Button variant="outlined">試しに動かす</Button>
              <Button disabled={d.check === "secret"}>保存する</Button>
            </>
          }
        >
          <Stack>
            <Steps items={STEPS} now={1} />
            <TextField label="型の名前" name="name" value={d.name} readOnly required />
            <FieldsEdit f={d.fields} />
            {d.check === "ok" ? (
              <Callout title="検査を通りました">必須の欄が埋まっています。ログイン情報や鍵は書かれていません</Callout>
            ) : (
              <Callout tone="danger" title="このままでは保存できません">
                「注意と禁止」にパスワードらしい字があります。消してから保存してください
              </Callout>
            )}
          </Stack>
        </Dialog>
      );
    case "spread":
      return (
        <Dialog
          open
          title="型を広げる"
          target={d.name}
          actions={
            <>
              <Button variant="outlined">やめる</Button>
              <Button>申請する</Button>
            </>
          }
        >
          <Stack>
            <Select label="どこで使いたいか" name="to" options={[...d.toOptions]} value={d.to} />
            <TextArea label="使いたい理由" name="reason" value={d.reason} readOnly rows={3} />
            <Note>{`${d.reviewer}が確かめて OK すると、そこの型になります。それまでは作った人のAIだけが使います`}</Note>
          </Stack>
        </Dialog>
      );
  }
}

export function WorkTypesView({ aiName, groups, requests, dialog, failed = false, onRetry }: WorkTypesViewProps) {
  return (
    <PageBody labelledBy="work-types-title">
      <PageHeader
        id="work-types-title"
        title="業務の型"
        sub={`仕事のやり方を型にして、${aiName}に使わせる。チケットを作るときに選ぶ`}
        actions={failed ? undefined : <Button>＋ 型を作る</Button>}
      />
      {failed ? (
        <ErrorState code={PAGE_ERROR.loadFailed} acts={[onRetry ?? idle]} />
      ) : (
        <Stack gap="lg">
          {requests.length > 0 ? (
            <Card title={`広げたいの申請 ${requests.length} 件`} tone="warning">
              <List label="広げたいの申請">
                {requests.map((r) => (
                  <Item
                    key={r.id}
                    lead={<Send size={16} aria-hidden="true" />}
                    title={r.text}
                    note={`理由：${r.reason}`}
                    side={
                      <Row>
                        <Button variant="outlined" size="sm">
                          中身を見る
                        </Button>
                        <Button size="sm">OK する</Button>
                        <Button variant="ghost" size="sm">
                          断る
                        </Button>
                      </Row>
                    }
                  />
                ))}
              </List>
            </Card>
          ) : null}
          {groups.map((g) => (
            <Section
              key={g.place}
              title={
                <>
                  {PLACE_ICON[g.place]} {`${g.title} ${g.types.length}`}
                </>
              }
              label={g.title}
            >
              <Stack gap="sm">
                <Note>{g.note}</Note>
                {g.types.length === 0 ? (
                  <Empty title="型はまだありません">
                    {g.place === "mine" ? `「型を作る」から、${aiName}と話して作れます` : null}
                  </Empty>
                ) : (
                  <Grid cols={3}>
                    {g.types.map((t) => (
                      <TypeCard key={t.id} t={t} />
                    ))}
                  </Grid>
                )}
              </Stack>
            </Section>
          ))}
        </Stack>
      )}
      {dialog ? <DialogView d={dialog} /> : null}
    </PageBody>
  );
}
