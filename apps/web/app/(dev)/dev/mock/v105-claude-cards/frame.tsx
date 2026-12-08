// v1.0.5 下絵 v105-claude-cards（係 cd1）：Claude の会話の枠と、カードの中の共通の形。どのカード（cd1・cd2・cd3）も同じ物を使う。
//   Frame：灰色の簡単な枠。上に利用者の文と Claude の返事、道具を使った行（つないだサービスのアイコン＝Kaname の本物の印 KanameSymbol はここだけ）、その下にカード。
//          mode="fullscreen" は web・デスクトップの全画面の形（Claude の頭の帯と入力欄）。幅 480 以下（モバイル）は全画面を出さず注だけ。
//   色・字・角：枠が Claude の CSS 変数（公式 design-guidelines の Style variables）を明るい・暗いで与え、
//          カードの器の中では本番の部品（components/k）の --k-* を Claude の変数に向け直す（frame.css）。カードは Claude の変数だけで描かれる。
//   カードの中の共通の形（Card・CardHead・Facts・Acts・Why・Sent・CardState・CardSkel）：決まり（操作 2 つまで・値 5 つまで）を数で見て、
//          超えたら赤い「決まり違反」を出す（下絵の間に気付く）。カードの中に Kaname の印・ロゴ・自前の印を描かない。
import type { ReactNode } from "react";
import { Check, ExternalLink, Lock } from "lucide-react";
import { Button, SkelBar, type ButtonVariant, type SkelWidth } from "@/components/k";
import { KanameSymbol } from "@/components/k/brand";
import "./frame.css";

/** 会話の枠。user と reply は下絵だけの会話の文。tool はカードを出した道具の名前（Claude が「使った」と出す行） */
export function Frame({
  user,
  reply,
  tool,
  mode = "inline",
  title = "Kaname",
  children,
}: {
  user: string;
  reply: string;
  tool?: string;
  mode?: "inline" | "fullscreen";
  title?: string;
  children: ReactNode;
}) {
  if (mode === "fullscreen") {
    return (
      <div className="ccf" data-mode="fullscreen">
        <div className="ccf-fs-bar">
          <KanameSymbol size={20} />
          <span>{title}</span>
          <span className="ccf-fs-close" aria-hidden="true">
            ×
          </span>
        </div>
        <div className="ccf-card">{children}</div>
        <div className="ccf-composer">Claude に返信…</div>
        <p className="ccf-mobile-note">
          モバイルでは全画面を出さず、カードの「Kaname で開く」でブラウザの Kaname を開きます。
        </p>
      </div>
    );
  }
  return (
    <div className="ccf" data-mode="inline">
      <p className="ccf-user">{user}</p>
      <p className="ccf-reply">{reply}</p>
      <span className="ccf-tool">
        <KanameSymbol size={20} />
        <span>Kaname</span>
        {tool ? <span className="ccf-tool-name">{tool}</span> : null}
      </span>
      <div className="ccf-card">{children}</div>
    </div>
  );
}

/** カードの根。state は撮るときの印 */
export function Card({ state, children }: { state: string; children: ReactNode }) {
  return (
    <section className="ccc" data-ps="v1.0.5" data-card-state={state} aria-label="Kaname のカード">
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
/** 値の並び。5 つまで（公式の決まり：値 4〜5 点） */
export function Facts({ items }: { items: readonly Fact[] }) {
  if (items.length > 5) return <RuleBroken what={`値が ${items.length} 個（5 個まで）`} />;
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
  /** 押せない（グレー）。理由は Acts の why に字で出す */
  off?: boolean;
  /** 外へ開く（ui/open-link）。字の後ろに外へ開く印 */
  external?: boolean;
  /** 幅 480 を超える時だけ出す（全画面はモバイルに無い） */
  wideOnly?: boolean;
}
/** 下の操作。2 つまで（公式の決まり）。note は操作の左の短い字、why は押せない理由、sent は送った後の字 */
export function Acts({
  acts,
  note,
  why,
  sent,
}: {
  acts: readonly Act[];
  note?: ReactNode;
  why?: ReactNode;
  sent?: ReactNode;
}) {
  if (acts.length > 2) return <RuleBroken what={`操作が ${acts.length} 個（2 個まで）`} />;
  const whyId = why ? "ccc-why" : undefined;
  return (
    <footer className="ccc-acts">
      {why ? <Why id={whyId}>{why}</Why> : null}
      {sent ? <Sent>{sent}</Sent> : null}
      <div className="ccc-acts-row">
        {note ? <span className="ccc-acts-note">{note}</span> : null}
        {acts.map((a) => (
          <Button
            key={a.label}
            variant={a.variant ?? "outlined"}
            disabled={a.off}
            aria-describedby={a.off ? whyId : undefined}
            className={a.wideOnly ? "ccc-wide-only" : undefined}
            icon={a.external ? <ExternalLink size={14} /> : undefined}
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

function RuleBroken({ what }: { what: string }) {
  return <p className="ccc-rule-broken">決まり違反：{what}</p>;
}
