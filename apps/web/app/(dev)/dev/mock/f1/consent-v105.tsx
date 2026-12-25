"use client";
// v1.0.5 で f1 に足した下絵：Claude を Kaname につなぐ許可の画面（T6・OAuth の同意・道の候補 /oauth/authorize）。前の v105-connect-ai の consent.tsx を移した。
//   ログインの画面と同じ入口の枠（AuthFrame）と部品（Button・Callout・NoteBox・ResultBox・Radio・Avatar・BrandLoading）だけで描く。
//   部品の候補（印）：できることの並び（CapList）・誰でつなぐか（WhoRow）は今の部品に無い → 共通の部品の候補。動き（口）は持たない
import { Check, Lock } from "lucide-react";
import { Avatar, BrandLoading, Button, Callout, Radio, RadioGroup } from "@/components/k";
import { NoteBox, ResultBox } from "@/components/k/auth-parts";
import { AuthFrame } from "@/features/F1/sign-up/frame";
import { CAP_GROUPS, CAPS, ME, WS_EB, WS_KS, type CapOff, type Workspace } from "./data-v105";
import "./v105.css";

/** 誰でつなぐか（顔・名前・メール・別のアカウントにする）【部品の候補 WhoRow】 */
function WhoRow() {
  return (
    <div className="k-v105-who">
      <Avatar id={ME.id} name={ME.name} />
      <span className="k-v105-who-main">
        <b>{ME.name}</b>
        <span className="k-v105-who-sub">{ME.email}</span>
      </span>
      <a href="#switch-account">別のアカウントにする</a>
    </div>
  );
}

/** Claude ができること：先に 3 行のまとめ、中身の 12 は「全部見る」で開く。押せない物は隠さず灰と鍵と訳（D-145.9）【部品の候補 CapList】 */
function CapList({ off = {} }: { off?: CapOff }) {
  return (
    <>
      <ul className="k-v105-caps" aria-label="Claude ができること">
        {CAP_GROUPS.map((g) => {
          const closed = g.keys.filter((k) => off[k]);
          const all = closed.length === g.keys.length;
          const why = closed.length ? off[closed[0]!] : undefined;
          return (
            <li key={g.label} className="k-v105-cap" data-off={all ? "" : undefined}>
              <span className="k-v105-cap-mark" aria-hidden="true">
                {all ? <Lock size={14} /> : <Check size={14} />}
              </span>
              <span>
                {g.label}
                <span className="k-v105-cap-detail">
                  {all ? why : closed.length ? `${g.detail}（一部は ${why}）` : g.detail}
                </span>
              </span>
            </li>
          );
        })}
      </ul>
      <details className="k-v105-caps-all">
        <summary>できることを全部見る（{CAPS.length}）</summary>
        <ul className="k-v105-caps" aria-label="Claude ができること（全部）">
          {CAPS.map((c) => {
            const w = off[c.key];
            return (
              <li key={c.key} className="k-v105-cap" data-off={w ? "" : undefined}>
                <span className="k-v105-cap-mark" aria-hidden="true">
                  {w ? <Lock size={14} /> : <Check size={14} />}
                </span>
                <span>
                  {c.label}
                  <span className="k-v105-cap-detail">{w ?? c.detail}</span>
                </span>
              </li>
            );
          })}
        </ul>
      </details>
    </>
  );
}

function WsLine({ ws }: { ws: Workspace }) {
  return (
    <p className="k-auth-lead" data-kind="sub">
      ワークスペース <b>{ws.name}</b>（{ws.role} ・ {ws.plan}）で使います
    </p>
  );
}

export interface ConsentProps {
  ws?: Workspace;
  /** 2 つ以上のワークスペースに入っている：どれにつなぐかを選ぶ */
  pick?: boolean;
  off?: CapOff;
  /** 許すを押して答えを待つ間 */
  busy?: boolean;
  /** 許すが失敗した（つながっていない・もう一度押せる） */
  failed?: boolean;
  /** 前に同じ AI を許している（許し直すとつなぎがもう 1 つ増える・D-191.21） */
  again?: boolean;
}

/** 確かめのしかた（K-1601・A 案＝丸 2 つ・既定は毎回確かめる）。本番は features/oauth-consent/views.tsx の ModePick（全部許可を選ぶと warn の知らせが出る） */
function ModePick() {
  return (
    <RadioGroup legend="Claude が変える前に" name="confirm-mode" defaultValue="ask">
      <Radio value="ask" description="作る・直す・消す・人を招くは、確かめのカードであなたが押してから進みます">
        毎回確かめる（今まで）
      </Radio>
      <Radio value="all" description="確かめのカードを出さずに、そのまま進めます">
        全部許可
      </Radio>
    </RadioGroup>
  );
}

/** 普通の形：Claude が何をできるかを見せて 許す／断る */
export function Consent({ ws = WS_EB, pick = false, off, busy = false, failed = false, again = false }: ConsentProps) {
  return (
    <AuthFrame foot="all">
      <div className="k-auth-form" data-auth="connect-ai">
        <h1>Claude を Kaname につなぐ</h1>
        <p className="k-auth-lead" data-kind="sub">
          Claude（claude.ai）が、あなたの名前で Kaname を使えるようにします
        </p>
        {failed ? (
          <Callout tone="danger">つなげませんでした。少し待って、もう一度「許す」を押してください</Callout>
        ) : null}
        {again ? (
          <NoteBox>
            Claude は前にもこのワークスペースにつないでいます。許すと、つなぎがもう 1 つ増えます。前のつなぎは
            自分の設定 › つないだ AI で取り消せます
          </NoteBox>
        ) : null}
        <WhoRow />
        {pick ? (
          <RadioGroup legend="どのワークスペースで使うか" name="ws" defaultValue={ws.id}>
            {[WS_EB, WS_KS].map((w) => (
              <Radio key={w.id} value={w.id} description={`${w.role} ・ ${w.plan}`}>
                {w.name}
              </Radio>
            ))}
          </RadioGroup>
        ) : (
          <WsLine ws={ws} />
        )}
        <h2 className="k-v105-h">Claude ができること（今の役割とプランで）</h2>
        <CapList {...(off ? { off } : {})} />
        <ModePick />
        <NoteBox>
          <ul>
            <li>Claude がしたことは、あなたの名前で記録に残ります</li>
            <li>
              承認と、会社の請求・プランは Claude からはできません。設定の変更と人を招くのは、あなたの役割が許すときだけ
            </li>
            <li>いつでも 自分の設定 › つないだ AI で取り消せます</li>
          </ul>
        </NoteBox>
        <div className="k-v105-acts">
          <Button size="lg" loading={busy}>
            許す
          </Button>
          <Button size="lg" variant="outlined" disabled={busy}>
            断る
          </Button>
        </div>
      </div>
    </AuthFrame>
  );
}

/** つなぐ頼みを確かめている間（ログインの印と頼みの中身） */
export function ConsentChecking() {
  return (
    <AuthFrame foot="help">
      <BrandLoading label="確かめています…" delayMs={0} />
    </AuthFrame>
  );
}

/** 許した・断った後：Claude に戻る（自動で移る。移らないときのボタン） */
export function ConsentDone({ allowed }: { allowed: boolean }) {
  return (
    <AuthFrame foot="help">
      <h1 className="sr-only">Claude を Kaname につなぐ</h1>
      <div className="k-auth-form" data-auth="connect-ai-done">
        <ResultBox tone={allowed ? "ok" : "bad"}>
          {allowed ? "Claude をつなぎました" : "Claude をつなぎませんでした"}
        </ResultBox>
        <p className="k-auth-lead" data-kind="body">
          {allowed
            ? "Claude の画面に戻ります。戻らないときは、下のボタンを押してください"
            : "Claude には何も渡していません。Claude の画面に戻ります"}
        </p>
        <Button size="lg" variant="outlined">
          Claude に戻る
        </Button>
      </div>
    </AuthFrame>
  );
}

/** つなぐ頼みが使えない（知らない AI・戻り先が違う・期限切れ）。戻り先へは移らない */
export function ConsentBad({ expired }: { expired: boolean }) {
  return (
    <AuthFrame foot="help">
      <h1 className="sr-only">AI を Kaname につなぐ</h1>
      <div className="k-auth-form" data-auth="connect-ai-bad">
        <ResultBox tone="bad">{expired ? "つなぐ頼みの時間が過ぎました" : "このつなぐ頼みは使えません"}</ResultBox>
        <p className="k-auth-lead" data-kind="body">
          {expired
            ? "Claude の画面に戻って、もう一度 Kaname をつないでください"
            : "頼みの中身が Kaname に登録された AI と合いません。Claude の画面から、もう一度つなぎ直してください"}
        </p>
        <Button size="lg" variant="outlined">
          Kaname を開く
        </Button>
      </div>
    </AuthFrame>
  );
}
