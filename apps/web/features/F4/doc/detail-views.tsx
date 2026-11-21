"use client";
// 詳細の組み立て（段 5 の作り直した下絵）。今の詳細（k-detail-*）と同じ外枠・題の行。項目は右のパネル。見た目だけ
import { Bot, PanelRight } from "lucide-react";
import type { ReactNode } from "react";
import { Callout, Dialog, Button, Select, TextArea } from "@/components/k";
import { DetailMeta, InertButton } from "@/features/F4/create-ticket/detail-head";
import { SpecsItem, type SpecLine } from "./views";
import { Frame, KIND, ME, STAGE, TICKET } from "@/app/(dev)/dev/mock/f4/frame";
import "@/features/F4/create-ticket/ticket-detail.css";
import "@/features/F4/create-ticket/create-ticket.css";
import type { Theme } from "@/lib/theme";
import "./doc.css";

function Item({ k, v, off }: { k: string; v: ReactNode; off?: boolean }) {
  return (
    <div className="k-detail-field" {...(off ? { "aria-disabled": "true", title: "まだ使えません" } : {})}>
      <dt>{k}</dt>
      <dd>{v}</dd>
    </div>
  );
}

/** 項目の並び（右のパネル）。会社の項目は在るときだけ。AI に任せるかは AI が無い時点では押せない形 */
export function ItemsPanel({ specs, specsOpen }: { specs: readonly SpecLine[]; specsOpen: boolean }) {
  return (
    <aside aria-label="項目" className="k-detail-panel">
      <button type="button" className="k-detail-panel-close" aria-label="パネルを閉じる" title="パネルを閉じる">
        <PanelRight size={16} aria-hidden="true" />
      </button>
      <nav aria-label="パネルのタブ" className="k-detail-tabs">
        <button type="button" aria-current="page">
          項目
        </button>
        <button type="button" aria-disabled="true" tabIndex={-1} title="まだ使えません">
          やり取り
        </button>
        <button type="button" aria-disabled="true" tabIndex={-1} title="まだ使えません">
          <Bot size={14} aria-hidden="true" />
          {`${ME.name}のAI`}
        </button>
      </nav>
      <div className="k-detail-panel-body">
        <section aria-label="担当" className="k-detail-panel-sec">
          <h2>担当</h2>
          <dl className="k-detail-fields">
            <Item k="担当者" v={ME.full} />
            <Item k="承認する人" v={ME.full} />
          </dl>
        </section>
        <section aria-label="日付と時間" className="k-detail-panel-sec">
          <h2>日付と時間</h2>
          <dl className="k-detail-fields">
            <Item k="開始日" v="11/21（土）" />
            <Item k="期限" v="12/01（火）" />
            <Item k="予定時間" v="2 時間" />
          </dl>
        </section>
        <section aria-label="分類" className="k-detail-panel-sec">
          <h2>つながり</h2>
          <dl className="k-detail-fields">
            <Item k="優先度" v="中" />
            <Item k="取引先" v="セイコー商事" />
            <Item k="節目" v="11 月の締め" />
            <Item k="親" v="" />
          </dl>
        </section>
        <section aria-label="確認項目" className="k-detail-panel-sec">
          <h2>確認項目</h2>
          {specsOpen ? (
            <SpecsItem lines={specs} compact />
          ) : (
            <p className="k-f4d-hint">
              {`${specs.length} 件 ・ `}
              <button type="button" className="k-f4d-link">
                開く
              </button>
            </p>
          )}
        </section>
        <section aria-label="会社の項目" className="k-detail-panel-sec">
          <h2>会社の項目</h2>
          <dl className="k-detail-fields">
            <Item k="支払期日" v="12/15（火）" />
            <Item k="請求額" v="95,000 円" />
            <Item k="PJコード" v="SK-2026-11" />
            <Item k="分類" v="請求" />
          </dl>
        </section>
      </div>
    </aside>
  );
}

export function DetailPage({
  theme,
  children,
  dialog,
  acts,
  specs = [],
  specsOpen = false,
}: {
  theme: Theme;
  children: ReactNode;
  dialog?: ReactNode;
  acts?: ReactNode;
  specs?: readonly SpecLine[];
  specsOpen?: boolean;
}) {
  const title = "セイコー商事の 11 月分の請求書を送る";
  return (
    <Frame theme={theme} crumbs={[{ label: "チケット", href: "/tickets" }, { label: TICKET.number }]} dialog={dialog}>
      <div className="k-detail">
        <section className="k-root k-page" aria-labelledby="ticket-title">
          <article className="k-detail-card">
            <DetailMeta ticket={TICKET} kind={KIND} stage={STAGE} />
            <header className="k-page-head">
              <div className="k-detail-title">
                <h1 id="ticket-title" title={title}>
                  {title}
                </h1>
              </div>
              <div className="k-page-acts">
                {acts ?? (
                  <>
                    <InertButton>複製</InertButton>
                    <InertButton>版と差分</InertButton>
                    <InertButton>
                      <Bot size={13} aria-hidden="true" />
                      AI に任せる
                    </InertButton>
                    <Button className="k-f4d-done">完了にする</Button>
                  </>
                )}
              </div>
            </header>
            {children}
          </article>
        </section>
        <ItemsPanel specs={specs} specsOpen={specsOpen} />
      </div>
    </Frame>
  );
}

export function EditBand() {
  return (
    <div className="k-f4d-editband" role="status">
      <span>自動で保存しました（10:42）</span>
      <span className="k-f4d-editband-acts">
        <Button variant="outlined" size="sm">
          やめる
        </Button>
        <Button size="sm">書き終える</Button>
      </span>
    </div>
  );
}

export function CompleteDialog() {
  return (
    <Dialog
      open
      onOpenChange={() => undefined}
      title="完了にする"
      target="EG-119 セイコー商事の 11 月分の請求書を送る"
      actions={
        <>
          <Button variant="outlined">戻って付ける</Button>
          <Button className="k-f4d-done">このまま完了にする</Button>
        </>
      }
    >
      <Callout tone="warn" title="本文に、チェックのないやることが 2 つ残っています">
        完了にしても止めません。このままでよいかを決めてください。
      </Callout>
      <ul className="k-f4d-unchecked">
        <li>☐ 請求書を作って佐藤さんに確かめてもらう</li>
        <li>☐ 送ったあとに入金の予定日を控える</li>
      </ul>
    </Dialog>
  );
}

const VERS = [
  { n: 3, by: "高本", at: "11/21 10:42", s: "本文に、完了の条件を足した" },
  { n: 2, by: "鈴木", at: "11/21 10:05", s: "本文に表と画像を足した" },
  { n: 1, by: "高本", at: "11/21 09:40", s: "作成" },
];
type DiffLine = { kind: "same" | "add" | "del"; text: string };
const DIFFS: Record<string, readonly DiffLine[]> = {
  本文: [
    { kind: "same", text: "目的：セイコー商事に 11 月分の請求を間違いなく届ける" },
    { kind: "add", text: "完了の条件：請求書が送られ、宛先が登録した連絡先と合っている" },
    { kind: "add", text: "完了の条件：支払期日が 12/15 になっている" },
    { kind: "del", text: "☐ 請求書を作る" },
    { kind: "add", text: "☐ 請求書を作って佐藤さんに確かめてもらう" },
    { kind: "add", text: "表：保守費用（11 月分）1 × 80,000 円 ／ 追加対応 2 × 15,000 円" },
    { kind: "add", text: "画像：先月の請求書の見本.png" },
  ],
  項目の変更: [
    { kind: "del", text: "期限：11/27（金）" },
    { kind: "add", text: "期限：12/01（火）" },
    { kind: "del", text: "担当者：鈴木 一郎" },
    { kind: "add", text: "担当者：高本 聖斗" },
    { kind: "add", text: "支払期日：12/15（火）" },
    { kind: "same", text: "優先度：中" },
  ],
};

export function VersionsView({ field }: { field: "本文" | "項目の変更" }) {
  return (
    <div className="k-f4d-ver">
      <aside className="k-f4d-ver-side" aria-label="版の一覧">
        <p className="k-f4d-sub">比べる物</p>
        <ul className="k-f4d-pick">
          {(["本文", "項目の変更"] as const).map((f) => (
            <li key={f}>
              <button type="button" aria-pressed={f === field}>
                {f}
              </button>
            </li>
          ))}
        </ul>
        <p className="k-f4d-sub k-f4d-vlist-wrap">{field}の版</p>
        <ol className="k-f4d-vlist k-f4d-vlist-wrap">
          {VERS.map((v) => (
            <li key={v.n} data-from={v.n === 2} data-to={v.n === 3}>
              版 {v.n}
              {v.n === 3 ? "（いま）" : ""}
              <small>{`${v.by} ・ ${v.at} ・ ${v.s}`}</small>
            </li>
          ))}
        </ol>
      </aside>
      <div className="k-f4d-ver-main">
        <div className="k-f4d-items">
          <Select
            label="比べる元"
            name="from"
            value="2"
            options={[
              { value: "2", label: "版 2 ・ 鈴木 11/21 10:05" },
              { value: "1", label: "版 1 ・ 高本 11/21 09:40" },
            ]}
          />
          <Select label="比べる先" name="to" value="3" options={[{ value: "3", label: "版 3（いま）・ 高本 11/21 10:42" }]} />
        </div>
        <p className="k-f4d-sub">{`${field}：版 2 → 版 3`}</p>
        <ul className="k-f4d-diff" aria-label="差分">
          {(DIFFS[field] ?? []).map((l) => (
            <li key={l.text} data-kind={l.kind}>
              {l.text}
            </li>
          ))}
        </ul>
        <div className="k-f4d-ver-acts">
          <Button variant="outlined">{`${field}を版 2 に戻す`}</Button>
          <Button variant="outlined">この差分をコピー</Button>
        </div>
        <p className="k-f4d-hint">戻すと、いまの版は消えずに新しい版（版 4）ができ、確認の結果が古くなります</p>
      </div>
    </div>
  );
}

/** 「AI に任せる」を押したが確認項目が 0 件：足すか、使わない理由を書くまで止まる */
export function NoSpecsDialog() {
  return (
    <Dialog
      open
      onOpenChange={() => undefined}
      title="AI に任せる"
      target="EG-119 セイコー商事の 11 月分の請求書を送る"
      actions={
        <>
          <Button variant="outlined" className="k-f4d-left">
            やめる
          </Button>
          <Button variant="outlined">確認項目を足す</Button>
          <Button disabled title="理由を書くか、確認項目を足してください">
            理由を書いて任せる
          </Button>
        </>
      }
    >
      <Callout tone="danger" title="確認項目がありません">
        足すか、使わない理由を書いてください。確認項目が無いと、終わったときに機械と人が確かめられません。
      </Callout>
      <TextArea label="確認項目を使わない理由" name="no_spec_reason" rows={3} required value="" readOnly placeholder="例：定型の作業で、送ったメールを見れば確かめられる" />
    </Dialog>
  );
}

/** 版と差分の頭：チケットの詳細の中で開く物だと分かるように、番号と題名・「詳細に戻る」を出す */
export function VersionsHead() {
  return (
    <header className="k-f4d-vhead">
      <a className="k-f4d-back" href="/dev/mock/f4v2/f4v2-detail-new">
        ← 詳細に戻る
      </a>
      <p className="k-f4d-vticket">
        <b>EG-119</b> セイコー商事の 11 月分の請求書を送る
      </p>
      <h1>版と差分</h1>
    </header>
  );
}

/** 記録（Backlog の更新の記録と同じ形・チャットのように並ぶ） */
const LOG: readonly { who: string; text: string; at: string }[] = [
  { who: "高", text: "高本が担当者を 佐藤 → 高本 に変えました", at: "11/21 10:30" },
  { who: "高", text: "高本が確認項目を足しました：承認する人が中身を見る", at: "11/21 10:36" },
  { who: "機", text: "機械が確認項目『請求書が宛先に届いている』を確かめました：OK", at: "11/21 10:40" },
  { who: "機", text: "機械が確認項目『PDF の合計が請求額と合う』を確かめました：NG", at: "11/21 10:41" },
  { who: "佐", text: "佐藤が確認項目『承認する人が中身を見る』を OK にしました", at: "11/21 10:42" },
];
export function LogView() {
  return (
    <section className="k-f4d-logwrap" aria-label="記録">
      <h2>記録</h2>
      <ol className="k-f4d-logs">
        {LOG.map((l) => (
          <li key={l.text}>
            <span className="k-f4d-avatar" aria-hidden="true">
              {l.who}
            </span>
            <span className="k-f4d-logtext">{l.text}</span>
            <small>{l.at}</small>
          </li>
        ))}
      </ol>
    </section>
  );
}

/** 確認項目を足す小窓：確かめること・誰が確かめるか（機械を選ぶと判定の型） */
export function SpecAddDialog() {
  return (
    <Dialog
      open
      onOpenChange={() => undefined}
      title="確認項目を足す"
      target="EG-119 セイコー商事の 11 月分の請求書を送る"
      actions={
        <>
          <Button variant="outlined">やめる</Button>
          <Button>足す</Button>
        </>
      }
    >
      <TextArea label="確かめること" name="spec_text" required rows={2} value="PDF の合計が請求額と合う" readOnly />
      <Select
        label="誰が確かめるか"
        name="spec_kind"
        required
        value="machine"
        options={[
          { value: "machine", label: "機械" },
          { value: "ai", label: "AI（まだ使えません）", disabled: true },
          { value: "human", label: "人" },
        ]}
      />
      <Select
        label="判定の型（機械のとき）"
        name="spec_judge"
        value="number_calc"
        options={[
          { value: "required_field", label: "必須の欄" },
          { value: "number_calc", label: "数値の一致と計算" },
          { value: "date_range", label: "日付の前後と範囲" },
          { value: "registry_match", label: "登録値との照合" },
          { value: "word_list", label: "禁止語と必須語" },
          { value: "format", label: "形式" },
          { value: "size", label: "文字数と添付" },
          { value: "compare", label: "他の成果物や前回との一致" },
        ]}
      />
    </Dialog>
  );
}
