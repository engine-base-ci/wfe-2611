// K-1521 確かめのカード：形（ConfirmView）を K-1519 の共通の形で描く（下絵 cards/confirm-log-confirm.tsx の並び）。
//   字は React の子として入れるだけ（HTML として入れない）。前 → 後（ChangeVal）と値の横の印（FieldMark）はこのカードの中の小さな 2 つ。
import type { ReactElement, ReactNode } from "react";
import { Badge } from "@/components/k/badge";
import { Callout } from "@/components/k/notice";
import { Acts, Card, CardHead, CardSkel, CardState, Facts } from "../../build/parts";
import type { ConfirmAct, ConfirmView, Fact } from "./confirm-shape";
import type { ConfirmHandlers } from "./use-confirm-card";
import "./confirm.css";

type CardMode = Parameters<typeof Card>[0]["mode"];
type FactItems = Parameters<typeof Facts>[0]["items"];
type ActList = Parameters<typeof Acts>[0]["acts"];
type ActItem = ActList[number];

export interface ConfirmCardViewProps {
  view: ConfirmView;
  on: ConfirmHandlers;
  error?: string | null;
  mode?: CardMode;
}

/** 読み込み中の棒（下絵 cf-loading：値 4 行） */
const SKEL_ROWS = [
  ["chip", "wide"],
  ["chip", "half"],
  ["chip", "half"],
  ["chip", "short"],
] as const;

/** 頭と中身の代わりに 1 つの知らせを出す状態 */
const STATE_ONLY = new Set<ConfirmView["state"]>(["auth", "notfound", "read-error", "unknown", "cancelled", "failed"]);

export function ChangeVal({ before, after }: { before: string; after: string }): ReactElement {
  return (
    <span className="ccl-change">
      <span className="ccl-before">{before}</span>
      <span className="ccl-arrow" aria-label="から">
        →
      </span>
      <span className="ccl-after">{after}</span>
    </span>
  );
}

export function FieldMark({ tone, text }: { tone: "fixed" | "bad"; text: string }): ReactElement {
  return (
    <span className="ccl-mark" data-tone={tone}>
      {text}
    </span>
  );
}

function factValue(f: Fact): ReactNode {
  if (f.before !== undefined) return <ChangeVal before={f.before} after={f.value} />;
  if (f.mark === undefined) return f.value;
  const value = f.mark.tone === "bad" && f.value !== "" ? <span className="ccl-bad">{f.value}</span> : f.value;
  return (
    <>
      {value}
      {f.value === "" ? null : " "}
      <FieldMark tone={f.mark.tone} text={f.mark.text} />
    </>
  );
}

function toAct(a: ConfirmAct, on: ConfirmHandlers): ActItem {
  const press = on[a.key];
  return {
    label: a.label,
    variant: a.variant,
    off: a.off,
    external: a.key === "open" || a.key === "login",
    ...(press === undefined ? {} : { onPress: press }),
  } as ActItem;
}

function ActsOf({
  view,
  on,
  error,
}: {
  view: ConfirmView;
  on: ConfirmHandlers;
  error: string | null;
}): ReactElement | null {
  const acts = view.acts.slice(0, 2).map((a) => toAct(a, on));
  if (acts.length === 0) return null;
  return (
    <Acts
      acts={acts as unknown as ActList}
      {...(view.note === null ? {} : { note: view.note })}
      {...(view.why === null ? {} : { why: view.why })}
      {...(view.sent === null ? {} : { sent: view.sent })}
      {...(error === null ? {} : { error })}
    />
  );
}

export function ConfirmCardView({ view, on, error = null, mode }: ConfirmCardViewProps): ReactElement {
  const cardProps = { state: view.state, busy: view.busy, ...(mode === undefined ? {} : { mode }) };
  if (STATE_ONLY.has(view.state)) {
    return (
      <Card {...cardProps}>
        <CardState title={view.title}>{view.sub ?? undefined}</CardState>
        <ActsOf view={view} on={on} error={error} />
      </Card>
    );
  }
  const items = view.facts.slice(0, 5).map((f) => ({ label: f.label, value: factValue(f) }));
  const sub = view.badge === null ? (view.sub ?? undefined) : <Badge tone={view.badge.tone}>{view.badge.text}</Badge>;
  return (
    <Card {...cardProps}>
      <CardHead title={view.title} {...(sub === undefined ? {} : { sub })} />
      {view.skel ? (
        <CardSkel rows={SKEL_ROWS} />
      ) : items.length > 0 ? (
        <Facts items={items as unknown as FactItems} />
      ) : null}
      {view.callout === null ? null : (
        <Callout tone="danger" title={view.callout.title}>
          {view.callout.body}
        </Callout>
      )}
      <ActsOf view={view} on={on} error={error} />
    </Card>
  );
}
