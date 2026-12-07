// K-1520 Claude の中のカード「1 本を確かめる」の形（下絵 v105-claude-cards の cards/one.tsx の形のまま・K-1519 の共通の形で組む）。
//   値は 5 つ（状態・担当・期限・確認項目・最後の更新）・下の操作 2 つ（Kaname で開く／Claude に頼む）。色・字は Claude の変数だけ（K-1519 の theme.css）。
//   字は React の字の差し込みだけで出す（HTML を作らない）。data-card-state は チケットの md の「もと → data-card-state」の表だけで決める。
import type { ReactElement } from "react";
import { Badge } from "@/components/k/badge";
import { Acts, Card, CardHead, CardSkel, CardState, Facts, type Act } from "../../build/parts";
import { stageTone } from "../list/model";
import { TICKET_TEXT, sentText, type OffReason, type TicketView } from "./ticket-shape";
import { useTicketCard, type CardModel, type TicketCardPress } from "./use-ticket-card";

const OFF_STATE: Readonly<Record<OffReason, string>> = {
  role: "one-viewer",
  plan: "one-plan",
  busy: "one-busy",
  stage: "one-stage",
  empty: "one-empty",
  done: "one-done",
};

/** 押せない理由をつなぐ（2 つなら空白 1 つ）。無ければ undefined */
function joinWhy(...parts: (string | null | undefined)[]): string | undefined {
  const xs = parts.filter((p): p is string => typeof p === "string" && p.length > 0);
  return xs.length > 0 ? xs.join(" ") : undefined;
}

function stateOf(m: CardModel): string {
  switch (m.kind) {
    case "loading":
      return "one-loading";
    case "failed":
      return "failed";
    case "cancelled":
      return "one-cancelled";
    case "notfound":
      return "one-notfound";
    case "error":
      return "one-error";
    case "auth":
      return "one-auth";
    case "viewPlan":
      return "one-view-plan";
    case "ready":
      if (m.sent) return "one-sent";
      return m.ask.kind === "off" ? OFF_STATE[m.ask.reason] : "one-normal";
  }
}

function TicketFacts({ view }: { view: TicketView }): ReactElement {
  return (
    <Facts
      items={[
        { label: "状態", value: <Badge tone={stageTone(view.stageKey, view.stageName)}>{view.stageName}</Badge> },
        { label: "担当", value: view.assignee },
        { label: "期限", value: <span data-late={view.late ? "" : undefined}>{view.due}</span> },
        { label: "確認項目", value: view.specs },
        { label: "最後の更新", value: view.updated },
      ]}
    />
  );
}

interface BodyProps {
  model: CardModel;
  web: string | null;
  press: TicketCardPress;
}

function Body({ model, web, press }: BodyProps): ReactElement {
  const noWeb = web === null;
  const webWhy = noWeb ? TICKET_TEXT.noWeb : undefined;
  const open: Act = { label: TICKET_TEXT.open, variant: "outlined", external: true, off: noWeb, onPress: press.open };
  const retry: Act = { label: TICKET_TEXT.retry, variant: "primary", onPress: press.retry };
  const head = <CardHead title={TICKET_TEXT.headFallback} />;

  switch (model.kind) {
    case "loading":
      return (
        <>
          <CardSkel rows={[["wide"], ["short"]]} />
          <CardSkel
            rows={[
              ["chip", "chip", "chip"],
              ["chip", "chip"],
            ]}
          />
        </>
      );
    case "failed":
      return <CardState title={TICKET_TEXT.failedTitle}>{TICKET_TEXT.failedBody}</CardState>;
    case "cancelled":
      return (
        <>
          {head}
          <CardState title={TICKET_TEXT.cancelledTitle}>{TICKET_TEXT.cancelledBody}</CardState>
          <Acts acts={[open, retry]} why={webWhy} />
        </>
      );
    case "notfound":
      return (
        <>
          {head}
          <CardState title={TICKET_TEXT.notFoundTitle}>{TICKET_TEXT.notFoundBody}</CardState>
          <Acts acts={[{ ...open, label: TICKET_TEXT.notFoundAct, onPress: press.openList }]} why={webWhy} />
        </>
      );
    case "error":
      return (
        <>
          {head}
          <CardState title={TICKET_TEXT.errorTitle}>{TICKET_TEXT.errorBody}</CardState>
          <Acts acts={[open, retry]} why={webWhy} />
        </>
      );
    case "auth":
      return (
        <>
          {head}
          <CardState title={TICKET_TEXT.authTitle}>{TICKET_TEXT.authBody}</CardState>
          <Acts
            acts={[{ label: TICKET_TEXT.login, variant: "primary", external: true, off: noWeb, onPress: press.login }]}
            why={webWhy}
          />
        </>
      );
    case "viewPlan":
      return (
        <>
          {head}
          <CardState title={TICKET_TEXT.viewPlanTitle}>{TICKET_TEXT.viewPlanBody}</CardState>
          <Acts acts={[open]} why={webWhy} />
        </>
      );
    case "ready": {
      const { view, ask, sent, error } = model;
      const askAct: Act = {
        label: TICKET_TEXT.ask,
        variant: "primary",
        off: sent || ask.kind !== "ok",
        onPress: press.ask,
      };
      return (
        <>
          <CardHead title={view.title} sub={view.number} />
          <TicketFacts view={view} />
          <Acts
            acts={[open, askAct]}
            why={joinWhy(ask.kind === "off" ? ask.why : null, webWhy)}
            sent={sent ? sentText(view) : undefined}
            error={error ?? undefined}
          />
        </>
      );
    }
  }
}

/** 部品（器を持たない）：今の形と押す手を受けて描く */
export function TicketCardView({ state, web, press }: { state: CardModel } & Omit<BodyProps, "model">): ReactElement {
  return (
    <Card state={stateOf(state)} mode="inline" busy={state.kind === "loading"}>
      <Body model={state} web={web} press={press} />
    </Card>
  );
}

/** 入口（main.tsx の mountCard が描く） */
export function TicketCard(): ReactElement {
  const { model, web, press } = useTicketCard();
  return <TicketCardView state={model} web={web} press={press} />;
}
