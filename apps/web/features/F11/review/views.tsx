"use client";
// 検収を頼む（キャンバス CuReview の下の小窓「先方に確かめてもらう（検収）」）と、頼んだあとの帯・確かめ・先方に見せるもの。
//   値を受け取って描くだけ（口は呼ばない）。字：キャンバスにある所はそのまま。頼んだあとの帯・催促・先方の返事・見せるもの（チケットごと）は絵が無いので仮
import { Bot } from "lucide-react";
import { Badge, Band, BandLine, Button, Callout, Confirm, Dialog, Select, TextArea } from "@/components/k";
import { NeedPc } from "@/features/F11/clients/parts";
import "./review.css";
import "../choice.css";

const noop = () => undefined;
type Ps = "PS0" | "PS2";

export type AskPhase = "input" | "bad" | "saving" | "failed" | "noperson" | "loading";

export function ReviewDialog({ phase = "input", ps = "PS2" }: { phase?: AskPhase; ps?: Ps }) {
  const loading = phase === "loading";
  const none = phase === "noperson";
  const bad = phase === "bad";
  return (
    <Dialog
      open
      onOpenChange={noop}
      title="先方に確かめてもらう（検収）"
      target="EG-128 セイコー様へ 11月分の請求書を送る"
      actions={
        <>
          <Button variant="outlined" disabled={phase === "saving"}>
            やめる
          </Button>
          <Button loading={phase === "saving"} disabled={none || loading}>
            確かめてもらう
          </Button>
        </>
      }
    >
      {phase === "failed" ? (
        <Callout tone="danger" title="頼めませんでした">
          山田 花子 様は、メンバーから外れていました。別の人を選んでください。書いたひとことは残っています。
        </Callout>
      ) : null}
      <div className="k-f11v-field">
        <span className="k-label">確かめてもらう成果物</span>
        <label className="k-f11v-pick">
          <input type="checkbox" defaultChecked />
          <span className="k-f11c-sub-mark" aria-hidden="true">
            P
          </span>
          <span className="k-f11v-pick-main">
            <b>請求書 No.2026-1101.pdf</b>
            <span className="k-f11c-sub-text">成果物の版 1 ・ 1,716,000 円</span>
          </span>
          <Badge tone="progress">先方に見える</Badge>
        </label>
      </div>
      {loading ? (
        <p className="k-f11c-sub-text" role="status">
          先方の人を読み込んでいます…
        </p>
      ) : none ? (
        <Callout tone="warn" title="確かめてもらえる先方の人がいません">
          このチケットを見せているゲストのグループがありません。右の「このチケットで先方に見せるもの」でゲストのグループを選んでから、もう一度頼んでください。
        </Callout>
      ) : (
        <Select
          label="確かめる人"
          name="reviewer"
          placeholder="先方の人を選ぶ"
          {...(bad ? {} : { defaultValue: "yamada" })}
          options={[
            { value: "yamada", label: "山田 花子 様" },
            { value: "suzuki", label: "鈴木 健太 様" },
            { value: "tamura", label: "田村 様（招待中・まだ入っていない）", disabled: true },
          ]}
          error={bad ? "確かめる人を選んでください" : undefined}
        />
      )}
      <Select
        label="返事の期限"
        name="due"
        defaultValue="1104"
        options={[
          { value: "1103", label: "11/03（月）" },
          { value: "1104", label: "11/04（火）" },
          { value: "1105", label: "11/05（水）" },
        ]}
      />
      <TextArea
        name="note"
        label="ひとこと（先方に届く）"
        rows={3}
        {...(none || loading
          ? {}
          : { defaultValue: "11 月分の請求書です。内容をご確認ください。問題なければ OK を押してください" })}
      />
      {ps === "PS0" ? (
        <p className="k-f11c-sub-text">
          <Bot size={12} aria-hidden="true" /> <NeedPc>PC がつながると分身がひとことの案を出します</NeedPc>
        </p>
      ) : null}
      <ul className="k-f11v-notes">
        <li>先方の OK が、このチケットの完了の条件になる</li>
        <li>「直してほしい」が来たら、やり取りに入り、担当（あなた）に知らせる</li>
        <li>期限までに返事がなければ、前日に先方へひとこと催促する</li>
      </ul>
    </Dialog>
  );
}

export type WaitKind = "waiting" | "reminded" | "ok" | "fix" | "expired";

/** 頼んだあとの帯（題名の下）。先方の返事が来た形も同じ場所 */
export function ReviewBand({ kind }: { kind: WaitKind }) {
  switch (kind) {
    case "waiting":
      return (
        <Band
          tone="wait"
          title="先方の検収を待っています"
          sub="山田 花子 様に確かめてもらっている ・ 11/02 に頼んだ ・ 返事の期限 11/04"
          acts={
            <>
              <Button size="sm" variant="outlined">
                催促する
              </Button>
              <Button size="sm" variant="outlined">
                頼むのをやめる
              </Button>
            </>
          }
        >
          <BandLine>確かめてもらうもの：請求書 No.2026-1101.pdf（成果物の版 1）</BandLine>
        </Band>
      );
    case "reminded":
      return (
        <Band
          tone="wait"
          title="先方に催促しました"
          sub="今日 10:40 に山田 花子 様へひとこと送った ・ 返事の期限 11/04"
          acts={
            <Button size="sm" variant="outlined" disabled>
              催促しました
            </Button>
          }
        />
      );
    case "ok":
      return (
        <Band
          tone="ok"
          title="先方が OK しました"
          sub="山田 花子 様 ・ 11/03 14:20 ・ 完了の条件の「先方の OK」が満たされました"
        >
          <BandLine>ひとこと：確認しました。問題ありません。</BandLine>
        </Band>
      );
    case "fix":
      return (
        <Band
          tone="danger"
          role="alert"
          title="先方から「直してほしい」が来ました"
          sub="山田 花子 様 ・ 11/03 14:20 ・ やり取りに入りました"
          acts={
            <Button size="sm" variant="outlined">
              やり取りを開く
            </Button>
          }
        >
          <BandLine>ひとこと：宛名を「経理部 御中」にしてください。</BandLine>
        </Band>
      );
    default:
      return (
        <Band
          tone="wait"
          title="返事の期限が過ぎています"
          sub="11/04 までにお願いしていましたが、まだ返事がありません ・ 前日の 11/03 に催促しました"
          acts={
            <Button size="sm" variant="outlined">
              もう一度催促する
            </Button>
          }
        />
      );
  }
}

export function RemindConfirm() {
  return (
    <Confirm
      open
      onOpenChange={noop}
      onConfirm={noop}
      tone="primary"
      title="山田 花子 様に催促しますか"
      description="先方にひとこと届きます。同じ人への催促は、1 日に 1 回までです。"
      confirmLabel="催促する"
    />
  );
}

export function CancelAskConfirm() {
  return (
    <Confirm
      open
      onOpenChange={noop}
      onConfirm={noop}
      title="先方に確かめてもらうのをやめますか"
      caution={["先方の画面から、この確かめは消えます。"]}
      description="もう一度頼むときは、成果物から「先方に確かめてもらう」を押します。"
      confirmLabel="やめる"
    />
  );
}

/** ゲストのグループ（見せる相手はグループ単位・1 人ずつは選ばない・代表 2026-11-23） */
const GUESTS: [string, string, boolean][] = [
  ["セイコー株式会社（ゲスト）", "山田 花子 様・鈴木 健太 様 ほか（3 人・招待中 1）", true],
  ["京蟻システム株式会社（ゲスト）", "大橋 誠 様（1 人）", false],
];

/** このチケットで先方に見せるもの（右のパネル）：見せる相手（先方の人）をこのチケットで選ぶ（answer=4961f0280e9a）。
 *  見える物は決まっている（本文・期限・このチケットのやり取り・検収を頼んだ成果物）。項目ごとには選ばない（2026-11-23 代表の言葉） */
export function VisiblePanel({ canChange = true, failed = false }: { canChange?: boolean; failed?: boolean }) {
  return (
    <section aria-label="先方に見せるもの" className="k-detail-panel-sec">
      <h2>このチケットで先方に見せるもの</h2>
      <p className="k-f11c-sub-text">
        見せる相手のゲストのグループを、このチケットで選ぶ。選んだグループのゲスト全員に見える
      </p>
      {failed ? (
        <Callout tone="danger" title="見せ方を保存できませんでした">
          もう一度押してください。
        </Callout>
      ) : null}
      <h3 className="k-f11v-vis-head">見せる相手（ゲストのグループ）</h3>
      <ul className="k-f11v-vis" aria-label="見せる相手">
        {GUESTS.map(([name, note, on]) => (
          <li key={name}>
            <label>
              <input type="checkbox" defaultChecked={on} disabled={!canChange} />
              <span>
                {name}
                <span className="k-f11c-sub-text">{note}</span>
              </span>
            </label>
          </li>
        ))}
      </ul>
      <h3 className="k-f11v-vis-head">相手に見えるもの</h3>
      <ul className="k-f11v-notes">
        <li>本文と期限</li>
        <li>このチケットのやり取り（グループのゲストとこちらで書ける）</li>
        <li>検収を頼んだ成果物（確かめる人だけ）</li>
      </ul>
      <p className="k-f11v-vis-never">
        <Badge tone="danger">見せない</Badge>
        <span className="k-f11c-sub-text">
          担当・承認する人などの項目・確認項目と確かめの結果・決定ログ・分身の実行の記録
        </span>
      </p>
      {!canChange ? <p className="k-f11c-sub-text">見せる相手を変えられるのは、書ける人だけです。</p> : null}
    </section>
  );
}
