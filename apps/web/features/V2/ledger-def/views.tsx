"use client";
// 台帳の形 /settings/ledgers（K-2004・下絵）。見た目だけ（口を呼ばない）。この会社の台帳の項目と段階を決める。
//   台帳ごとに画面は作らない（D-039）・台帳は「計算しないが、結果は持つ」（D-038）。
//   台帳の切り替えは下線つきのタブ（ほかの画面の見え方の切り替えと同じ部品 Tabs）。「台帳を足す」は見出しの右。
//   段階は色のタグ（台帳のカンバンの列の頭・表の段階と同じ物）。項目の表はチケットの一覧と同じ表（features/V2/list-table.tsx・探す欄と必須の札つき）。
import { Bot, Check, Plus, X } from "lucide-react";
import { Button, Callout, ColorTag, Empty, NoAccess, PageBody } from "@/components/k";
import { PageHeader, Section, Tabs, TextLink } from "@/components/k";
import { Card, Note, Split, Stack, Text } from "@/features/V2/parts";
import { ListTable, type ListColumn, type ListGroup } from "@/features/V2/list-table";
import { type RecordsStage } from "@/features/V2/records/views";
import "./ledger-def.css";

export interface LedgerChoice {
  id: string;
  name: string;
  /** その台帳に入っている件数 */
  count: number;
}
export interface LedgerField {
  id: string;
  name: string;
  /** 種類の字（文字・金額（円）・割合（%）・選択（…）・メンバー） */
  type: string;
  required: boolean;
}

export interface LedgerDefViewProps {
  /** この会社の台帳。0 個なら空の形 */
  ledgers: readonly LedgerChoice[];
  /** いま形を見ている台帳の id */
  current?: string;
  /** 段階の並び（名前と色。台帳のカンバンの列になる） */
  stages: readonly RecordsStage[];
  fields: readonly LedgerField[];
  /** 項目を足した時に、自分のAI が言うこと */
  advice?: { ai: string; text: string };
  aiStopped?: { repairHref: string };
  /** 形を変えられない人が開いた（断る） */
  forbidden?: boolean;
  /** 断る形の「マネージャーに頼む」を押した時（下絵では渡さない） */
  onAskManager?: () => void;
}

const SUB = "台帳ごとの段階（カンバンの列）と項目（表の列）を決める所です。台帳ごとに画面は作りません";

function Stages({ stages }: { stages: readonly RecordsStage[] }) {
  return (
    <ul className="k-v2ld-stages" aria-label="段階の並び">
      {stages.map((s) => (
        <li key={s.name} className="k-v2ld-stage">
          <ColorTag color={s.color}>{s.name}</ColorTag>
          <Button variant="ghost" size="sm" aria-label={`段階「${s.name}」を消す`} icon={<X size={16} />} />
        </li>
      ))}
      <li>
        <Button variant="outlined" size="sm" icon={<Plus size={16} />}>
          段階を足す
        </Button>
      </li>
    </ul>
  );
}

const FIELD_COLS: readonly ListColumn<LedgerField>[] = [
  { key: "name", header: "項目", cell: (f) => f.name },
  { key: "type", header: "種類", cell: (f) => f.type },
  {
    key: "required",
    header: "必須",
    cell: (f) =>
      f.required ? (
        <span className="k-v2ld-mark">
          <Check size={16} aria-hidden="true" /> 必須
        </span>
      ) : (
        "—"
      ),
  },
  {
    key: "acts",
    header: "操作",
    cell: (f) => <Button variant="ghost" size="sm" aria-label={`追加項目「${f.name}」を消す`} icon={<X size={16} />} />,
  },
];
const FIELD_GROUPS: readonly ListGroup<LedgerField>[] = [
  {
    key: "required",
    label: "必須",
    options: [
      { value: "yes", label: "必須", match: (f) => f.required },
      { value: "no", label: "任意", match: (f) => !f.required },
    ],
  },
];

function Fields({ fields }: { fields: readonly LedgerField[] }) {
  return (
    <ListTable
      label="項目の一覧"
      search={{ label: "項目を探す（名前・種類）", text: (f) => `${f.name} ${f.type}` }}
      columns={FIELD_COLS}
      rows={fields}
      rowKey={(f) => f.id}
      groups={FIELD_GROUPS}
    />
  );
}

export function LedgerDefView(p: LedgerDefViewProps) {
  const cur = p.ledgers.find((l) => l.id === p.current) ?? p.ledgers[0];

  if (p.forbidden) {
    return (
      <PageBody labelledBy="ledger-def-title">
        <PageHeader id="ledger-def-title" title="台帳の形" sub={SUB} />
        <NoAccess acts={[p.onAskManager ?? (() => undefined), "/records"]} />
      </PageBody>
    );
  }
  if (!cur) {
    return (
      <PageBody labelledBy="ledger-def-title">
        <PageHeader id="ledger-def-title" title="台帳の形" sub={SUB} />
        <Empty title="まだ台帳がありません" action={<Button icon={<Plus size={16} />}>台帳を足す</Button>}>
          案件・請求・問い合わせのように、この会社で追いかけたいものを台帳にします。最初の台帳を足すと、ここで項目と段階を決められます。
        </Empty>
      </PageBody>
    );
  }
  const body = (
    <Split
      main={
        <>
          {/* 左の最初の区画：見出しの上の余白を取らない（右の箱と頭をそろえる・ledger-def.css） */}
          <div className="k-v2ld-first">
            <Section title={`台帳「${cur.name}」の段階`}>
              <Stages stages={p.stages} />
            </Section>
          </div>
          <Section title="項目">
            <Fields fields={p.fields} />
            <div>
              <Button variant="outlined" size="sm" icon={<Plus size={16} />}>
                追加項目を足す
              </Button>
            </div>
          </Section>
        </>
      }
      side={
        <>
          <Card title="既存への影響">
            <Text>
              {`台帳「${cur.name}」には ${cur.count} 件あります。項目を消すと値も消えます。段階を消すと、その段階にある分は「未設定」になります。`}
            </Text>
          </Card>
          {p.advice && !p.aiStopped ? (
            <Card
              tone="ai"
              title={
                <>
                  <Bot size={16} aria-hidden="true" /> {p.advice.ai}
                </>
              }
            >
              <Text>{p.advice.text}</Text>
            </Card>
          ) : null}
          <Card tone="quiet" title="計算しないが、結果は持つ">
            <Note>
              請求や会計の計算は、それ専用のサービスに任せます。Kaname
              の台帳は「結果」だけを持ちます（請求済み・入金済み・金額）。だから台帳の形は自由に変えられます。
            </Note>
          </Card>
        </>
      }
    />
  );
  return (
    <PageBody labelledBy="ledger-def-title">
      <PageHeader
        id="ledger-def-title"
        title="台帳の形"
        sub={SUB}
        actions={
          <>
            <Button variant="outlined" icon={<Plus size={16} />}>
              台帳を足す
            </Button>
            <Button variant="ghost">やめる</Button>
            <Button icon={<Check size={16} />}>保存する</Button>
          </>
        }
      />
      <Stack>
        {p.aiStopped ? (
          <Callout tone="warn" title="AI は止まっています">
            項目と段階を決めて保存するのはそのままできます。足した項目を過去の分まで埋める所だけ止まっています。
            <TextLink href={p.aiStopped.repairHref}>止まっているものを直す</TextLink>
          </Callout>
        ) : null}
        <Tabs
          label="形を見る台帳"
          value={cur.id}
          items={p.ledgers.map((l) => ({
            value: l.id,
            label: `${l.name} ${l.count} 件`,
            panel: l.id === cur.id ? body : null,
          }))}
        />
      </Stack>
    </PageBody>
  );
}
