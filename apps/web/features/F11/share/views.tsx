"use client";
// ゲストに見せる（2026-11-23 代表の決め answer=6ba09f587792）：チケットは普通のチケット。新しいのは「見せる相手を選ぶ」だけ。
//   小窓（見せる相手を選ぶ）・右のパネルの区画（見せている相手）・やり取り（チャット）の頭の印・見せるのをやめる確かめ。
//   値を受け取って描くだけ（口は呼ばない）。キャンバスに絵が無いので、画面に出る字は仮
import { Badge, Button, Callout, Confirm, Dialog } from "@/components/k";
import { Avatar } from "@/features/F11/clients/parts";
import "@/features/F11/clients/clients.css";
import "../choice.css";
import "./share.css";

const noop = () => undefined;

/** ゲストのグループ（見せる相手はグループ単位・1 人ずつは選ばない） */
export const GUEST_GROUPS: readonly { name: string; note: string }[] = [
  { name: "セイコー株式会社（ゲスト）", note: "山田 花子 様・鈴木 健太 様 ほか（3 人・招待中 1）" },
  { name: "京蟻システム株式会社（ゲスト）", note: "大橋 誠 様（1 人）" },
  { name: "合同会社ミナト（ゲスト）", note: "小林 様（1 人）" },
];
const SEIKO = "セイコー株式会社（ゲスト）";
const TARGET = "EG-128 セイコー様へ 11月分の請求書を送る";

/** ゲストに見える物と見えない物（小窓と右のパネルで同じ字を使う） */
export function VisibleNotes() {
  return (
    <>
      <h3 className="k-f11v-vis-head">ゲストに見えるもの</h3>
      <ul className="k-f11v-notes">
        <li>題・本文・詳細・チャット</li>
        <li>段の札（作っている・確認中・完了）</li>
      </ul>
      <p className="k-f11v-vis-never">
        <Badge tone="danger">見せない</Badge>
        <span className="k-f11c-sub-text">担当・期限などの社内の欄・確認項目・決定ログ・分身の記録</span>
      </p>
    </>
  );
}

export type SharePhase = "input" | "saving" | "failed" | "none";

/** 見せる相手を選ぶ小窓：ゲストのグループを複数選べる */
export function ShareDialog({ phase = "input", picked = [SEIKO] }: { phase?: SharePhase; picked?: readonly string[] }) {
  const none = phase === "none";
  return (
    <Dialog
      open
      onOpenChange={noop}
      title="ゲストに見せる"
      target={TARGET}
      actions={
        <>
          <Button variant="outlined" disabled={phase === "saving"}>
            やめる
          </Button>
          <Button loading={phase === "saving"} disabled={none}>
            決める
          </Button>
        </>
      }
    >
      {phase === "failed" ? (
        <Callout tone="danger" title="見せる相手を決められませんでした">
          もう一度押してください。選んだ相手は、この小窓に残っています。
        </Callout>
      ) : null}
      {none ? (
        <Callout tone="warn" title="ゲストのグループがまだありません">
          メンバーの画面の「ゲスト」のタブで、ゲストのグループを作ってから、もう一度開いてください。
        </Callout>
      ) : (
        <>
          <p className="k-f11c-sub-text">
            見せる相手のゲストのグループを選ぶ（複数選べる）。選んだグループのゲスト全員に見える
          </p>
          <ul className="k-f11v-vis" aria-label="見せる相手">
            {GUEST_GROUPS.map((g) => (
              <li key={g.name}>
                <label>
                  <input type="checkbox" defaultChecked={picked.includes(g.name)} />
                  <span>
                    {g.name}
                    <span className="k-f11c-sub-text">{g.note}</span>
                  </span>
                </label>
              </li>
            ))}
          </ul>
          <VisibleNotes />
        </>
      )}
    </Dialog>
  );
}

/** 右のパネルの区画。見せていなければ「社内だけ」、見せていれば相手の名前 */
export function SharePanel({ shown = [], canChange = true }: { shown?: readonly string[]; canChange?: boolean }) {
  const lock = canChange
    ? {}
    : { "aria-disabled": "true" as const, tabIndex: -1, title: "見せる相手を変えられるのは、書ける人だけです" };
  return (
    <section aria-label="ゲストに見せる" className="k-detail-panel-sec">
      <h2>ゲストに見せる</h2>
      {shown.length === 0 ? (
        <>
          <p className="k-f11v-shown">
            <Badge>社内だけ</Badge>
            <span className="k-f11c-sub-text">ゲストには見えません</span>
          </p>
          <div className="k-f11v-shown-acts">
            <Button size="sm" variant="outlined" {...lock}>
              ゲストに見せる
            </Button>
          </div>
        </>
      ) : (
        <>
          <p className="k-f11c-sub-text">見せている相手</p>
          <ul className="k-f11v-vis" aria-label="見せている相手">
            {shown.map((n) => (
              <li key={n}>
                <Badge tone="progress">{n}</Badge>
              </li>
            ))}
          </ul>
          <div className="k-f11v-shown-acts">
            <Button size="sm" variant="outlined" {...lock}>
              相手を選ぶ
            </Button>
            <Button size="sm" variant="ghost" {...lock}>
              見せるのをやめる
            </Button>
          </div>
          <VisibleNotes />
        </>
      )}
      {!canChange ? (
        <p className="k-f11c-sub-text k-f11v-lock-note">見せる相手を変えられるのは、書ける人だけです。</p>
      ) : null}
    </section>
  );
}

type Msg = { initial: string; name: string; when: string; text: string; tone?: "indigo" | "teal" | "amber" | "plum" };
const THREAD: Msg[] = [
  {
    initial: "高",
    name: "高本 聖斗",
    when: "10/30 17:50",
    text: "請求書を作ります。宛名は経理部の山田様でよいか、先方に聞きます。",
    tone: "indigo",
  },
  { initial: "山", name: "山田 花子 様", when: "10/31 09:12", text: "はい、山田宛でお願いします。", tone: "plum" },
];
const FROM_REQUEST: Msg[] = [
  {
    initial: "鈴",
    name: "鈴木 健太 様",
    when: "10/29 10:20",
    text: "11 月分の請求書もいただけますか。宛先は経理部でお願いします。",
    tone: "plum",
  },
  {
    initial: "高",
    name: "高本 聖斗",
    when: "10/29 10:42",
    text: "承知しました。11/01 までにお送りします。宛先は山田様でよろしいですか？",
    tone: "indigo",
  },
  { initial: "鈴", name: "鈴木 健太 様", when: "10/29 11:05", text: "はい、山田宛でお願いします。", tone: "plum" },
];

function Line({ m }: { m: Msg }) {
  return (
    <li className="k-f11v-chat-msg">
      <Avatar initial={m.initial} tone={m.tone ?? "indigo"} />
      <div>
        <span className="k-f11v-chat-name">
          {m.name} ・ {m.when}
        </span>
        <p>{m.text}</p>
      </div>
    </li>
  );
}

/** やり取り（チャット）。見せているチケットは、頭に「ゲストに見えるやり取り」の印が付く。
 *  依頼から作ったチケットは、チャットの頭に依頼のやり取りが残る（違いはそれだけ） */
export function ChatPanel({ shared = false, fromRequest = false }: { shared?: boolean; fromRequest?: boolean }) {
  return (
    <section aria-label="やり取り" className="k-detail-panel-sec">
      <h2>やり取り</h2>
      <ul className="k-f11v-chat">
        {shared ? (
          <li className="k-f11v-chat-mark">
            <Badge tone="progress">ゲストに見えるやり取り</Badge>
            <span className="k-f11c-sub-text">{SEIKO}</span>
          </li>
        ) : null}
        {fromRequest ? (
          <>
            <li className="k-f11v-chat-mark">
              <Badge tone="ai">依頼のやり取り</Badge>
              <span className="k-f11c-sub-text">鈴木 健太 様が出した依頼から</span>
            </li>
            {FROM_REQUEST.map((m) => (
              <Line key={m.when} m={m} />
            ))}
            <li className="k-f11v-chat-mark k-f11v-chat-line">ここからチケットのやり取り</li>
          </>
        ) : null}
        {THREAD.map((m) => (
          <Line key={m.when} m={m} />
        ))}
      </ul>
    </section>
  );
}

/** 見せるのをやめる確かめ */
export function UnshareConfirm() {
  return (
    <Confirm
      open
      onOpenChange={noop}
      onConfirm={noop}
      title="セイコー株式会社（ゲスト）に見せるのをやめますか"
      caution={["ゲストの画面から、このチケットは消えます。"]}
      description="チケットは残ります。もう一度見せるときは「ゲストに見せる」から選びます。"
      confirmLabel="見せるのをやめる"
    />
  );
}
