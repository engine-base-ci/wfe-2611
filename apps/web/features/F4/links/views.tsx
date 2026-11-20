"use client";
// 子チケット・つながりの見た目（段 5・K-452・キャンバス TdLink。枝 c/段5 の下絵・部品先行）。口とはまだつながず、値と押したときの関数を props で受けて描くだけ。
//   代表に聞くことのおすすめ：つながりは「関連」「派生元」の 2 つだけ（絵の提案文「これが終わったら始める」は使わない）。
//   子チケットは「子チケットを作る」から（親の担当・期限を写せる）。つながりは今あるチケットを探して足す／外す（チケットは消えない）。
import type { ChangeEvent } from "react";
import { Badge, Button, Confirm, Dialog, Tabs, TextField, type BadgeTone } from "@/components/k";
import "./links.css";

const noop = (): void => undefined;

export type StageTone = "neutral" | "progress" | "success";

export interface TicketRef {
  /** 「EG-097」など */
  number: string;
  title: string;
  /** 段の名前（「完了」「作業中」） */
  stage: string;
  stageTone: StageTone;
}
export interface LinkRow extends TicketRef {
  id: string;
  kind: "related" | "derived";
}

export const LINK_KIND_LABEL: Record<LinkRow["kind"], string> = {
  derived: "派生元",
  related: "関連",
};
const LINK_KIND_HELP: Record<LinkRow["kind"], string> = {
  related: "つながりがあるだけ。順番は決めない",
  derived: "このチケットは、選んだチケットから生まれた",
};

const TONE: Record<StageTone, BadgeTone> = { neutral: "neutral", progress: "progress", success: "success" };

function StageBadge({ t }: { t: TicketRef }) {
  return <Badge tone={TONE[t.stageTone]}>{t.stage}</Badge>;
}

export interface LinksSectionProps {
  /** 子チケット */
  childTickets: readonly TicketRef[];
  links: readonly LinkRow[];
  onAddChild?: () => void;
  onAddLink?: () => void;
  onUnlink?: (id: string) => void;
}

/** 詳細の「子チケット・つながり」のカード（外側のクラスは詳細のカードのまま） */
export function LinksSection({ childTickets, links, onAddChild, onAddLink, onUnlink }: LinksSectionProps) {
  const kinds: LinkRow["kind"][] = ["derived", "related"];
  return (
    <section className="k-detail-links" aria-label="子チケット・つながり">
      <div className="k-detail-links-head">
        <h2>子チケット・つながり</h2>
        <Button variant="outlined" size="sm" onClick={onAddChild}>
          子を足す
        </Button>
        <Button variant="outlined" size="sm" onClick={onAddLink}>
          つながりを足す
        </Button>
      </div>
      <div className="k-f4-links-body">
        <div className="k-f4-links-group">
          <h3>{`子チケット ${childTickets.length}`}</h3>
          {childTickets.length === 0 ? (
            <p className="k-f4-links-empty">子チケットはまだありません。「子を足す」から作れます。</p>
          ) : (
            <ul className="k-f4-links-list">
              {childTickets.map((c) => (
                <li key={c.number} className="k-f4-links-row">
                  <span className="k-f4-links-no">{c.number}</span>
                  <span className="k-f4-links-title">{c.title}</span>
                  <StageBadge t={c} />
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="k-f4-links-group">
          <h3>{`つながり ${links.length}`}</h3>
          {links.length === 0 ? (
            <p className="k-f4-links-empty">つながりはまだありません。「つながりを足す」から足せます。</p>
          ) : (
            <ul className="k-f4-links-list">
              {kinds.flatMap((k) =>
                links
                  .filter((l) => l.kind === k)
                  .map((l) => (
                    <li key={l.id} className="k-f4-links-row">
                      <Badge tone="neutral">{LINK_KIND_LABEL[l.kind]}</Badge>
                      <span className="k-f4-links-no">{l.number}</span>
                      <span className="k-f4-links-title">{l.title}</span>
                      <StageBadge t={l} />
                      <Button
                        variant="ghost"
                        size="sm"
                        aria-label={`${l.number} とのつながりを外す`}
                        onClick={() => onUnlink?.(l.id)}
                      >
                        外す
                      </Button>
                    </li>
                  )),
              )}
            </ul>
          )}
        </div>
      </div>
    </section>
  );
}

export interface LinkCandidate extends TicketRef {
  /** グループの名前（「営業」） */
  group: string;
  /** もうつながっている（選べない） */
  linked?: boolean;
}

export interface LinkAddDialogProps {
  open: boolean;
  /** いま開いているチケット */
  ticket: { number: string; title: string };
  kind: LinkRow["kind"];
  query: string;
  candidates: readonly LinkCandidate[];
  /** 選んだ候補の番号 */
  selected: string | null;
  busy?: boolean;
  onKind?: (kind: LinkRow["kind"]) => void;
  onQuery?: (query: string) => void;
  onSelect?: (number: string) => void;
  onSubmit?: () => void;
  onCancel?: () => void;
  /** 「子チケットを作る」（作る面を、親を決めて開く） */
  onCreateChild?: () => void;
}

function Candidates({ p }: { p: LinkAddDialogProps }) {
  if (p.candidates.length === 0) {
    return (
      <p className="k-f4-links-none" role="status">
        合うチケットがありません。番号か題名の一部で探してください。
      </p>
    );
  }
  return (
    <ul className="k-f4-links-cands" aria-label="候補">
      {p.candidates.map((c) => (
        <li key={c.number}>
          <button
            type="button"
            className="k-f4-links-cand"
            aria-pressed={p.selected === c.number}
            {...(c.linked ? { "aria-disabled": true, tabIndex: -1 } : { onClick: () => p.onSelect?.(c.number) })}
          >
            <span className="k-f4-links-no">{c.number}</span>
            <span className="k-f4-links-title">{c.title}</span>
            <span className="k-f4-links-no">{c.group}</span>
            <StageBadge t={c} />
            {c.linked ? <span className="k-f4-links-no">もうつながっている</span> : null}
          </button>
        </li>
      ))}
    </ul>
  );
}

function LinkPanel({ p }: { p: LinkAddDialogProps }) {
  return (
    <div className="k-dialog-stack">
      <fieldset className="k-dialog-group">
        <legend>つながりの種類</legend>
        <div className="k-f4-links-types">
          {(["related", "derived"] as const).map((k) => (
            <label key={k} className="k-dialog-check">
              <input type="radio" name="link-kind" checked={p.kind === k} onChange={() => p.onKind?.(k)} />
              <span>
                {LINK_KIND_LABEL[k]}
                <small>{LINK_KIND_HELP[k]}</small>
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      <TextField
        label="チケットを探す"
        name="link-query"
        placeholder="番号か題名で探す"
        value={p.query}
        {...(p.onQuery
          ? { onChange: (e: ChangeEvent<HTMLInputElement>) => p.onQuery?.(e.target.value) }
          : { readOnly: true })}
      />
      <Candidates p={p} />
    </div>
  );
}

function ChildPanel({ onCreateChild }: { onCreateChild?: (() => void) | undefined }) {
  return (
    <div className="k-dialog-stack">
      <p className="k-f4-links-note">
        子チケットは、親の担当・期限を写して作れます。作る面が、このチケットを親にして開きます。
      </p>
      <Button variant="outlined" onClick={onCreateChild}>
        子チケットを作る
      </Button>
    </div>
  );
}

/** つながりを足す小窓（今あるチケットとつなぐ／子チケットを作る） */
export function LinkAddDialog(p: LinkAddDialogProps) {
  return (
    <Dialog
      title="つながりを足す"
      open={p.open}
      onOpenChange={(o) => {
        if (!o) p.onCancel?.();
      }}
      target={`${p.ticket.number} ${p.ticket.title}`}
      actions={
        <>
          <Button variant="outlined" disabled={p.busy} onClick={p.onCancel}>
            やめる
          </Button>
          <Button loading={p.busy} disabled={p.selected === null} onClick={p.onSubmit}>
            つなぐ
          </Button>
        </>
      }
    >
      <Tabs
        label="つなぎ方"
        items={[
          { value: "link", label: "今あるチケットとつなぐ", panel: <LinkPanel p={p} /> },
          { value: "child", label: "子チケットを作る", panel: <ChildPanel onCreateChild={p.onCreateChild} /> },
        ]}
      />
    </Dialog>
  );
}

/** つながりを外す確かめ（チケットは消えない） */
export function UnlinkConfirm({
  open,
  link,
  busy = false,
  onOpenChange,
  onConfirm,
}: {
  open: boolean;
  link: Pick<LinkRow, "kind" | "number" | "title">;
  busy?: boolean;
  onOpenChange?: (open: boolean) => void;
  onConfirm?: () => void;
}) {
  return (
    <Confirm
      title="つながりを外しますか"
      description={`${link.number} ${link.title} との「${LINK_KIND_LABEL[link.kind]}」のつながりを外します。どちらのチケットも消えません。`}
      confirmLabel="外す"
      open={open}
      busy={busy}
      onOpenChange={onOpenChange ?? noop}
      onConfirm={onConfirm ?? noop}
    />
  );
}
