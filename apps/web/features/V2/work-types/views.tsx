"use client";
// 業務の型の画面（K-2008・/ai/work-types）。置き場（運営の全社向け・運営が作った会社向け・会社・グループ・自分）ごとに、型を見る・作る・広げる。
//   見せるのは欄（いつ使う・確かめること・書式・注意と禁止・使う操作）と説明だけ（D-126.21）。見た目だけ（値は props）。
//   元の下絵は無い：画面の定義と決定ログ（D-126.4・D-126.6・D-126.9・D-126.21・D-127.11）から起こした案。
//   三画面（features/V2/detail.tsx の Panes）：左に型の表（置き場の札で絞る・検索）・右に選んだ型の中身（Detail）。表は features/V2/list-table.tsx
import { Building2, Globe, Plus, Send, User, Users } from "lucide-react";
import type { ReactNode } from "react";
import { Badge, Button, Callout, Dialog } from "@/components/k";
import { ErrorState, PAGE_ERROR, PageBody, PageHeader } from "@/components/k";
import { RadioGroup, Radio, Row, Select } from "@/components/k";
import { TextArea, TextField, TextLink } from "@/components/k";
import { type SelectOption } from "@/components/k";
import { ListTable, RowLead, RowTitle, optionsOf } from "@/features/V2/list-table";
import { type ListColumn, type ListGroup, type ListSearch } from "@/features/V2/list-table";
import { Detail, DetailSection, Facts, Panes } from "@/features/V2/detail";
import { Card, Item, KV, List, Note, Stack, Steps, Text } from "@/features/V2/parts";
import "./work-types.css";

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

/** 開いた型（右の中身）：読むだけ・直せる人には「欄を直す」 */
export interface WorkTypeOpen {
  /** 一覧のどの行か */
  id: string;
  name: string;
  desc: string;
  placeLabel: string;
  fields: TypeFields;
  edit: "none" | "fields";
}

export type WorkTypeDialog =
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
  /** 開いた型（右の中身）。無ければ「行を選ぶと…」 */
  open?: WorkTypeOpen;
  /** 1023 以下でどちらを出すか（一覧 → 行を押すと中身） */
  mview: "list" | "detail";
  /** 選んだ行を押して中身を開く先・中身から一覧へ戻る先（1023 以下） */
  openHref: string;
  backHref: string;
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

/** 札で絞る時の、置き場の短い名前 */
const PLACE_SHORT: Record<TypePlace, string> = {
  mine: "自分",
  group: "グループ",
  company: "会社",
  "ops-company": "運営（自社向け）",
  "ops-all": "はじめから",
};

type TypeRow = WorkTypeCard & { place: TypePlace; placeTitle: string };
const rowsOf = (groups: readonly WorkTypeGroup[]): TypeRow[] =>
  groups.flatMap((g) => g.types.map((t) => ({ ...t, place: g.place, placeTitle: g.title })));

const TYPE_SEARCH: ListSearch<TypeRow> = {
  label: "型の名前・説明で探す",
  text: (r) => `${r.name} ${r.desc} ${r.usedBy} ${r.placeTitle}`,
};
const TYPE_FILTER: ListGroup<TypeRow> = {
  label: "置き場",
  options: optionsOf([
    PLACE_SHORT.mine,
    PLACE_SHORT.group,
    PLACE_SHORT.company,
    PLACE_SHORT["ops-company"],
    PLACE_SHORT["ops-all"],
  ]),
  of: (r) => PLACE_SHORT[r.place],
};

/** 行の右の印と操作：運営が作成・申請中・広げる */
function RowSide({ t }: { t: TypeRow }) {
  if (t.opsMade) return <Badge>運営が作成</Badge>;
  if (t.asked) return <Badge tone="progress">{`${t.asked}に申請中`}</Badge>;
  return t.canSpread ? (
    <Button variant="ghost" size="sm" icon={<Send size={14} aria-hidden="true" />}>
      広げる
    </Button>
  ) : null;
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

/** 左の一覧：広げたいの申請（確かめる人にだけ）と、型の表。
 *  列は 3 つ（型と、その下に説明・置き場・印と操作）：左の箱の幅に収め、右端の列を切らない。使える人は右の中身に出す（探す欄では当たる） */
function TypeList({ p }: { p: WorkTypesViewProps }) {
  const picked = p.open?.id;
  const cols: readonly ListColumn<TypeRow>[] = [
    {
      key: "name",
      header: "型",
      wrap: true,
      cell: (r) => (
        <RowTitle sub={r.desc} {...(r.id === picked ? { href: p.openHref } : {})}>
          {r.name}
        </RowTitle>
      ),
    },
    {
      key: "place",
      header: "置き場",
      cell: (r) => <RowLead icon={PLACE_ICON[r.place]}>{PLACE_SHORT[r.place]}</RowLead>,
    },
    { key: "side", header: "印・操作", cell: (r) => <RowSide t={r} /> },
  ];
  const noneOfOurs = p.groups.every((g) => g.place === "ops-all" || g.types.length === 0);
  return (
    <div className="k-v2d-pane-top">
      {p.requests.length > 0 ? (
        <Card title={`広げたいの申請 ${p.requests.length} 件`} tone="warning">
          <List label="広げたいの申請">
            {p.requests.map((r) => (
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
      {noneOfOurs ? (
        <Note>{`会社・グループ・自分の型はまだありません。「型を作る」から、${p.aiName}と話して作れます。`}</Note>
      ) : null}
      <ListTable
        label="業務の型"
        columns={cols}
        rows={rowsOf(p.groups)}
        rowKey={(r) => r.id}
        groups={[TYPE_FILTER]}
        search={TYPE_SEARCH}
        {...(picked ? { openKey: picked } : {})}
      />
    </div>
  );
}

/** 右：開いた型。何の型か → 何をする所か → 置き場と直せる人 → 欄（5 つ）。押す物は下の端に残る
 *  （中身が短い型でも、押す物の帯は箱の下の端に置く：work-types.css の k-v2wt-fill） */
function TypeDetail({ o, groups }: { o: WorkTypeOpen; groups: readonly WorkTypeGroup[] }) {
  const group = groups.find((g) => g.types.some((t) => t.id === o.id));
  const row = group?.types.find((t) => t.id === o.id);
  return (
    <Detail
      tags={[
        { label: group ? PLACE_SHORT[group.place] : "型", tone: "neutral" },
        o.edit === "fields" ? { label: "欄を直せる", tone: "success" } : { label: "読むだけ", tone: "neutral" },
      ]}
      title={o.name}
      ask={
        o.edit === "fields"
          ? "欄を読んで、変えたい所があれば「欄を直す」を押します"
          : "この型の欄は直せません。会社に合わせたいことはルールに書くと、この型の上に重なって効きます"
      }
      acts={
        <Row>
          {o.edit === "fields" ? <Button>欄を直す</Button> : <TextLink href="/ai/rules">ルールに書く</TextLink>}
          {row?.canSpread && !row.asked ? (
            <Button variant="outlined" icon={<Send size={14} aria-hidden="true" />}>
              広げる
            </Button>
          ) : null}
        </Row>
      }
    >
      <DetailSection title="この型について">
        <Text>{o.desc}</Text>
        <Facts
          items={[
            { k: "置き場", v: o.placeLabel },
            { k: "使える人", v: row?.usedBy ?? "—" },
            { k: "作る人・直せる人", v: group?.note ?? "—" },
          ]}
        />
      </DetailSection>
      <DetailSection title="欄">
        <FieldsRead f={o.fields} />
      </DetailSection>
      {o.edit === "none" ? (
        <Callout title="この型の欄は直せません">
          会社に合わせたいことは
          <TextLink href="/ai/rules">ルール</TextLink>
          に書くと、この型の上に重なって効きます
        </Callout>
      ) : null}
    </Detail>
  );
}

export function WorkTypesView(p: WorkTypesViewProps) {
  const failed = p.failed ?? false;
  return (
    <PageBody labelledBy="work-types-title" fixed>
      <PageHeader
        id="work-types-title"
        title="業務の型"
        sub={`仕事のやり方の型を探して開く・作る・広げる。${p.aiName}がチケットの仕事で使います`}
        actions={failed ? undefined : <Button icon={<Plus size={16} aria-hidden="true" />}>型を作る</Button>}
      />
      {failed ? (
        <ErrorState code={PAGE_ERROR.loadFailed} acts={[p.onRetry ?? idle]} />
      ) : (
        <Panes
          label="業務の型"
          wide
          mview={p.mview}
          back={p.backHref}
          list={<TypeList p={p} />}
          detail={
            p.open ? (
              <div className="k-v2wt-fill">
                <TypeDetail o={p.open} groups={p.groups} />
              </div>
            ) : (
              <Note>行を選ぶと、ここに型の中身が出ます。</Note>
            )
          }
        />
      )}
      {p.dialog ? <DialogView d={p.dialog} /> : null}
    </PageBody>
  );
}
