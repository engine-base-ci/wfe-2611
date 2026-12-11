// K-1519 カードの中の共通の形（下絵 v105-claude-cards の frame.tsx を本番に写した物）。全部のカード（K-1519〜K-1523）が使う。
//   決まり（操作 2 つまで・値 5 つまで）は型の組で受ける。カードの中に Kaname の印・ロゴを描かない（D-191.10）
import type { ReactNode } from "react";
import { Check, ExternalLink, Lock } from "lucide-react";
import { Button, type ButtonVariant } from "@/components/k/button";
import { SkelBar, type SkelWidth } from "@/components/k/skeleton";

/** 押せない理由の字の id（カードは 1 枚の文書に 1 枚だけ） */
export const WHY_ID = "ccc-why";

export interface CardProps {
  state: string;
  mode: "inline" | "fullscreen";
  busy?: boolean;
  children: ReactNode;
}

/** カードの根。state と mode は試験と見た目が読む印 */
export function Card({ state, mode, busy = false, children }: CardProps) {
  return (
    <section
      className="ccc"
      data-ps="v1.0.5"
      data-card-state={state}
      data-mode={mode}
      aria-busy={busy ? "true" : undefined}
      aria-label="Kaname のカード"
    >
      {children}
    </section>
  );
}

export function CardHead({ title, sub }: { title: ReactNode; sub?: ReactNode }) {
  return (
    <header className="ccc-head">
      <h2 className="ccc-title">{title}</h2>
      {sub ? <p className="ccc-sub">{sub}</p> : null}
    </header>
  );
}

export interface Fact {
  label: string;
  value: ReactNode;
}
/** 値の並び。1〜5 個（公式の決まり：値 4〜5 点） */
export type FactItems =
  | readonly [Fact]
  | readonly [Fact, Fact]
  | readonly [Fact, Fact, Fact]
  | readonly [Fact, Fact, Fact, Fact]
  | readonly [Fact, Fact, Fact, Fact, Fact];

export function Facts({ items }: { items: FactItems }) {
  return (
    <dl className="ccc-facts">
      {items.map((f) => (
        <div key={f.label} className="ccc-fact">
          <dt>{f.label}</dt>
          <dd>{f.value}</dd>
        </div>
      ))}
    </dl>
  );
}

export interface Act {
  label: string;
  variant?: ButtonVariant;
  /** 押せない（グレー）。理由は Acts の why に字で出し、aria-describedby で結ぶ */
  off?: boolean;
  /** 外へ開く（ui/open-link）。字の前に外へ開く印 */
  external?: boolean;
  /** 幅 480 を超える時だけ見せる */
  wideOnly?: boolean;
  onPress?: () => void;
}
/** 下の操作は 1〜2 個（公式の決まり） */
export type ActList = readonly [Act] | readonly [Act, Act];

export interface ActsProps {
  acts: ActList;
  note?: ReactNode;
  why?: ReactNode;
  sent?: ReactNode;
  error?: ReactNode;
}

/** 下の操作。note は左の短い字・why は押せない理由・sent は送った後の字・error は失敗の字（alert） */
export function Acts({ acts, note, why, sent, error }: ActsProps) {
  const whyId = why ? WHY_ID : undefined;
  return (
    <footer className="ccc-acts">
      {why ? <Why id={whyId}>{why}</Why> : null}
      {error ? (
        <p className="ccc-why" role="alert">
          <span>{error}</span>
        </p>
      ) : null}
      {sent ? <Sent>{sent}</Sent> : null}
      <div className="ccc-acts-row">
        {note ? <span className="ccc-acts-note">{note}</span> : null}
        {acts.map((a) => (
          <Button
            key={a.label}
            variant={a.variant ?? "outlined"}
            disabled={a.off === true}
            aria-describedby={a.off ? whyId : undefined}
            className={a.wideOnly ? "ccc-wide-only" : undefined}
            icon={a.external ? <ExternalLink aria-hidden="true" /> : undefined}
            onClick={a.off ? undefined : a.onPress}
          >
            {a.label}
          </Button>
        ))}
      </div>
    </footer>
  );
}

/** 押せない理由（鍵の印と 1 行） */
export function Why({ id, children }: { id?: string | undefined; children: ReactNode }) {
  return (
    <p className="ccc-why" id={id}>
      <Lock aria-hidden="true" />
      <span>{children}</span>
    </p>
  );
}

/** 送った後（会話に送った・Kaname に書いた） */
export function Sent({ children }: { children: ReactNode }) {
  return (
    <p className="ccc-sent" role="status">
      <Check aria-hidden="true" />
      <span>{children}</span>
    </p>
  );
}

/** 空・エラーの中身（何が起きたか＋次に何をすればよいか） */
export function CardState({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="ccc-state">
      <h3 className="ccc-state-title">{title}</h3>
      {children ? <p>{children}</p> : null}
    </div>
  );
}

/** 読み込み中：最後の形と同じ並びの棒（rows ＝ 1 行ごとの棒の幅） */
export function CardSkel({ rows }: { rows: readonly (readonly SkelWidth[])[] }) {
  return (
    <div className="ccc-skel" role="status" aria-busy="true" aria-label="読み込んでいます">
      {rows.map((r, i) => (
        <div key={i} className="ccc-skel-row">
          {r.map((w, j) => (
            <SkelBar key={j} w={w} />
          ))}
        </div>
      ))}
    </div>
  );
}
