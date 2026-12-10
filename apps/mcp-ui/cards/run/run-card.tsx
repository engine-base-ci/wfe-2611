// K-1522 カード「実行の進み」（ui://kaname/card/run）。run_get の答え 1 つで下絵 v105-claude-cards の 19 状態を描く。
//   形は K-1519 の共通の形（Card・CardHead・Facts・Acts・CardSkel）・札は Badge・知らせは Callout・進みは RunSteps（本番の部品）。
//   1 枚に操作 2 つ・値 5 つまで・メニューと小窓なし。カードの中に Kaname の印を描かない（D-191.10）。字は React が字のまま出す（HTML にしない）
import type { ReactNode } from "react";
import { Badge } from "@/components/k/badge";
import type { ButtonVariant } from "@/components/k/button";
import { Callout } from "@/components/k/notice";
import { RunSteps } from "@/features/F5/delegate/run-steps";
import { useCard, type DisplayMode } from "../../lib/host";
import { Acts, Card, CardHead, CardSkel, Facts } from "../../lib/parts";
import { useRunCard, type RunCardModel } from "./run-act";
import { RunRecords } from "./run-records";
import { T, type ActKey, type ShowAct, type ShowFact } from "./run-view";
import "./run.css";

type ActsProps = Parameters<typeof Acts>[0];
type ActItem = ActsProps["acts"][number];
type FactItems = Parameters<typeof Facts>[0]["items"];

interface ActLook {
  label: string;
  variant?: ButtonVariant;
  /** Kaname を開く（元が無い間は押せない） */
  external?: boolean;
}

const LOOK: Readonly<Record<Exclude<ActKey, "logs">, ActLook>> = {
  ask: { label: "Claude に頼む", variant: "primary" },
  again: { label: "もう一度頼む", variant: "primary" },
  open: { label: "Kaname で開く", external: true },
  approve: { label: "Kaname で承認する", variant: "primary", external: true },
  write: { label: "Kaname で実施事項を書く", external: true },
  login: { label: "Kaname にログインする", variant: "primary", external: true },
  stop: { label: "止める" },
  stopYes: { label: "止める", variant: "danger" },
  cancel: { label: "やめる" },
  stopAgain: { label: "もう一度止める", variant: "danger" },
  reread: { label: "もう一度読む", variant: "primary" },
  copy: { label: "文を写す", variant: "primary" },
};

const lookOf = (key: ActKey, wideLogs: boolean): ActLook =>
  key === "logs" ? (wideLogs ? { label: "記録を開く" } : { label: "Kaname で記録を開く", external: true }) : LOOK[key];

/** 押す物（2 つまで）と、押せない訳（重ねずに空白でつなぐ） */
function actsOf(m: RunCardModel): { acts: ActsProps["acts"]; why: string | null } {
  const whys: string[] = [];
  const items = m.show.acts.map((a: ShowAct): ActItem => {
    const look = lookOf(a.key, m.wideLogs);
    const noWeb = look.external === true && m.web === null;
    const reason = a.off ?? (noWeb ? T.noWeb : undefined);
    if (reason && !whys.includes(reason)) whys.push(reason);
    return {
      label: look.label,
      ...(look.variant ? { variant: look.variant } : {}),
      ...(look.external ? { external: true } : {}),
      off: reason !== undefined || m.pending === a.key,
      onPress: () => m.press(a.key),
    };
  });
  if (items.length < 1 || items.length > 2) throw new Error(`操作は 1〜2 個（${m.show.state}・${items.length}）`);
  return { acts: items as unknown as ActsProps["acts"], why: whys.length ? whys.join(" ") : null };
}

/** カードの根の形（主の pip は inline の形で描く・K-1519 の Card は inline か fullscreen） */
const cardModeOf = (m: DisplayMode): "inline" | "fullscreen" => (m === "fullscreen" ? "fullscreen" : "inline");

function factsOf(facts: readonly ShowFact[]): ReactNode {
  if (facts.length === 0) return null;
  if (facts.length > 5) throw new Error(`値は 5 個まで（${facts.length}）`);
  const items = facts.map((f) => ({
    label: f.label,
    value: f.tm ? (
      <>
        <span className="run-tm">{f.tm}</span>
        {f.value}
      </>
    ) : (
      f.value
    ),
  }));
  return <Facts items={items as unknown as FactItems} />;
}

export function RunCard() {
  const card = useCard("run");
  const m = useRunCard(card);
  const { show, flash } = m;
  if (show.state === "run-loading") {
    return (
      <Card state={show.state} mode={cardModeOf(card.view.displayMode)} busy={false}>
        <CardSkel rows={[["half", "chip"], ["short"], ["full"], ["wide"], ["chip", "chip"]]} />
      </Card>
    );
  }
  const { acts, why } = actsOf(m);
  return (
    <Card state={show.state} mode={cardModeOf(card.view.displayMode)} busy={m.pending !== null}>
      {show.head ? (
        <div className="run-top">
          <CardHead title={show.head.title} {...(show.head.sub ? { sub: show.head.sub } : {})} />
          {show.pill ? <Badge tone={show.pill.tone}>{show.pill.text}</Badge> : null}
        </div>
      ) : null}
      {show.steps !== undefined ? <RunSteps now={show.steps} /> : null}
      {show.records ? <RunRecords records={show.records} /> : factsOf(show.facts)}
      {show.note ? <Callout tone={show.note.tone}>{show.note.text}</Callout> : null}
      <Acts
        acts={acts}
        {...(why ? { why } : {})}
        {...(flash?.kind === "sent" ? { sent: flash.text } : {})}
        {...(flash?.kind === "error" ? { error: flash.text } : {})}
      />
    </Card>
  );
}
