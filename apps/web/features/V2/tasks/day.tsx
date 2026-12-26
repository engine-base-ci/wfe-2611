"use client";
// 一日の流れの部品（K-2001）。前の「今日」の画面に在った物を、タスクの一覧の中の置き場に移した。
//   一覧の頭（動かない段・低く保つ）：日付の切り替え・朝の計画の確定と直す・自分のAIの申し送り（畳んだ 1 行）
//   先頭の区画の表の上（流れる）：夕方のまとめ・朝の見込みと使える時間
//   先頭の区画の表の下（流れる・小さい 1 行ずつ）：昨日の会話をまとめる・夕方の整理の予告
import { Bot } from "lucide-react";
import { Button, Callout, TextLink } from "@/components/k";
import { Bar, Card, Grid, Note, Stat, Text } from "@/features/V2/parts";
import { DayPick, type TaskDayData } from "./list";
import "./tasks.css";

/** 自分のAIからの申し送り（朝の 1 通） */
export interface LetterData {
  at: string;
  /** 畳んだ時に見える 1 行（まず何をするか） */
  lead?: string;
  text: string;
  links: readonly { label: string; href: string }[];
}
/** 朝：見込みと使える時間（合計が使える時間を超えたら赤） */
export interface CapacityData {
  stats: readonly { label: string; value: string }[];
  note: string;
  ai: string;
  /** 自分のAIの案をその場で入れる押す物の字 */
  act: string;
}
/** 一日の流れで一覧に足す物（どれも在る時だけ出す） */
export interface TaskDayParts {
  letter?: LetterData;
  /** 朝の計画を確定した時刻と件数 */
  plan?: string;
  /** 昨日の会話をまとめる前の知らせ */
  digest?: string;
  capacity?: CapacityData;
  /** 夕方のまとめ */
  summary?: string;
  /** 夕方に出る整理の予告 */
  evening?: { at: string; text: string };
}

/** 申し送り（畳んだ形）：まず何をするかの 1 行。開くと全文 */
function LetterFold({ aiName, h }: { aiName: string; h: LetterData }) {
  return (
    <details className="k-v2task-letter">
      <summary>
        <Bot aria-hidden="true" size={16} />
        <span>{`${aiName} · 申し送り`}</span>
        {h.lead ? <strong>{h.lead}</strong> : null}
      </summary>
      <Note>{h.at}</Note>
      <Text>
        {h.text}{" "}
        {h.links.map((l) => (
          <TextLink key={l.href} href={l.href}>
            {l.label}
          </TextLink>
        ))}
      </Text>
    </details>
  );
}

/** 一覧の頭（動かない段）：日付の切り替え → 朝の計画の確定と直す → 申し送り */
export function DayHead({
  aiName,
  day,
  parts,
  onDay,
}: {
  aiName: string;
  day: TaskDayData;
  parts: TaskDayParts;
  onDay?: (ymd: string | null) => void;
}) {
  return (
    <>
      <Bar
        left={<DayPick day={day} {...(onDay ? { onDay } : {})} />}
        right={
          parts.plan ? (
            <>
              <Note>{parts.plan}</Note>
              <Button variant="ghost" size="sm">
                直す
              </Button>
            </>
          ) : null
        }
      />
      {parts.letter ? <LetterFold aiName={aiName} h={parts.letter} /> : null}
    </>
  );
}

/** 先頭の区画の表の上（流れる）：夕方のまとめ・朝の見込みと使える時間 */
export function DayTop({ parts }: { parts: TaskDayParts }) {
  const { capacity, summary } = parts;
  if (!capacity && !summary) return null;
  return (
    <>
      {summary ? <Callout title="今日のまとめ">{summary}</Callout> : null}
      {capacity ? (
        <Card label="見込みと使える時間">
          <Grid cols={3}>
            {capacity.stats.map((s) => (
              <Stat key={s.label} label={s.label} value={s.value} />
            ))}
          </Grid>
          <Note>{capacity.note}</Note>
          <Bar
            left={<Text>{capacity.ai}</Text>}
            right={
              <Button variant="ghost" size="sm">
                {capacity.act}
              </Button>
            }
          />
        </Card>
      ) : null}
    </>
  );
}

/** 表の下の小さい 1 行：何の事か（太字）と補足 → 右に押す物 */
function AfterRow({ title, text, act }: { title: string; text: string; act: string }) {
  return (
    <Bar
      left={
        <Note>
          <strong>{title}</strong> {text}
        </Note>
      }
      right={
        <Button variant="ghost" size="sm">
          {act}
        </Button>
      }
    />
  );
}

/** 先頭の区画の表の下（流れる）：昨日の会話をまとめる・夕方の整理の予告。表の場所を取らないよう、小さい 1 行ずつ */
export function DayAfter({ parts }: { parts: TaskDayParts }) {
  const { digest, evening } = parts;
  if (!digest && !evening) return null;
  return (
    <div className="k-v2task-after">
      {digest ? <AfterRow title="昨日の会話をまとめる" text={digest} act="まとめる" /> : null}
      {evening ? <AfterRow title={`夕方 ${evening.at}`} text={evening.text} act="今すぐ整理する" /> : null}
    </div>
  );
}
