"use client";
// 支払い方法を登録する（K-2010・billing-setup・/billing-setup）。見た目だけの部品（入力は props だけ・口を呼ばない）。
//   プランを選び、カードは Stripe の画面で登録する。カード番号はここを通らない。請求書払いなら何もしなくてよい（D-082）。
//   外枠なしの画面（ログインの外と同じ細い箱）。地の色は画面いっぱいに同じ色（真ん中の列だけ色が違う、を作らない）。進みは棒（Meter）と手順の字。
//   その場で持つのは「どちらの支払い方法を選んでいるか」だけ（主ボタンの字が変わる）
import { useState } from "react";
import { ArrowRight, CreditCard, FileText } from "lucide-react";
import { Button, Callout, PageBody, PageHeader, Radio, RadioGroup } from "@/components/k";
import { Center, KV, Meter, Note, Stack, Steps } from "@/features/V2/parts";
import "./billing-setup.css";

export type BillingMethod = "card" | "invoice";
export interface BillingPlan {
  id: string;
  name: string;
  price: string;
  note: string;
}
/** 選ぶ前 */
export interface BillingChoose {
  kind: "choose";
  plans: readonly BillingPlan[];
  /** 最初に選んである plan の id */
  plan: string;
  /** 最初に選んである支払い方法 */
  method: BillingMethod;
}
/** 登録が済んだ（カード・請求書払いのどちらも） */
export interface BillingDone {
  kind: "done";
  title: string;
  sub: string;
  facts: readonly { k: string; v: string }[];
  next: { href: string; label: string };
}
/** カードが拒否された */
export interface BillingDeclined {
  kind: "declined";
  title: string;
  sub: string;
  body: string;
}
export interface BillingSetupViewProps {
  /** 箱の上の小さい字（製品名と会社名） */
  brand: string;
  /** 選ぶ前の見出しの下の 1 行 */
  lead: string;
  steps: readonly string[];
  /** いまの手順（0 始まり。全部済んだら steps の数） */
  now: number;
  phase: BillingChoose | BillingDone | BillingDeclined;
}

const TITLE_ID = "billing-setup-title";

function Choose({ lead, phase }: { lead: string; phase: BillingChoose }) {
  const [method, setMethod] = useState<BillingMethod>(phase.method);
  const card = method === "card";
  return (
    <PageBody labelledBy={TITLE_ID}>
      <PageHeader id={TITLE_ID} title="支払い方法を登録する" sub={lead} />
      <Stack>
        <RadioGroup legend="プラン" name="plan" defaultValue={phase.plan}>
          {phase.plans.map((pl) => (
            <Radio key={pl.id} value={pl.id} description={pl.note}>
              {pl.name} ・ {pl.price}
            </Radio>
          ))}
        </RadioGroup>
        <RadioGroup
          legend="支払い方法"
          name="method"
          defaultValue={phase.method}
          onValueChange={(v) => setMethod(v === "invoice" ? "invoice" : "card")}
        >
          <Radio value="card" description="Stripe の画面で登録します。カード番号は Kaname を通りません">
            カード（Stripe）
          </Radio>
          <Radio value="invoice" description="毎月の請求書を受け取り、振込で払います。運営が入金を記録します">
            請求書払い
          </Radio>
        </RadioGroup>
        <div className="k-v2bs-acts">
          <Button size="lg" icon={card ? <CreditCard size={16} /> : <FileText size={16} />}>
            {card ? "Stripe で登録する" : "請求書払いにする"}
          </Button>
        </div>
        <Note>
          {card
            ? "Stripe の画面が開きます。戻ってくると、登録の結果がここに出ます。"
            : "カードの登録は要りません。毎月 1 日に請求書が届きます。"}
        </Note>
      </Stack>
    </PageBody>
  );
}

function Done({ phase }: { phase: BillingDone }) {
  return (
    <PageBody labelledBy={TITLE_ID}>
      <PageHeader id={TITLE_ID} title={phase.title} sub={phase.sub} />
      <Stack>
        <KV items={phase.facts} />
        <div className="k-v2bs-acts">
          <a className="k-btn" data-variant="primary" data-size="lg" href={phase.next.href}>
            <span aria-hidden="true">
              <ArrowRight size={16} />
            </span>
            {phase.next.label}
          </a>
        </div>
      </Stack>
    </PageBody>
  );
}

function Declined({ phase }: { phase: BillingDeclined }) {
  return (
    <PageBody labelledBy={TITLE_ID}>
      <PageHeader id={TITLE_ID} title={phase.title} sub={phase.sub} />
      <Stack>
        <Callout tone="warn">{phase.body}</Callout>
        <div className="k-v2bs-acts">
          <Button size="lg" icon={<CreditCard size={16} />}>
            別のカードで登録する
          </Button>
          <Button size="lg" variant="outlined" icon={<FileText size={16} />}>
            請求書払いにする
          </Button>
        </div>
      </Stack>
    </PageBody>
  );
}

export function BillingSetupView(p: BillingSetupViewProps) {
  // 進みの棒：いまの手順までを塗る（全部済んだら端まで）
  const at = Math.min(p.now + 1, p.steps.length);
  return (
    <div className="k-root k-v2bs-page">
      <Center>
        <Stack gap="sm">
          <Note>{p.brand}</Note>
          <Meter label="登録の進み" value={at} max={p.steps.length} text={`${at} / ${p.steps.length}`} />
          <Steps items={p.steps} now={p.now} />
        </Stack>
        <div className="k-v2bs-box">
          {p.phase.kind === "choose" ? (
            <Choose lead={p.lead} phase={p.phase} />
          ) : p.phase.kind === "done" ? (
            <Done phase={p.phase} />
          ) : (
            <Declined phase={p.phase} />
          )}
        </div>
      </Center>
    </div>
  );
}
