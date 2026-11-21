"use client";
// 段 5 の作り直した下絵の部品（項目＋目的＋完了の条件＋自由な本文）。見た目だけ・値は props・口は呼ばない。
//   本番では段 5 の葉が本物のデータと動きをつなぐ。色・字・余白は doc.css（正本のトークンだけ）
import type { ReactNode } from "react";
import { Button, Select, TextArea, TextField } from "@/components/k";
import { ParentEntry } from "@/features/F4/parent/views";
import "./doc.css";

const noop = (): void => undefined;
export const WHY = "まだ使えません";
export const PEOPLE = [
  { value: "m1", label: "高本 聖斗" },
  { value: "m2", label: "鈴木 一郎" },
  { value: "m3", label: "佐藤 花子" },
];

// ---------------------------------------------------------------- 本文の道具の帯
const TOOLS: readonly (ReactNode | "|")[] = [
  <b key="b">B</b>,
  <i key="i">I</i>,
  <span key="c">
    文字の色<span className="k-f4d-swatch" aria-hidden="true" />
  </span>,
  "|",
  "見出し",
  "・ 箇条書き",
  "☐ チェック",
  "表",
  "画像",
  "引用",
  "</>",
  "リンク",
];
const TOOL_NAMES = ["太字", "斜体", "文字の色", "見出し", "箇条書き", "チェック", "表", "画像", "引用", "コード", "リンク"];

export function DocBar({ note }: { note?: ReactNode }) {
  let n = 0;
  return (
    <div role="toolbar" aria-label="本文の道具" className="k-f4d-bar">
      {TOOLS.map((t, i) =>
        t === "|" ? (
          <span key={i} className="k-f4d-bar-sep" aria-hidden="true" />
        ) : (
          <button key={i} type="button" aria-label={TOOL_NAMES[n]} title={TOOL_NAMES[n++]}>
            {t}
          </button>
        ),
      )}
      {note ? <span className="k-f4d-bar-note">{note}</span> : null}
    </div>
  );
}

/** 帯＋文書（作る面・書いている詳細） */
export function DocEditor({ children, writing = false, note }: { children: ReactNode; writing?: boolean; note?: ReactNode }) {
  return (
    <div className="k-f4d-editor" data-writing={writing}>
      <DocBar note={note} />
      <div className="k-f4d-doc" aria-label="本文">
        {children}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- 文書の中身（見たままの描き）
export function Checks({ items }: { items: readonly { text: string; done: boolean }[] }) {
  return (
    <ul className="k-f4d-checks">
      {items.map((c) => (
        <li key={c.text} data-done={c.done}>
          <input type="checkbox" defaultChecked={c.done} aria-label={c.text} />
          <span>{c.text}</span>
        </li>
      ))}
    </ul>
  );
}
export function Img({ caption }: { caption: string }) {
  return (
    <figure className="k-f4d-img">
      <div className="k-f4d-img-box" role="img" aria-label={caption}>
        画像
      </div>
      <figcaption>{caption}</figcaption>
    </figure>
  );
}
export function BillTable() {
  return (
    <div className="k-f4d-tablewrap">
      <table>
        <thead>
          <tr>
            <th>項目</th>
            <th>数量</th>
            <th>単価</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>保守費用（11 月分）</td>
            <td>1</td>
            <td>80,000 円</td>
          </tr>
          <tr>
            <td>追加対応</td>
            <td>2</td>
            <td>15,000 円</td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}

/** 種別のひな形（見出しと薄い字の説明） */
export function Template() {
  return (
    <>
      <h2 className="k-f4d-ghost-h">実施事項</h2>
      <p className="k-f4d-ghost">やることを 1 行ずつ書き、済んだらチェックを付けます</p>
      <h2 className="k-f4d-ghost-h">前提と制約</h2>
      <p className="k-f4d-ghost">守ってほしい条件や、決まっている範囲があれば書きます</p>
      <h2 className="k-f4d-ghost-h">参考</h2>
      <p className="k-f4d-ghost">元のメールや資料のリンクを貼ります</p>
    </>
  );
}

/** 自由に書いた本文（見出し・太字・色・表・チェック・画像） */
export function FreeDoc({ writing = false }: { writing?: boolean }) {
  return (
    <>
      <h2>実施事項</h2>
      <Checks
        items={[
          { text: "セイコー商事の 11 月分の明細を集める", done: true },
          { text: "請求書を作って佐藤さんに確かめてもらう", done: false },
          { text: "送ったあとに入金の予定日を控える", done: false },
        ]}
      />
      <h2>前提と制約</h2>
      <p>
        <b>支払期日は 12/15</b>。<span data-c="red">月末の締めを過ぎると翌月分になる</span>ので、
        <mark>今週中</mark>に送る。
        {writing ? <span className="k-f4d-caret" aria-hidden="true" /> : null}
      </p>
      <BillTable />
      <h3>参考</h3>
      <blockquote className="k-f4d-quote">先月と同じ書式でお願いします（セイコー商事・経理）</blockquote>
      <Img caption="先月の請求書の見本.png" />
    </>
  );
}

// ---------------------------------------------------------------- 項目
export function PurposeDone({ purposeError, doneError }: { purposeError?: string; doneError?: string }) {
  return (
    <>
      <TextArea
        label="目的"
        name="purpose"
        required
        rows={2}
        description="このチケットで何を実現したいか。中の文章は自由です"
        error={purposeError}
        placeholder="例：セイコー商事に 11 月分の請求を間違いなく届ける"
        value=""
        readOnly
      />
      <TextArea
        label="完了の条件"
        name="done_when"
        required
        rows={3}
        description="どうなれば終わりか。ここから確認項目を作って機械が確かめます"
        error={doneError}
        placeholder="例：請求書が送られ、宛先が登録した連絡先と合っている"
        value=""
        readOnly
      />
    </>
  );
}
export function PurposeDoneFilled() {
  return (
    <>
      <TextArea
        label="目的"
        name="purpose"
        required
        rows={2}
        value="セイコー商事に 11 月分の請求を間違いなく届ける"
        readOnly
      />
      <TextArea
        label="完了の条件"
        name="done_when"
        required
        rows={3}
        value={"請求書が送られ、宛先が登録した連絡先と合っている\n支払期日が 12/15 になっている"}
        readOnly
      />
    </>
  );
}

/** 最初から見える項目（担当者・期限・優先度） */
export function MainItems({ dueError }: { dueError?: string }) {
  return (
    <div className="k-f4d-items">
      <Select label="担当者" name="assignee" required value="m1" options={PEOPLE} />
      <TextField label="期限" name="due_on" type="date" value="2026-12-01" readOnly error={dueError} />
      <Select
        label="優先度"
        name="priority"
        value="mid"
        options={[
          { value: "mid", label: "中" },
          { value: "high", label: "高" },
        ]}
      />
    </div>
  );
}

export interface CustomErrors {
  due?: string;
  pj?: string;
}
/** 会社が足した必須の項目（最初から見える） */
export function RequiredCustom({ errors = {} }: { errors?: CustomErrors }) {
  return (
    <div className="k-f4d-items">
      <TextField
        label="支払期日"
        name="c_due"
        type="date"
        required
        description="請求書に書く支払の期日"
        error={errors.due}
        value=""
        readOnly
      />
      <Select
        label="PJコード"
        name="c_pj"
        required
        placeholder="選ぶ"
        description="案件ごとのコード"
        error={errors.pj}
        options={[
          { value: "a", label: "SK-2026-11 セイコー商事 保守" },
          { value: "b", label: "SK-2026-12 セイコー商事 追加開発" },
        ]}
      />
    </div>
  );
}

/** 「ほかの項目」（畳む・開く）。開くと標準の項目と会社が足した必須でない項目 */
export function MoreItems({
  open,
  customAll = false,
  children,
}: {
  open: boolean;
  customAll?: boolean;
  children?: ReactNode;
}) {
  return (
    <details className="k-f4d-more" open={open}>
      <summary className="k-f4d-more-sum">ほかの項目（開始日・予定時間・親・節目・取引先・知らせる人 ほか）</summary>
      <div className="k-f4d-more-body">
        <div className="k-f4d-items">
          <TextField label="開始日" name="start_on" type="date" value="2026-11-21" readOnly />
          <TextField label="予定時間" name="est" description="かかる見込みの時間" value="2" readOnly />
          <div className="k-field">
            <span className="k-label">親</span>
            <ParentEntry parent={null} onOpen={noop} />
          </div>
          <Select label="節目" name="milestone" placeholder="選ぶ" options={[{ value: "m", label: "11 月の締め" }]} />
          <Select label="取引先" name="client" value="c1" options={[{ value: "c1", label: "セイコー商事" }]} />
          <Select
            label="AI に任せるか"
            name="ai"
            disabled
            placeholder="任せない"
            description="まだ使えません（PC がつながると選べます）"
            options={[]}
          />
        </div>
        <fieldset className="k-f4d-multi">
          <legend>作ったことを知らせる人</legend>
          {PEOPLE.slice(1).map((p) => (
            <label key={p.value}>
              <input type="checkbox" /> {p.label}
            </label>
          ))}
        </fieldset>
        {customAll ? <CustomAll /> : <CustomFew />}
        {children}
      </div>
    </details>
  );
}

function CustomFew() {
  return (
    <>
      <hr className="k-f4d-line" />
      <p className="k-f4d-sub">会社が足した項目</p>
      <div className="k-f4d-items">
        <TextField label="請求額" name="c_amt" description="税込の金額（円）" inputMode="numeric" value="" readOnly />
        <Select
          label="分類"
          name="c_cat"
          placeholder="選ぶ"
          description="請求・問い合わせ・手続きなど"
          options={[{ value: "a", label: "請求" }]}
        />
      </div>
    </>
  );
}

/** 会社が足せる項目の 7 つの型の見本 */
export function CustomAll() {
  return (
    <>
      <hr className="k-f4d-line" />
      <p className="k-f4d-sub">
        会社が足した項目<small>項目ごとに、必須・説明の一文・出す種別を会社が決めます</small>
      </p>
      <div className="k-f4d-items">
        <TextField label="先方の担当者名" name="t1" description="短い文字" value="" readOnly />
        <TextField label="請求額" name="t2" description="数（上の支払期日＝日付・PJコード＝一覧から選ぶ は必須なので最初から見える）" inputMode="numeric" value="" readOnly />
        <Select
          label="分類"
          name="t4"
          placeholder="選ぶ"
          description="一覧から 1 つ選ぶ（今の分類の軸はここにまとめる）"
          options={[{ value: "a", label: "請求" }]}
        />
        <fieldset className="k-f4d-multi">
          <legend>送る書類</legend>
          <label>
            <input type="checkbox" defaultChecked /> 請求書
          </label>
          <label>
            <input type="checkbox" defaultChecked /> 明細
          </label>
          <label>
            <input type="checkbox" /> 納品書
          </label>
          <p className="k-f4d-hint">一覧から複数選ぶ</p>
        </fieldset>
        <label className="k-f4d-check">
          <input type="checkbox" /> 原本を郵送する
          <span className="k-f4d-hint">チェック</span>
        </label>
      </div>
      <TextArea label="社内メモ" name="t7" rows={2} description="長い文章" value="" readOnly />
    </>
  );
}

// ---------------------------------------------------------------- 作る面
export interface CreateProps {
  titleValue?: string;
  open?: boolean;
  customAll?: boolean;
  /** 本文：ひな形のまま／自由に書いた */
  body: "template" | "free";
  errors?: { purpose?: string; done?: string; due?: string; pj?: string };
  filled?: boolean;
}

export function CreateForm({ titleValue = "", open = false, customAll = false, body, errors = {}, filled = false }: CreateProps) {
  return (
    <form className="k-f4d-top" noValidate>
      <section className="k-create-card" aria-label="題名と種別">
        <div className="k-create-pick">
          <Select label="種別" name="kind" required value="task" options={[{ value: "task", label: "タスク" }]} />
          <Select
            label="グループ"
            name="scope"
            required
            value="eg"
            options={[{ value: "eg", label: "営業（EG）" }]}
          />
        </div>
        <TextField label="題名" name="title" required value={titleValue} readOnly placeholder="例：11 月分の請求書を送る" />
      </section>
      <section className="k-create-card" aria-label="項目">
        <p className="k-f4d-sub">項目</p>
        <MainItems {...(errors.due ? { dueError: errors.due } : {})} />
        <RequiredCustom errors={{ ...(errors.due ? {} : {}), ...(errors.pj ? { pj: errors.pj } : {}) }} />
        {filled ? <PurposeDoneFilled /> : <PurposeDone {...(errors.purpose ? { purposeError: errors.purpose } : {})} {...(errors.done ? { doneError: errors.done } : {})} />}
        <MoreItems open={open} customAll={customAll} />
      </section>
      <section className="k-create-card k-create-card-doc" aria-label="本文">
        <div className="k-f4d-card-body">
          <p className="k-f4d-sub">
            本文<small>自由に書けます。種別「タスク」のひな形が最初に入っています</small>
          </p>
          <DocEditor note="Markdown を貼ると変換します">
            {body === "template" ? <Template /> : <FreeDoc />}
          </DocEditor>
        </div>
      </section>
      <div className="k-create-foot">
        <p>作るとチケットになり、担当者に知らせが届きます</p>
        <div className="k-create-foot-acts">
          <Button variant="outlined">下書きのまま閉じる</Button>
          <Button>作る</Button>
        </div>
      </div>
    </form>
  );
}

// ---------------------------------------------------------------- 詳細
export function FieldView({ label, text }: { label: string; text: string }) {
  return (
    <section className="k-f4d-fieldview" aria-label={label}>
      <h2>{label}</h2>
      <p>{text}</p>
    </section>
  );
}
export function BodyView({ children, writing = false }: { children: ReactNode; writing?: boolean }) {
  return (
    <section className="k-f4d-body-wrap" aria-label="本文">
      <h2>
        本文
        {writing ? <span className="k-f4d-drafting">書きかけ（版 2 → 3）</span> : null}
      </h2>
      {writing ? (
        <DocEditor writing>{children}</DocEditor>
      ) : (
        <div className="k-f4d-doc">{children}</div>
      )}
    </section>
  );
}
export function Results() {
  return (
    <>
      <section className="k-f4d-result" aria-label="成果物">
        <h2>成果物</h2>
        <ul>
          <li className="k-f4d-file">
            <b>請求書.pdf</b>
            <small>184 KB ・ AI が作成 11/21 09:12</small>
          </li>
        </ul>
      </section>
      <section className="k-f4d-result" aria-label="決定ログ">
        <h2>決定ログ</h2>
        <ul>
          <li className="k-f4d-log">
            <span>追加対応は 2 件を明細に分けて載せる</span>
            <small>11/21 09:05 ・ 高本</small>
          </li>
          <li className="k-f4d-log">
            <span>支払期日は先方の締めに合わせて 12/15 にする</span>
            <small>11/21 09:08 ・ AI（高本の分身）</small>
          </li>
        </ul>
      </section>
      <section className="k-f4d-result" aria-label="申し送り">
        <h2>申し送り</h2>
        <p className="k-f4d-handoff">宛先の経理担当が変わっていないか、送る前に佐藤さんが目で確かめてください（11/21 高本）</p>
      </section>
    </>
  );
}
