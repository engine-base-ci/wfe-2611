"use client";
// この製品でできること・できないこと（K-2010・security-brief・/security）。見た目だけの部品（入力は props だけ・口を呼ばない）。
//   情シス・コンプラに、Bridge が何をして何をしないかをそのまま見せる（D-042・D-085）。主な操作は「PDFで出す」1 つ
//   「送るもの・送らないもの」はチケットの一覧と同じ表（ListTable）：AI モデルへ送るかで絞り込み・データの名前と根拠で検索
import { ArrowRight, Building2, Check, Download, Laptop, Sparkles, X } from "lucide-react";
import { Badge, Button, Callout, PageBody, PageHeader } from "@/components/k";
import { Row, Section, TextLink, type BadgeTone } from "@/components/k";
import { ListTable, type ListColumn } from "@/features/V2/list-table";
import { ToneBadge } from "@/features/V2/parts";
import { Card, Grid, Item, List, Note, Stack, Stat, Text } from "@/features/V2/parts";
import "./security-brief.css";

/** できること・できないことの 1 行（題・補足・どの記録で確かめられるか） */
export interface BriefItem {
  key: string;
  title: string;
  note: string;
  evidence: string;
}
/** データが在る場所（3 か所） */
export interface BriefPlace {
  key: "pc" | "kaname" | "model";
  title: string;
  points: readonly string[];
}
/** 場所から場所へ渡るもの・渡らないもの */
export interface BriefHop {
  key: string;
  sends: string;
  holds: string;
}
export type BriefSend = "yes" | "partial" | "no" | "none";
export interface BriefCell {
  kind: BriefSend;
  text: string;
}
export interface BriefDataRow {
  key: string;
  data: string;
  server: BriefCell;
  model: BriefCell;
  reason: string;
}
export interface SecurityBriefViewProps {
  /** 見出しの下の 1 行（誰に向けた頁か・いつの版か） */
  lead: string;
  /** 約束の札（全操作に証跡 など） */
  promises: readonly string[];
  cans: readonly BriefItem[];
  cannots: readonly BriefItem[];
  /** 場所は 3 つ・矢印は 2 本（場所の間） */
  places: readonly BriefPlace[];
  hops: readonly BriefHop[];
  rows: readonly BriefDataRow[];
  /** 表の下の約束（学習・所在・退会） */
  footnote: string;
  /** 自分のAI のひとこと（名前は本人の名前＋AI） */
  ai: { name: string; text: string };
  /** AI が止まっているとき（頁の中身は同じ・上に知らせを出す） */
  stopped?: boolean;
  auditHref: string;
  exportHref: string;
  disclosureHref: string;
}

const SEND_TONE: Record<BriefSend, BadgeTone> = {
  yes: "progress",
  partial: "warning",
  no: "neutral",
  none: "neutral",
};
const PLACE_ICON = { pc: Laptop, kaname: Building2, model: Sparkles } as const;

const cell = (c: BriefCell) =>
  c.kind === "none" ? c.text : <ToneBadge of={{ tone: SEND_TONE[c.kind], label: c.text }} />;
const SEND_LABEL: Record<BriefSend, string> = { yes: "送る", partial: "一部だけ", no: "送らない", none: "対象なし" };
const COLUMNS: ListColumn<BriefDataRow>[] = [
  { key: "data", header: "データ", cell: (r) => r.data, wrap: true },
  { key: "server", header: "Kaname のサーバーへ", cell: (r) => cell(r.server) },
  { key: "model", header: "AI モデルへ", cell: (r) => cell(r.model) },
  { key: "reason", header: "根拠", cell: (r) => r.reason, wrap: true },
];

function Marks({ kind, items, label }: { kind: "ok" | "no"; items: readonly BriefItem[]; label: string }) {
  const Icon = kind === "ok" ? Check : X;
  return (
    <List label={label}>
      {items.map((it) => (
        <Item
          key={it.key}
          lead={
            <span className="k-v2sb-mark" data-kind={kind}>
              <Icon size={16} aria-hidden="true" />
            </span>
          }
          title={it.title}
          note={it.note}
          side={<Note>{it.evidence}</Note>}
        />
      ))}
    </List>
  );
}

function Place({ place }: { place: BriefPlace }) {
  const Icon = PLACE_ICON[place.key];
  return (
    <Card
      tone="quiet"
      title={
        <>
          <Icon size={16} aria-hidden="true" /> {place.title}
        </>
      }
    >
      <ul className="k-v2sb-ul">
        {place.points.map((p) => (
          <li key={p}>{p}</li>
        ))}
      </ul>
    </Card>
  );
}

function Hop({ hop }: { hop: BriefHop }) {
  return (
    <div className="k-v2sb-arrow">
      <ArrowRight size={16} aria-hidden="true" />
      <span>{hop.sends}</span>
      <span data-no="">{hop.holds}</span>
    </div>
  );
}

export function SecurityBriefView(p: SecurityBriefViewProps) {
  const toServer = p.rows.filter((r) => r.server.kind === "yes").length;
  const notToModel = p.rows.filter((r) => r.model.kind === "no").length;
  return (
    <PageBody labelledBy="security-brief-title">
      <PageHeader
        id="security-brief-title"
        title="この製品でできること・できないこと"
        sub={p.lead}
        actions={
          <>
            <TextLink href={p.auditHref}>証跡を書き出す</TextLink>
            <Button icon={<Download size={16} />}>PDFで出す</Button>
          </>
        }
      />
      <Stack gap="lg">
        <Stack>
          {p.stopped ? (
            <Callout tone="warn" title="AI は止まっています">
              止まっている間も、この頁の中身は同じです。PDF もそのまま出せます。
            </Callout>
          ) : null}
          <Row>
            {p.promises.map((t) => (
              <Badge key={t} tone="success">
                {t}
              </Badge>
            ))}
          </Row>
          <Grid cols={4}>
            <Card label="できることの数">
              <Stat label="できること" value={p.cans.length} note="これ以外はできません" />
            </Card>
            <Card label="できないことの数">
              <Stat label="できないこと" value={p.cannots.length} note="運営のルール。誰も上書きできません" />
            </Card>
            <Card label="Kaname のサーバーに送るものの数">
              <Stat label="Kaname のサーバーに送るもの" value={toServer} note="下の表のとおり" />
            </Card>
            <Card label="AI モデルに送らないものの数">
              <Stat label="AI モデルに送らないもの" value={notToModel} note="下の表のとおり" />
            </Card>
          </Grid>
        </Stack>

        <Grid>
          <Card title="できること" acts={<Note>全部を並べています</Note>}>
            <Marks kind="ok" items={p.cans} label="できること" />
          </Card>
          <Card title="できないこと" acts={<Note>運営のルール</Note>}>
            <Marks kind="no" items={p.cannots} label="できないこと" />
          </Card>
        </Grid>

        <Section title="データの流れ">
          <Stack gap="sm">
            <Note>何がどこへ行くか。場所は 3 か所だけです。</Note>
            <div className="k-v2sb-flow">
              {p.places.flatMap((pl, i) => {
                const hop = p.hops[i];
                const place = <Place key={pl.key} place={pl} />;
                return hop ? [place, <Hop key={hop.key} hop={hop} />] : [place];
              })}
            </div>
          </Stack>
        </Section>

        <Section title="送るもの・送らないもの">
          <Stack>
            <ListTable
              label="送るもの・送らないもの"
              columns={COLUMNS}
              rows={p.rows}
              rowKey={(r) => r.key}
              groups={[
                {
                  label: "AI モデルへ",
                  options: (["yes", "partial", "no", "none"] as const)
                    .filter((k) => p.rows.some((r) => r.model.kind === k))
                    .map((k) => ({ value: k, label: SEND_LABEL[k] })),
                  of: (r) => r.model.kind,
                },
              ]}
              search={{ label: "データ・根拠で探す", text: (r) => `${r.data} ${r.reason}` }}
            />
            <Note>
              {p.footnote} データはいつでも<TextLink href={p.exportHref}>持ち出せます</TextLink>。
            </Note>
            <Card tone="ai" title={p.ai.name}>
              <Text>{p.ai.text}</Text>
            </Card>
            <Text>
              サブプロセッサ・DPA・アンインストールの検証結果は、版つきの
              <TextLink href={p.disclosureHref}>開示資料</TextLink>にあります。
            </Text>
          </Stack>
        </Section>
      </Stack>
    </PageBody>
  );
}
