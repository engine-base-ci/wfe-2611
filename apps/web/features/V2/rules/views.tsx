// ルールの画面（K-2008・/ai/rules）。置き場（会社・グループ・自分）ごとに、自分のAIが必ず守ることを書く。
//   見た目だけ（値は props）。元の下絵は無い：画面の定義と決定ログ（D-126.12・D-127.11・D-152.1・D-152.4・D-152.10）から起こした案。
import { Lock, Pencil, ShieldCheck } from "lucide-react";
import type { ReactNode } from "react";
import { Badge, Button, Callout, ColorTag, Dialog } from "@/components/k";
import { Empty, ErrorState, PAGE_ERROR, PageBody } from "@/components/k";
import { PageHeader, Section, Select, Tabs, TextArea } from "@/components/k";
import { TextField, TextLink, type ColorKey } from "@/components/k";
import { type SelectOption } from "@/components/k";
import { Bar, Item, List, Note, Stack } from "@/features/V2/parts";

export interface RuleRow {
  id: string;
  /** ルールの 1 行（例：請求書の宛名は「御中」で書く） */
  title: string;
  /** 補足（いつ・なぜ）。無ければ出さない */
  detail?: string;
  /** 書いた人と直した日（例：高本 聖斗 ・ 12/20） */
  by: string;
}

/** 置き場の 1 つ（会社・グループの 1 つ・自分） */
export interface RuleShelf {
  key: string;
  name: string;
  /** グループの置き場なら色（札で出す） */
  tone?: ColorKey;
  /** 効く相手（例：社内の全員のAI） */
  appliesTo: string;
  /** 直せる人（例：管理者） */
  editor: string;
  /** 見ている人が直せるか */
  canEdit: boolean;
  /** 置ける数の上限 */
  cap: number;
  rules: readonly RuleRow[];
}

export interface RuleTab {
  key: string;
  label: string;
  shelves: readonly RuleShelf[];
}

/** 「ルールを書く」小窓に入っている値 */
export interface RuleDraft {
  /** 新しく書く／直す */
  mode: "new" | "edit";
  shelf: string;
  shelfOptions: readonly SelectOption[];
  title: string;
  detail: string;
  /** よく似たルール（書くときに出す・無ければ出さない） */
  similar?: { title: string; shelf: string };
  error?: string;
}

export interface RulesViewProps {
  tabs: readonly RuleTab[];
  /** 開いているタブ */
  tab: string;
  /** 見ている人が 1 つでも書ける置き場を持つ（無ければ「ルールを書く」を出さない） */
  canWrite: boolean;
  draft?: RuleDraft;
  /** タブを押した */
  onTab?: (key: string) => void;
  /** 読めなかった */
  failed?: boolean;
  onRetry?: () => void;
}

const idle = (): void => undefined;

function ShelfBlock({ s }: { s: RuleShelf }) {
  const title: ReactNode = s.tone ? <ColorTag color={s.tone}>{s.name}</ColorTag> : s.name;
  return (
    <Section title={title} label={`${s.name}のルール`}>
      <Stack gap="sm">
        <Bar
          left={<Note>{`効く相手：${s.appliesTo} ・ 直せる人：${s.editor}`}</Note>}
          right={
            <Badge tone={s.rules.length >= s.cap ? "warning" : "neutral"}>{`${s.rules.length} / ${s.cap} 件`}</Badge>
          }
        />
        {s.rules.length === 0 ? (
          <Empty title="ルールはまだありません">
            {s.canEdit ? "「ルールを書く」から 1 行で書けます" : `${s.editor}が書くと、ここに出ます`}
          </Empty>
        ) : (
          <List label={`${s.name}のルールの並び`}>
            {s.rules.map((r) => (
              <Item
                key={r.id}
                lead={<ShieldCheck size={16} aria-hidden="true" />}
                title={r.title}
                note={r.detail ? `${r.detail} ・ ${r.by}` : r.by}
                side={
                  s.canEdit ? (
                    <Button variant="ghost" size="sm" icon={<Pencil size={14} aria-hidden="true" />}>
                      直す
                    </Button>
                  ) : (
                    <Badge>
                      <Lock size={12} aria-hidden="true" /> 読むだけ
                    </Badge>
                  )
                }
              />
            ))}
          </List>
        )}
      </Stack>
    </Section>
  );
}

function RuleDialog({ d }: { d: RuleDraft }) {
  return (
    <Dialog
      open
      title={d.mode === "new" ? "ルールを書く" : "ルールを直す"}
      description="1 つのルールは 1 行で。自分のAIが仕事のたびに読んで守ります"
      actions={
        <>
          <Button variant="outlined">やめる</Button>
          <Button>保存する</Button>
        </>
      }
    >
      <Stack>
        <Select
          label="置き場"
          name="shelf"
          options={[...d.shelfOptions]}
          value={d.shelf}
          description="食い違ったときは 会社 > グループ > 自分 の順で効きます"
          disabled={d.mode === "edit"}
        />
        <TextField label="ルール" name="title" value={d.title} readOnly required error={d.error} />
        <TextArea
          label="補足"
          name="detail"
          value={d.detail}
          readOnly
          rows={3}
          description="いつ・なぜ守るかを書くと、自分のAIが迷いません（書かなくてもよい）"
        />
        {d.similar ? (
          <Callout tone="warn" title="よく似たルールがあります">
            {`「${d.similar.title}」（${d.similar.shelf}）。同じ中身なら、書かずにそちらを使えます`}
          </Callout>
        ) : null}
      </Stack>
    </Dialog>
  );
}

export function RulesView({ tabs, tab, canWrite, draft, onTab, failed = false, onRetry }: RulesViewProps) {
  return (
    <PageBody labelledBy="rules-title">
      <PageHeader
        id="rules-title"
        title="ルール"
        sub="自分のAIが仕事のたびに読んで、必ず守ること。会社・グループ・自分の置き場に書く"
        actions={canWrite && !failed ? <Button>＋ ルールを書く</Button> : undefined}
      />
      {failed ? (
        <ErrorState code={PAGE_ERROR.loadFailed} acts={[onRetry ?? idle]} />
      ) : (
        <Stack>
          <Tabs
            label="ルールの置き場"
            value={tab}
            {...(onTab ? { onValueChange: onTab } : {})}
            items={tabs.map((t) => ({
              value: t.key,
              label: `${t.label} ${t.shelves.reduce((n, s) => n + s.rules.length, 0)}`,
              panel: (
                <Stack gap="lg">
                  {t.shelves.map((s) => (
                    <ShelfBlock key={s.key} s={s} />
                  ))}
                </Stack>
              ),
            }))}
          />
          <Note>
            食い違ったときは 会社 &gt; グループ &gt; 自分 の順で効きます。長い手順や資料は
            <TextLink href="/knowledge">ナレッジ</TextLink>
            のページに書きます
          </Note>
        </Stack>
      )}
      {draft ? <RuleDialog d={draft} /> : null}
    </PageBody>
  );
}
