"use client";
// 選んだ 1 件の中身（K-2001・D-072 の型）。枠は features/V2/detail.tsx の Detail（札・題名・何をする所かの 1 行・下の端に残る押す物）。
//   承認の中身：種類・宛先・期限・作った人・経路 → 本文全部 → 自分のAIの確認メモ → この件の動き（誰が何をしたか）。押す物（承認して送る／直してから送る／AI社員に戻す）は下の端
//   タスクの中身：次の一手 → 状態・担当・期限 → つながる目標と進み → 見込みと実績 → 子タスク → この件の動き。押す物（終わりにする／引き継いでもらう／明日へ）は下の端。
//   押す物は 3 つまで（右の箱は幅 1280 で約 430。4 つ並べると 2 段になり、帯が中身に掛かる）
import { Flame } from "lucide-react";
import { Avatar, Badge, ColorTag, Prose } from "@/components/k";
import { Detail, DetailSection, Facts, Lanes, Paper } from "@/features/V2/detail";
import { type TagData } from "@/features/V2/detail";
import { Meter, Note } from "@/features/V2/parts";
import { TaskTable } from "./list";
import { Acts, AiBox } from "./rows";
import { type TaskDetailData, type TaskFactData } from "./rows";
import "./tasks.css";

/** 値の出し方：状態は色のタグ・人は丸つき・期限切れは赤と炎・ほかは字 */
function FactValue({ f }: { f: TaskFactData }) {
  if (f.stage) return <ColorTag color={f.stage.color}>{f.stage.name}</ColorTag>;
  if (f.person)
    return (
      <span className="k-list-who">
        <Avatar id={f.person} name={f.person} />
        {f.v}
      </span>
    );
  if (f.late)
    return (
      <span className="k-v2task-late">
        <Flame aria-label="期限切れ" size={14} />
        {f.v}
      </span>
    );
  return f.v;
}

/** 選んだ 1 件：何の件か（番号・札・題名）→ 何をする所か → 中身（区切りごとの小さい見出し）→ この件の動き。押す物は下の端に残る */
export function TaskDetail({ aiName, d }: { aiName: string; d: TaskDetailData }) {
  const tags: readonly TagData[] = d.number ? [{ label: d.number, tone: "neutral" }, ...d.tags] : d.tags;
  return (
    <Detail tags={tags} title={d.title} {...(d.ask ? { ask: d.ask } : {})} acts={<Acts acts={d.acts} />}>
      <DetailSection title={d.factsTitle ?? "この件について"}>
        <Facts items={d.facts.map((f) => ({ k: f.k, v: <FactValue f={f} /> }))} />
      </DetailSection>
      {d.goal ? (
        <DetailSection title="つながる目標">
          <Meter label={d.goal.title} value={d.goal.value} max={d.goal.max} text={d.goal.text} />
          {d.goal.note ? <Note>{d.goal.note}</Note> : null}
        </DetailSection>
      ) : null}
      {d.time ? (
        <DetailSection title="見込みと実績">
          <Meter label="かかった時間" value={d.time.value} max={d.time.max} text={d.time.text} />
        </DetailSection>
      ) : null}
      {d.body ? (
        <DetailSection title={d.bodyTitle ?? "送る文面"}>
          <Paper>
            {d.mail ? (
              <dl className="k-v2task-mail">
                <div>
                  <dt>宛先</dt>
                  <dd>{d.mail.to}</dd>
                </div>
                <div>
                  <dt>件名</dt>
                  <dd>{d.mail.subject}</dd>
                </div>
              </dl>
            ) : null}
            <Prose>{d.body}</Prose>
          </Paper>
        </DetailSection>
      ) : null}
      {d.aiNote ? <AiBox name={`${aiName}の確認メモ`}>{d.aiNote}</AiBox> : null}
      {d.sub ? (
        <DetailSection title={d.sub.title} acts={<Acts acts={d.sub.acts} size="sm" />}>
          <TaskTable label={d.sub.title} rows={d.sub.rows} cols={d.sub.cols} />
        </DetailSection>
      ) : null}
      <DetailSection title="この件の動き" acts={d.now ? <Badge tone="progress">{`いま：${d.now}`}</Badge> : null}>
        <Lanes label="この件の動き" log={d.log} />
      </DetailSection>
    </Detail>
  );
}
