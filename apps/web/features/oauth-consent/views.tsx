"use client";
// K-1515 Claude を Kaname につなぐ許可の画面の見た目（下絵 f1/consent-v105.tsx と同じ並び・本番の部品）。
//   値と押したときの関数は props で受ける（口は持たない・動きは use-consent.ts）
import type { MouseEvent, ReactNode } from "react";
import { Check, Lock } from "lucide-react";
import { Avatar, BrandLoading, Button, Callout, Radio, RadioGroup } from "@/components/k";
import { NoteBox, ResultBox } from "@/components/k/auth-parts";
import { AuthFrame } from "@/features/F1/sign-up/frame";
import {
  CAPS,
  MODE_ALL_WARN,
  MODE_CHOICES,
  MODE_LEGEND,
  connectHeading,
  groupRows,
  wsText,
  type CapOff,
  type ConfirmMode,
  type ConsentWorkspace,
} from "./caps";
import "./consent.css";

export interface Who {
  id: string;
  name: string;
  email: string;
}

/** 誰でつなぐか（顔・名前・メール・別のアカウントにする） */
export function WhoRow({ who, onSwitch }: { who: Who; onSwitch: () => void }) {
  const click = (e: MouseEvent<HTMLAnchorElement>) => {
    e.preventDefault();
    onSwitch();
  };
  return (
    <div className="k-consent-who">
      <Avatar id={who.id} name={who.name} />
      <span className="k-consent-who-main">
        <b>{who.name}</b>
        <span className="k-consent-who-sub">{who.email}</span>
      </span>
      <a href="#switch-account" onClick={click}>
        別のアカウントにする
      </a>
    </div>
  );
}

function CapMark({ off }: { off: boolean }) {
  return (
    <span className="k-consent-cap-mark" aria-hidden="true">
      {off ? <Lock size={14} /> : <Check size={14} />}
    </span>
  );
}

/** Claude ができること：3 行のまとめと「全部見る（12）」。押せない物は隠さず灰と鍵と訳（D-145.9） */
export function CapList({ off }: { off: CapOff }) {
  return (
    <>
      <ul className="k-consent-caps" aria-label="Claude ができること">
        {groupRows(off).map((g) => (
          <li key={g.label} className="k-consent-cap" data-off={g.state === "off" ? "" : undefined}>
            <CapMark off={g.state === "off"} />
            <span>
              {g.label}
              <span className="k-consent-cap-detail">{g.detail}</span>
            </span>
          </li>
        ))}
      </ul>
      <details className="k-consent-caps-all">
        <summary>できることを全部見る（{CAPS.length}）</summary>
        <ul className="k-consent-caps" aria-label="Claude ができること（全部）">
          {CAPS.map((c) => {
            const why = off[c.key];
            return (
              <li key={c.key} className="k-consent-cap" data-off={why ? "" : undefined}>
                <CapMark off={Boolean(why)} />
                <span>
                  {c.label}
                  <span className="k-consent-cap-detail">{why ?? c.detail}</span>
                </span>
              </li>
            );
          })}
        </ul>
      </details>
    </>
  );
}

/** 確かめのしかた（K-1601）：丸 2 つ。全部許可を選んだ時だけ、何が起きるかの知らせを出す */
export function ModePick({ mode, onMode }: { mode: ConfirmMode; onMode: (v: string) => void }) {
  return (
    <>
      <RadioGroup legend={MODE_LEGEND} name="confirm-mode" value={mode} onValueChange={onMode}>
        {MODE_CHOICES.map((c) => (
          <Radio key={c.value} value={c.value} description={c.detail}>
            {c.label}
          </Radio>
        ))}
      </RadioGroup>
      {mode === "all" ? <Callout tone="warn">{MODE_ALL_WARN}</Callout> : null}
    </>
  );
}

export interface ConsentProps {
  clientName: string;
  redirectHost: string;
  who: Who;
  workspaces: readonly ConsentWorkspace[];
  selected: ConsentWorkspace;
  off: CapOff;
  /** 確かめのしかた（K-1601・既定は ask） */
  mode: ConfirmMode;
  onMode: (v: string) => void;
  /** 答え待ち：どちらを押したか */
  busy: "allow" | "deny" | null;
  /** 赤の知らせ（許す・断るの失敗・つなげないワークスペース） */
  error: string | null;
  /** 上の知らせ（名乗りの AI・前にもつないでいる） */
  notes: readonly string[];
  onPick: (id: string) => void;
  onAllow: () => void;
  onDeny: () => void;
  onSwitch: () => void;
  /** 取り直しの小窓（StepUp） */
  children?: ReactNode;
}

/** 普通の形：誰で・どのワークスペースで・何ができるかを見せて 許す／断る */
export function Consent(p: ConsentProps) {
  return (
    <AuthFrame foot="all">
      <div className="k-auth-form" data-auth="connect-ai">
        <h1>{connectHeading(p.clientName)}</h1>
        <p className="k-auth-lead" data-kind="sub">
          {p.clientName}（{p.redirectHost}）が、あなたの名前で Kaname を使えるようにします
        </p>
        {p.error ? <Callout tone="danger">{p.error}</Callout> : null}
        {p.notes.map((n) => (
          <NoteBox key={n}>{n}</NoteBox>
        ))}
        <WhoRow who={p.who} onSwitch={p.onSwitch} />
        {p.workspaces.length > 1 ? (
          <RadioGroup legend="どのワークスペースで使うか" name="ws" value={p.selected.id} onValueChange={p.onPick}>
            {p.workspaces.map((w) => (
              <Radio key={w.id} value={w.id} description={wsText(w.role, w.planName)}>
                {w.name}
              </Radio>
            ))}
          </RadioGroup>
        ) : (
          <p className="k-auth-lead" data-kind="sub">
            ワークスペース <b>{p.selected.name}</b>（{wsText(p.selected.role, p.selected.planName)}）で使います
          </p>
        )}
        <h2 className="k-consent-h">Claude ができること（今の役割とプランで）</h2>
        <CapList off={p.off} />
        <ModePick mode={p.mode} onMode={p.onMode} />
        <NoteBox>
          <ul>
            <li>Claude がしたことは、あなたの名前で記録に残ります</li>
            <li>
              承認と、会社の請求・プランは Claude からはできません。設定の変更と人を招くのは、あなたの役割が許すときだけ
            </li>
            <li>いつでも 自分の設定 › つないだ AI で取り消せます</li>
          </ul>
        </NoteBox>
        <div className="k-consent-acts">
          <Button size="lg" loading={p.busy === "allow"} disabled={p.busy === "deny"} onClick={p.onAllow}>
            許す
          </Button>
          <Button
            size="lg"
            variant="outlined"
            loading={p.busy === "deny"}
            disabled={p.busy === "allow"}
            onClick={p.onDeny}
          >
            断る
          </Button>
        </div>
      </div>
      {p.children}
    </AuthFrame>
  );
}

/** つなぐ頼みとログインを確かめている間 */
export function ConsentChecking() {
  return (
    <AuthFrame foot="help">
      <BrandLoading label="確かめています…" delayMs={0} />
    </AuthFrame>
  );
}

/** 許した・断った後：戻り先へ移る（移らないときのボタン） */
export function ConsentDone({
  clientName,
  allowed,
  onBack,
}: {
  clientName: string;
  allowed: boolean;
  onBack: () => void;
}) {
  return (
    <AuthFrame foot="help">
      <h1 className="sr-only">{connectHeading(clientName)}</h1>
      <div className="k-auth-form" data-auth="connect-ai-done">
        <ResultBox tone={allowed ? "ok" : "bad"}>
          {allowed ? `${clientName} をつなぎました` : `${clientName} をつなぎませんでした`}
        </ResultBox>
        <p className="k-auth-lead" data-kind="body">
          {allowed
            ? `${clientName} の画面に戻ります。戻らないときは、下のボタンを押してください`
            : `${clientName} には何も渡していません。${clientName} の画面に戻ります`}
        </p>
        <Button size="lg" variant="outlined" onClick={onBack}>
          {clientName} に戻る
        </Button>
      </div>
    </AuthFrame>
  );
}

/** 先へ進めない知らせ（使えない頼み・時間が過ぎた・読めない・つなげるワークスペースが無い）。戻り先へは移らない */
export function ConsentBad({
  title,
  body,
  action,
  onAction,
  error = null,
  busy = false,
  heading = null,
}: {
  /** 見えない h1（使えない頼み・時間が過ぎた。ほかは無し） */
  heading?: string | null;
  title: string;
  body: string;
  action: string;
  onAction: () => void;
  error?: string | null;
  busy?: boolean;
}) {
  return (
    <AuthFrame foot="help">
      {heading ? <h1 className="sr-only">{heading}</h1> : null}
      <div className="k-auth-form" data-auth="connect-ai-bad">
        <ResultBox tone="bad">{title}</ResultBox>
        {error ? <Callout tone="danger">{error}</Callout> : null}
        <p className="k-auth-lead" data-kind="body">
          {body}
        </p>
        <Button size="lg" variant="outlined" loading={busy} onClick={onAction}>
          {action}
        </Button>
      </div>
    </AuthFrame>
  );
}
