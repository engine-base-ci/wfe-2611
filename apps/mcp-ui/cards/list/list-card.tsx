// K-1519 カード「一覧」（道具 list_tickets の答え・範囲 T10・正の絵 v105-claude-cards の list-*）。
//   会話の中の形：頭・行 5 本まで（番号と題名・状態・担当・期限）・下の操作 2 つ（全画面で見る・Kaname で開く）と件数。
//   全画面の形は list-full.tsx。字はチケット K-1519 の「一覧の決めた字」のとおり
import { useCallback, useRef, useState, type ReactElement } from "react";
import { ColorTag } from "@/components/k/color-tag";
import type { SkelWidth } from "@/components/k/skeleton";
import { useCard, type CardHost, type CardView } from "../../lib/host";
import { kanameUrl, webBaseOf } from "../../lib/links";
import { CardFailed } from "../../lib/mount";
import { outcomeOf } from "../../lib/outcome";
import { Acts, Card, CardHead, CardSkel, CardState, type Act, type ActList } from "../../lib/parts";
import { ListFull } from "./list-full";
import { headOf, openUrlOf, pickText, readList, type ListShape, type RowView } from "./model";

export const LIST_TOOL = "list_tickets";

const SKEL: readonly (readonly SkelWidth[])[] = [
  ["wide", "chip", "chip"],
  ["half", "chip", "chip"],
  ["wide", "chip", "chip"],
  ["half", "chip", "chip"],
  ["wide", "chip", "chip"],
];

export const NO_WEB = "Kaname の場所を受け取れませんでした。会話でもう一度一覧を頼んでください。";
const NO_FULL = "この画面では全画面にできません。";
const PLAN = "このワークスペースのプランでは、Claude からチケットの一覧を見られません。プランは管理者が変えられます。";
export const SEND_FAILED = "会話に送れませんでした。もう一度選んでください。";
export const sentText = (number: string): string => `「${pickText(number)}」を会話に送りました`;

/** 会話に送る（送る間は全部の行と題名が押せない。送り始めた時に同じ JS の流れの中で止める＝続けて 2 回押しても 1 回） */
export interface Sender {
  sending: boolean;
  sent: string | null;
  error: string | null;
  send(number: string, onSent?: () => void): void;
}

export function useSender(host: CardHost | null): Sender {
  const busy = useRef(false);
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const send = useCallback(
    (number: string, onSent?: () => void) => {
      if (busy.current || host === null) return;
      busy.current = true;
      setSending(true);
      void host
        .sendMessage(pickText(number))
        .then((ok) => {
          if (ok) {
            setSent(sentText(number));
            setError(null);
            onSent?.();
          } else {
            setSent(null);
            setError(SEND_FAILED);
          }
        })
        .finally(() => {
          busy.current = false;
          setSending(false);
        });
    },
    [host],
  );
  return { sending, sent, error, send };
}

/** 「Kaname で開く」の操作（元が無ければ押せない） */
export function openAct(host: CardHost | null, web: string | null, input: Record<string, unknown>): Act {
  return {
    label: "Kaname で開く",
    variant: "primary",
    external: true,
    off: web === null,
    onPress: () => {
      if (web !== null) void host?.openLink(openUrlOf(web, input));
    },
  };
}

/** 押せない理由を空白でつなぐ */
const whyOf = (...reasons: (string | null)[]): string | undefined => {
  const r = reasons.filter((x): x is string => x !== null);
  return r.length > 0 ? r.join(" ") : undefined;
};

function Rows({
  rows,
  picked,
  sending,
  onPick,
}: {
  rows: readonly RowView[];
  picked: string | null;
  sending: boolean;
  onPick: (r: RowView) => void;
}) {
  return (
    <ul className="ccc-rows" aria-label="チケット（選ぶと会話で確かめる）">
      {rows.map((r) => (
        <li key={r.id} className="ccc-row" data-picked={r.id === picked ? "" : undefined}>
          <button
            type="button"
            className="ccc-row-btn"
            aria-label={`${r.number} ${r.title} を会話で確かめる`}
            disabled={sending || r.id === picked}
            onClick={() => onPick(r)}
          >
            <span className="ccc-row-title">
              <span className="ccc-cap">{r.number}</span>
              <b>{r.title}</b>
            </span>
            <span className="ccc-row-meta">
              <ColorTag color={r.color}>{r.stage}</ColorTag>
              <span className="ccc-row-who">{r.who}</span>
              <span className="ccc-row-due" data-late={r.late ? "" : undefined}>
                {r.due}
              </span>
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}

/** 「全画面で見る」（モバイルでは出さない・全画面にできなければ押せない） */
function fullAct(view: CardView, host: CardHost | null, off: boolean): Act | null {
  if (view.mobile) return null;
  return {
    label: "全画面で見る",
    variant: "outlined",
    wideOnly: true,
    off,
    onPress: () => void host?.requestDisplayMode("fullscreen"),
  };
}

const actList = (...acts: (Act | null)[]): ActList => {
  const a = acts.filter((x): x is Act => x !== null);
  return (a.length >= 2 ? [a[0], a[1]] : [a[0]]) as unknown as ActList;
};

export function ListCard(): ReactElement {
  const c = useCard("list");
  const sender = useSender(c.host);
  const [picked, setPicked] = useState<string | null>(null);
  const input = c.input ?? {};
  const mode = c.view.displayMode === "fullscreen" ? "fullscreen" : "inline";
  const retry = () => void c.refetch(LIST_TOOL, input);

  if (c.phase === "failed") return <CardFailed />;
  if (c.phase === "connecting" || (c.phase === "waiting" && !(mode === "fullscreen" && c.result !== null))) {
    const head = c.input === null ? { title: "チケット", sub: "" } : headOf(input, []);
    return (
      <Card state={c.phase === "connecting" ? "connecting" : "loading"} mode={mode} busy>
        <CardHead title={head.title} sub={head.sub} />
        <CardSkel rows={SKEL} />
      </Card>
    );
  }

  const web = webBaseOf(c.result);
  const head = headOf(input, []);
  const open = openAct(c.host, web, input);
  const noWeb = web === null ? NO_WEB : null;
  const retryAct: Act = { label: "もう一度読む", variant: "outlined", onPress: retry };

  if (c.phase === "cancelled") {
    return (
      <Card state="cancelled" mode={mode}>
        <CardHead title={head.title} sub={head.sub} />
        <CardState title="読み込みを取りやめました">もう一度読むと、一覧を表示します。</CardState>
        <Acts acts={[retryAct, open]} why={whyOf(noWeb)} />
      </Card>
    );
  }

  const outcome = c.result === null ? "error" : outcomeOf(c.result);
  const shape: ListShape =
    outcome === "ok" && c.result !== null ? readList(c.result, input, new Date()) : { kind: "broken" };

  if (mode === "fullscreen") {
    return (
      <ListFull
        card={c}
        input={input}
        outcome={outcome}
        shape={shape}
        web={web}
        sender={sender}
        busy={c.phase === "waiting"}
      />
    );
  }

  switch (outcome) {
    case "auth": {
      const login: Act = {
        label: "Kaname にログインする",
        variant: "primary",
        external: true,
        off: web === null,
        onPress: () => {
          if (web !== null) void c.host?.openLink(kanameUrl(web, "/login"));
        },
      };
      return (
        <Card state="auth" mode={mode}>
          <CardHead title={head.title} sub={head.sub} />
          <CardState title="Kaname へのログインが切れました">ログインし直すと、このまま続けられます。</CardState>
          <Acts acts={[login]} why={whyOf(noWeb)} />
        </Card>
      );
    }
    case "plan":
      return (
        <Card state="plan" mode={mode}>
          <CardHead title={head.title} sub={head.sub} />
          <Acts acts={actList(fullAct(c.view, c.host, true), open)} why={whyOf(PLAN, noWeb)} />
        </Card>
      );
    case "forbidden":
      return (
        <Card state="forbidden" mode={mode}>
          <CardHead title={head.title} sub={head.sub} />
          <CardState title="この一覧を見る権限がありません">Kaname で、見られるチケットを確かめてください。</CardState>
          <Acts acts={[open]} why={whyOf(noWeb)} />
        </Card>
      );
    case "ok":
    case "notfound":
    case "error":
      break;
  }

  if (shape.kind === "rows") {
    const h = headOf(input, shape.scopes);
    const full = fullAct(c.view, c.host, !c.view.canFullscreen);
    return (
      <Card state={picked !== null ? "picked" : "ready"} mode={mode}>
        <CardHead title={h.title} sub={h.sub} />
        <Rows
          rows={shape.rows}
          picked={picked}
          sending={sender.sending}
          onPick={(r) => sender.send(r.number, () => setPicked(r.id))}
        />
        <Acts
          acts={actList(full, open)}
          note={shape.note}
          why={whyOf(full !== null && !c.view.canFullscreen ? NO_FULL : null, noWeb)}
          sent={sender.sent ?? undefined}
          error={sender.error ?? undefined}
        />
      </Card>
    );
  }
  if (shape.kind === "empty" || shape.kind === "nohit") {
    return (
      <Card state={shape.kind} mode={mode}>
        <CardHead title={head.title} sub={head.sub} />
        <EmptyState kind={shape.kind} />
        <Acts acts={[open]} why={whyOf(noWeb)} />
      </Card>
    );
  }
  return (
    <Card state={shape.kind === "broken" && outcome === "ok" ? "broken" : "error"} mode={mode}>
      <CardHead title={head.title} sub={head.sub} />
      <ErrorState />
      <Acts acts={[retryAct, open]} why={whyOf(noWeb)} />
    </Card>
  );
}

export function EmptyState({ kind }: { kind: "empty" | "nohit" }) {
  return kind === "empty" ? (
    <CardState title="チケットはまだありません">会話で「チケットを作って」と頼むか、Kaname で作れます。</CardState>
  ) : (
    <CardState title="条件に合うチケットはありません">条件を変えるときは、会話でそのまま頼んでください。</CardState>
  );
}

export function ErrorState() {
  return (
    <CardState title="チケットを読み込めませんでした">
      通信が切れたか、Kaname が混み合っています。もう一度読んでください。
    </CardState>
  );
}
