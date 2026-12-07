// K-1523 カード「記録」の見た目：LogModel の形ごとに状態の id（data-card-state）と中身を選ぶ（下絵 cards/confirm-log-log.tsx の形・K-1519 の共通の形）
import type { ReactElement } from "react";
import { Acts, Card, CardHead, CardSkel, CardState, type Act } from "../../build/parts";
import { LogRows, RangeSeg } from "./log-rows";
import { LOG_TEXT, groupByDay, type LogRow } from "./log-view";
import { useLogCard, type LogModel } from "./use-log-card";

type Acts1or2 = readonly [Act] | readonly [Act, Act];

/** 「Kaname で開く」系：場所が無ければ押せない形（理由は noWeb） */
function webAct(m: LogModel, label: string, onPress: () => void, primary = false): Act {
  return { label, variant: primary ? "primary" : "outlined", external: true, off: m.base === null, onPress };
}
const noWebWhy = (m: LogModel): string | undefined => (m.base === null ? LOG_TEXT.noWeb : undefined);
const joinWhy = (...whys: (string | null | undefined)[]): string | undefined => {
  const s = whys.filter((w): w is string => Boolean(w)).join(" ");
  return s === "" ? undefined : s;
};

function Blocked({
  m,
  state,
  title,
  body,
  act,
  why,
}: {
  m: LogModel;
  state: string;
  title: string;
  body: string;
  act: Act;
  why?: string;
}) {
  return (
    <Card state={state} mode="inline" busy={false}>
      <CardState title={title}>{body}</CardState>
      <Acts acts={[act]} why={why} error={m.error ?? undefined} />
    </Card>
  );
}

function FullRows({ rows, onOpenTicket }: { rows: readonly LogRow[]; onOpenTicket: ((id: string) => void) | null }) {
  return (
    <>
      {groupByDay(rows, new Date()).map((g) => (
        <div key={g.label} className="ccl-day-group">
          <p className="ccl-day">{g.label}</p>
          <LogRows rows={g.rows} full oneTicket={false} onOpenTicket={onOpenTicket} />
        </div>
      ))}
    </>
  );
}

function Ready({ m }: { m: Extract<LogModel, { kind: "ready" }> }) {
  const open = webAct(m, LOG_TEXT.open, m.act.open);
  const onOpenTicket = m.base === null ? null : m.act.openTicket;
  const empty = m.rows.length === 0;
  let acts: Acts1or2 = [open];
  let why = noWebWhy(m);
  if (m.state === "lg-full" && m.nextCursor !== null) {
    acts = [open, { label: LOG_TEXT.loadMore, variant: "primary", off: m.busy, onPress: m.act.loadMore }];
  } else if ((m.state === "lg-recent" || m.state === "lg-member") && m.more.kind !== "hide") {
    const off = m.more.kind === "off";
    acts = [open, { label: m.more.label, variant: "primary", wideOnly: true, off, onPress: m.act.full }];
    why = joinWhy(why, m.more.kind === "off" ? m.more.why : null);
  }
  return (
    <Card state={m.state} mode={m.full ? "fullscreen" : "inline"} busy={false}>
      <CardHead title={m.head.title} sub={m.head.sub} />
      {m.bar ? <RangeSeg bar={m.bar} busy={m.busy} onPick={m.act.pick} /> : null}
      {m.state === "lg-nothing" ? (
        <CardState title={m.head.title === "今日の記録" ? LOG_TEXT.nothingToday : LOG_TEXT.nothingAny}>
          {LOG_TEXT.nothingBody}
        </CardState>
      ) : m.state === "lg-nohit" ? (
        <CardState title={LOG_TEXT.nohitTitle}>{LOG_TEXT.nohitBody}</CardState>
      ) : m.full && !empty && !m.oneTicket ? (
        <FullRows rows={m.rows} onOpenTicket={onOpenTicket} />
      ) : (
        <LogRows rows={m.rows} full={false} oneTicket={m.oneTicket} onOpenTicket={null} />
      )}
      <Acts acts={acts} why={why} error={m.error ?? undefined} />
    </Card>
  );
}

export function LogCardView({ model: m }: { model: LogModel }): ReactElement {
  switch (m.kind) {
    case "loading":
      return (
        <Card state="lg-loading" mode="inline" busy>
          <CardHead title={m.head.title} sub={m.head.sub} />
          <CardSkel
            rows={[
              ["chip", "wide"],
              ["chip", "half"],
              ["chip", "wide"],
              ["chip", "half"],
            ]}
          />
          <Acts
            acts={[
              { label: LOG_TEXT.open, variant: "outlined", external: true, off: true },
              { label: LOG_TEXT.more, variant: "primary", wideOnly: true, off: true },
            ]}
          />
        </Card>
      );
    case "failed":
      return (
        <Card state="failed" mode="inline" busy={false}>
          <CardState title={LOG_TEXT.failedTitle}>{LOG_TEXT.failedBody}</CardState>
        </Card>
      );
    case "cancelled":
      return (
        <Card state="lg-cancelled" mode="inline" busy={false}>
          <CardHead title={m.head.title} sub={m.head.sub} />
          <CardState title={LOG_TEXT.cancelledTitle}>{LOG_TEXT.cancelledBody}</CardState>
          <Acts
            acts={[
              webAct(m, LOG_TEXT.open, m.act.open),
              { label: LOG_TEXT.retry, variant: "primary", onPress: m.act.retry },
            ]}
            why={noWebWhy(m)}
            error={m.error ?? undefined}
          />
        </Card>
      );
    case "auth":
      return (
        <Blocked
          m={m}
          state="lg-auth"
          title={LOG_TEXT.authTitle}
          body={LOG_TEXT.authBody}
          act={webAct(m, LOG_TEXT.login, m.act.login, true)}
          why={noWebWhy(m)}
        />
      );
    case "plan":
      return (
        <Blocked
          m={m}
          state="lg-off-plan"
          title={LOG_TEXT.closedTitle}
          body={LOG_TEXT.planBody}
          act={webAct(m, LOG_TEXT.open, m.act.open)}
          why={noWebWhy(m)}
        />
      );
    case "closed":
      return (
        <Blocked
          m={m}
          state="lg-closed"
          title={LOG_TEXT.closedTitle}
          body={m.text}
          act={webAct(m, LOG_TEXT.open, m.act.open)}
          why={noWebWhy(m)}
        />
      );
    case "bad":
      return (
        <Blocked
          m={m}
          state="lg-bad"
          title={LOG_TEXT.errorTitle}
          body={m.text}
          act={webAct(m, LOG_TEXT.open, m.act.open)}
          why={noWebWhy(m)}
        />
      );
    case "error":
      return (
        <Blocked
          m={m}
          state="lg-error"
          title={LOG_TEXT.errorTitle}
          body={LOG_TEXT.errorBody}
          act={{ label: LOG_TEXT.retry, variant: "primary", onPress: m.act.retry }}
        />
      );
    case "ready":
      return <Ready m={m} />;
  }
}

/** 入口から渡すカード（mountCard は要素でなく関数を受ける） */
export function LogCard(): ReactElement {
  return <LogCardView model={useLogCard()} />;
}
