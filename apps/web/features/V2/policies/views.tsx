// ルール /policies の見た目（K-2007）。入力は props だけ（口を呼ばない）。仮の値は sample.ts
import { Ban, Clock, Flag, Inbox, Lock, Pencil, Plus, ShieldCheck, X } from "lucide-react";
import type { ReactNode } from "react";
import { Badge, Button, Callout, ColorTag, Dialog, PageBody, PageHeader } from "@/components/k";
import { Section, Select, Table, TextArea, TextField, TextLink } from "@/components/k";
import type { BadgeTone, ColorKey, Column, SelectOption } from "@/components/k";
import { Bar, Card, Grid, Item, KV, List, Note, Stack, Text } from "@/features/V2/parts";
import "./policies.css";

/** ルールの種類：やらせない／必ず承認／下書きまで／やり方（好み） */
export type PolicyKind = "deny" | "approve" | "draft" | "way";
export interface Policy {
  id: string;
  kind: PolicyKind;
  title: string;
  note: string;
}
/** 範囲の札（運営／会社／グループ／自分） */
export interface PolicyScope {
  key: string;
  name: string;
  color: ColorKey;
  /** 札の頭に出す「編集できる人」 */
  editor: string;
  /** 見ている人がこの範囲を直せる */
  editable: boolean;
  /** 運営のルール（誰も変えられない） */
  locked?: boolean;
  rules: readonly Policy[];
}
export interface PolicyLevel {
  kind: PolicyKind | "auto";
  items: readonly string[];
}
/** AI にやらせる範囲（4 段）と、自分のAI からの提案 */
export interface PolicyLadder {
  levels: readonly PolicyLevel[];
  aiName: string;
  aiText: string;
}
export interface AlwaysAllow {
  id: string;
  tool: string;
  target: string;
  date: string;
}
/** 自分のAI の許可（見ている本人だけに効く） */
export interface PolicyMine {
  mode: string;
  modeNote: string;
  allows: readonly AlwaysAllow[];
}
/** 「直す」の小窓 */
export interface PolicyEdit {
  scopeName: string;
  rule: Policy;
  kindOptions: readonly SelectOption[];
}
export interface PoliciesViewProps {
  /** この会社の範囲の並び（例「会社 › グループ › 個人」） */
  layers: string;
  scopes: readonly PolicyScope[];
  /** 会社の範囲を直せる人だけに出す */
  ladder?: PolicyLadder;
  mine: PolicyMine;
  edit?: PolicyEdit;
  /** AI が止まっているときの直し先 */
  stoppedHref?: string;
}

const KIND: Record<PolicyKind | "auto", { tone: BadgeTone; label: string; icon: ReactNode }> = {
  auto: { tone: "success", label: "自動でよい", icon: <ShieldCheck size={16} /> },
  draft: { tone: "warning", label: "下書きまで", icon: <Clock size={16} /> },
  approve: { tone: "warning", label: "必ず承認", icon: <Inbox size={16} /> },
  deny: { tone: "danger", label: "やらせない", icon: <Ban size={16} /> },
  way: { tone: "ai", label: "やり方", icon: <Flag size={16} /> },
};

function ScopeCard({ s }: { s: PolicyScope }) {
  const canAdd = s.editable && !s.locked;
  return (
    <Stack gap="sm">
      <Bar
        left={
          <>
            <ColorTag color={s.color}>{s.name}</ColorTag>
            <Note>{`${s.rules.length} 件`}</Note>
          </>
        }
        right={
          <span className="k-v2po-who">
            {canAdd ? <Pencil size={14} aria-hidden="true" /> : <Lock size={14} aria-hidden="true" />}
            {s.locked ? "変えられない" : canAdd ? `編集：${s.editor}` : `編集：${s.editor} ・ 見るだけ`}
          </span>
        }
      />
      {s.rules.length > 0 ? (
        <List label={`${s.name} のルール`}>
          {s.rules.map((r) => (
            <Item
              key={r.id}
              lead={KIND[r.kind].icon}
              title={r.title}
              note={r.note}
              side={
                <>
                  <Badge tone={KIND[r.kind].tone}>{KIND[r.kind].label}</Badge>
                  {canAdd ? (
                    <Button variant="ghost" size="sm" icon={<Pencil size={14} />}>
                      直す
                    </Button>
                  ) : null}
                </>
              }
            />
          ))}
        </List>
      ) : (
        <Card tone="quiet" label={`${s.name} のルールはまだありません`}>
          <Text>この範囲のルールはまだありません</Text>
          <Note>
            {canAdd ? `${s.editor} が足せます。上の範囲のルールはそのまま効きます。` : `足せるのは ${s.editor}`}
          </Note>
        </Card>
      )}
      {canAdd ? (
        <div>
          <Button variant="outlined" size="sm" icon={<Plus size={14} />}>
            足す
          </Button>
        </div>
      ) : null}
    </Stack>
  );
}

function LadderSection({ l }: { l: PolicyLadder }) {
  return (
    <Section title="AI にやらせる範囲">
      <Stack>
        <Note>4 段です。上の段ほど AI が自分で進めます。ルールはこの段を動かします。</Note>
        <KV
          items={l.levels.map((lv) => ({
            k: <Badge tone={KIND[lv.kind].tone}>{KIND[lv.kind].label}</Badge>,
            v: (
              <span className="k-v2po-chips">
                {lv.items.map((x) => (
                  <Badge key={x}>{x}</Badge>
                ))}
              </span>
            ),
          }))}
        />
        <Card
          tone="ai"
          title={`${l.aiName} から`}
          acts={
            <>
              <Button variant="outlined">そうする</Button>
              <Button variant="ghost">今のまま</Button>
            </>
          }
        >
          <Text>{l.aiText}</Text>
        </Card>
      </Stack>
    </Section>
  );
}

const ALLOW_COLUMNS: Column<AlwaysAllow>[] = [
  { key: "tool", header: "道具", cell: (r) => r.tool },
  { key: "target", header: "対象", cell: (r) => <span className="k-v2po-code">{r.target}</span> },
  { key: "date", header: "いつ", cell: (r) => r.date },
  {
    key: "act",
    header: "操作",
    cell: () => (
      <Button variant="ghost" size="sm" icon={<X size={14} />}>
        取り消す
      </Button>
    ),
  },
];

function MineSection({ m }: { m: PolicyMine }) {
  return (
    <Section title="自分のAI の許可（あなただけに効く）">
      <Stack>
        <Note>許可のモードと、会話で「いつも許可」にしたものです。取り消すと、次からまた聞きます。</Note>
        <KV items={[{ k: "許可のモード", v: `${m.mode}（${m.modeNote}）` }]} />
        {m.allows.length > 0 ? (
          <Table caption="いつも許可にしたもの" columns={ALLOW_COLUMNS} rows={[...m.allows]} rowKey={(r) => r.id} />
        ) : (
          <Note>「いつも許可」にしたものはまだありません。</Note>
        )}
      </Stack>
    </Section>
  );
}

function EditDialog({ e }: { e: PolicyEdit }) {
  return (
    <Dialog
      open
      title="ルールを直す"
      target={`${e.scopeName} のルール`}
      actions={
        <>
          <Button variant="ghost">やめる</Button>
          <Button>保存する</Button>
        </>
      }
    >
      <Stack>
        <TextField label="ルール" name="policy-title" defaultValue={e.rule.title} />
        <TextArea label="理由・補足" name="policy-note" rows={3} defaultValue={e.rule.note} />
        <Select
          label="AI にどこまでやらせるか"
          name="policy-kind"
          options={[...e.kindOptions]}
          defaultValue={e.rule.kind}
        />
      </Stack>
    </Dialog>
  );
}

export function PoliciesView(p: PoliciesViewProps) {
  return (
    <PageBody labelledBy="policies-title">
      <PageHeader id="policies-title" title="ルール" sub="AI にやらせる範囲を決めます。運営のルールは変えられません" />
      <Stack gap="lg">
        {p.stoppedHref ? (
          <Callout tone="warn" title="AI は止まっています">
            ルールは見られ、直せます。直した内容は AI が動き出したときから効きます。止まった理由と直し方は{" "}
            <TextLink href={p.stoppedHref}>覚え直させる</TextLink> にあります。
          </Callout>
        ) : null}
        <Section title="範囲ごとのルール">
          <Stack>
            <Note>
              {`範囲：${p.layers}。決まり（やらせない・必ず承認）は上の範囲ほど強く、下の範囲で緩められません。やり方・好みは近い範囲が勝ちます。`}
            </Note>
            <Grid cols={3}>
              {p.scopes.map((s) => (
                <ScopeCard key={s.key} s={s} />
              ))}
            </Grid>
          </Stack>
        </Section>
        {p.ladder ? <LadderSection l={p.ladder} /> : null}
        <MineSection m={p.mine} />
      </Stack>
      {p.edit ? <EditDialog e={p.edit} /> : null}
    </PageBody>
  );
}
