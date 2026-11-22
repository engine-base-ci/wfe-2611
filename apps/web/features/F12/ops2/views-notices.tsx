"use client";
// 運営のお知らせ：一覧・作る・1 件（障害の続報）・出す確かめ（段 13・領域 ops2・キャンバス OpNotices・OpNoticeNew・OpNotice）。値を受け取って描くだけ
import { Plus } from "lucide-react";
import {
  Band,
  Button,
  Confirm,
  PageBody,
  PageHeader,
  Select,
  TextArea,
  TextField,
  type BadgeTone,
} from "@/components/k";
import { Bullets, Card, Chip, Facts, Feed, Note, RadioChoice, StatusBadge } from "@/features/F12/ops/ops-parts";
import "@/features/F12/ops/ops.css";
import "./ops2.css";
import { RespTable, type RespColumn } from "@/features/F12/shared/resp-table";
import "../shared/choice.css";

interface NoticeRow {
  kind: string;
  title: string;
  to: string;
  state: string;
  tone: BadgeTone;
  by: string;
}
const ROWS: readonly NoticeRow[] = [
  {
    kind: "障害",
    title: "分身の実行が遅れています",
    to: "全部",
    state: "原因が分かった ・ 11/02 09:40〜",
    tone: "warning",
    by: "高本",
  },
  {
    kind: "メンテ",
    title: "11/10（月）2:00〜3:00 メンテナンス",
    to: "全部",
    state: "予定 ・ 11/03 10:00 に出す",
    tone: "progress",
    by: "高本",
  },
  {
    kind: "リリース",
    title: "チケットにスレッドができました",
    to: "全部",
    state: "出した 10/28",
    tone: "success",
    by: "高本",
  },
  {
    kind: "リリース",
    title: "先方の人を招けるようにしました",
    to: "チーム・ビジネス（仮）",
    state: "出した 10/14",
    tone: "success",
    by: "佐野",
  },
  {
    kind: "リリース",
    title: "ナレッジの取り込み（Obsidian・Notion）",
    to: "全部",
    state: "下書き",
    tone: "neutral",
    by: "佐野",
  },
];
const COLS: RespColumn<NoticeRow>[] = [
  { key: "kind", header: "種類", cell: (r) => <StatusBadge tone="neutral">{r.kind}</StatusBadge> },
  {
    key: "title",
    header: "題",
    cell: (r) => (
      <a className="k-link" href="/dev/mock/f12-ops2/oq-notice">
        {r.title}
      </a>
    ),
  },
  { key: "to", header: "誰に", cell: (r) => r.to },
  { key: "state", header: "状態", cell: (r) => <StatusBadge tone={r.tone}>{r.state}</StatusBadge> },
  { key: "by", header: "出した人", cell: (r) => r.by },
];

/** お知らせの一覧：出した・予定・障害の状態・下書き */
export function NoticesPage() {
  return (
    <PageBody labelledBy="oq-notices-title">
      <PageHeader
        id="oq-notices-title"
        title="お知らせ"
        sub="全部のワークスペースか、選んだワークスペースに出す"
        actions={
          <Button icon={<Plus size={14} />} aria-disabled="true" tabIndex={-1} title="まだ使えません">
            お知らせを書く
          </Button>
        }
      />
      <div className="k-op-body">
        <div className="k-op-chips" role="group" aria-label="種類">
          {["すべて", "障害", "メンテ", "リリース", "下書き"].map((k, i) => (
            <Chip key={k} on={i === 0}>
              {k}
            </Chip>
          ))}
        </div>
        <RespTable caption="お知らせの一覧" columns={COLS} rows={[...ROWS]} rowKey={(r) => r.title} />
        <Note>
          顧客には「困ったとき・お知らせ」の一覧に出る。障害とメンテは上の帯にも出て、メンテ中はメンテナンス中の画面になる。メールは、使えなくなるメンテのときだけ各ワークスペースの管理者に届く
        </Note>
      </div>
    </PageBody>
  );
}

/** お知らせを作る：種類・題・本文・メンテの時間・影響・誰に・出す場所・いつ出すか・顧客にはこう見える */
export function NoticeNewPage() {
  return (
    <PageBody labelledBy="oq-notice-new-title">
      <PageHeader
        id="oq-notice-new-title"
        title="お知らせを書く"
        actions={
          <>
            <Button variant="outlined">下書きにする</Button>
            <Button>11/03 10:00 に出す</Button>
          </>
        }
      />
      <div className="k-op-body">
        <div className="k-oq-grid2">
          <div className="k-op-form">
            <Select
              label="種類"
              name="kind"
              defaultValue="maint"
              options={[
                { value: "release", label: "リリース" },
                { value: "incident", label: "障害" },
                { value: "maint", label: "メンテ" },
              ]}
            />
            <TextField label="題" name="title" readOnly defaultValue="11/10（月）2:00〜3:00 メンテナンス" />
            <TextArea
              label="本文"
              name="body"
              rows={6}
              readOnly
              defaultValue={
                "データベースの入れ替えのため、11/10（月）2:00〜3:00 の間 Kaname を使えません。\n・実行中の分身の仕事は、始まる前に区切りまで進めて止めます\n・この間に承認したものは「実行待ち」になり、終わってから動きます"
              }
            />
            <TextField label="メンテの時間" name="when" readOnly defaultValue="11/10 2:00 〜 3:00" />
            <Select
              label="影響する部分"
              name="impact"
              defaultValue="all"
              options={[{ value: "all", label: "画面・分身の実行・PC とのつながり" }]}
            />
            <fieldset className="k-op-fieldset">
              <legend>誰に</legend>
              <RadioChoice name="to" value="all" checked title="全部のワークスペース" />
              <RadioChoice name="to" value="plan" title="プランで選ぶ" />
              <RadioChoice name="to" value="pick" title="ワークスペースを選ぶ" />
            </fieldset>
            <fieldset className="k-op-fieldset">
              <legend>出す場所</legend>
              <div className="k-op-checks" data-wide>
                {[
                  "お知らせの一覧",
                  "上の帯（3 日前から・閉じられる）",
                  "メンテ中はメンテナンス中の画面・ログインの画面にも",
                  "各ワークスペースの管理者にメールでも届ける（メンテのとき）",
                ].map((t) => (
                  <label key={t} className="k-op-choice">
                    <input type="checkbox" defaultChecked />
                    <span className="k-op-choice-text">
                      <b>{t}</b>
                    </span>
                  </label>
                ))}
              </div>
            </fieldset>
            <fieldset className="k-op-fieldset">
              <legend>いつ出すか</legend>
              <RadioChoice name="at" value="now" title="すぐ" />
              <RadioChoice name="at" value="date" checked title="日を決める" desc="11/03 10:00" />
            </fieldset>
          </div>
          <div className="k-op-form">
            <b>顧客にはこう見える</b>
            <div className="k-oq-preview">
              <span>上の帯</span>
              <Band
                tone="wait"
                title="11/10（月）2:00〜3:00 メンテナンス"
                sub="データベースの入れ替えのため、11/10（月）2:00〜3:00 の間 Kaname を使えません。…"
                acts={
                  <Button size="sm" variant="outlined">
                    詳しく
                  </Button>
                }
              />
            </div>
            <div className="k-oq-preview">
              <span>困ったとき・お知らせ の一覧</span>
              <b>メンテ ・ 11/10（月）2:00〜3:00 メンテナンス</b>
            </div>
            <Note>メンテ中の画面は「はじめて・空・失敗」のメンテナンス中 を見る</Note>
          </div>
        </div>
      </div>
    </PageBody>
  );
}

const STEPS = ["調べている", "原因が分かった", "様子を見ている", "直った"] as const;

/** 1 件（障害）：状態 4 つ・続報を足す・影響する部分・出している場所 */
export function NoticePage() {
  return (
    <PageBody labelledBy="oq-notice-title">
      <PageHeader
        id="oq-notice-title"
        title="分身の実行が遅れています"
        sub="障害 ・ 全部のワークスペース ・ 11/02 09:40〜"
        actions={
          <>
            <Button variant="outlined">書き直す</Button>
            <Button>直ったにする</Button>
          </>
        }
      />
      <div className="k-op-body">
        <ol className="k-oq-steps" aria-label="状態">
          {STEPS.map((s, i) => (
            <li key={s} {...(i === 1 ? { "aria-current": "step" as const } : {})}>
              {i + 1} {s}
            </li>
          ))}
        </ol>
        <Card title="状態を足す">
          <div className="k-op-form">
            <Select
              label="状態"
              name="step"
              defaultValue="watch"
              options={[
                { value: "cause", label: "原因が分かった" },
                { value: "watch", label: "様子を見ている" },
                { value: "fixed", label: "直った" },
              ]}
            />
            <TextArea
              label="続報"
              name="body"
              rows={3}
              readOnly
              defaultValue="送る順番の仕組みを入れ替えました。遅れていた実行は順に動いています。様子を見ています。"
            />
            <div className="k-oq-end">
              <Button>足して出す</Button>
            </div>
          </div>
        </Card>
        <Card title="これまで">
          <Feed
            label="続報の記録"
            items={[
              {
                at: "11/02 10:20",
                who: "高本",
                text: "原因が分かった",
                detail: "送る順番の仕組みが詰まっていました。入れ替えています。データは消えていません。",
              },
              {
                at: "11/02 09:40",
                who: "高本",
                text: "調べている",
                detail: "分身の実行が始まるまでに時間がかかっています。調べています。",
              },
            ]}
          />
        </Card>
        <Card title="影響する部分">
          <Facts
            rows={[
              [
                "画面",
                <StatusBadge key="a" tone="success">
                  ふつう
                </StatusBadge>,
              ],
              [
                "分身の実行",
                <StatusBadge key="b" tone="warning">
                  遅れている
                </StatusBadge>,
              ],
              [
                "PC とのつながり",
                <StatusBadge key="c" tone="success">
                  ふつう
                </StatusBadge>,
              ],
              ["出している場所", "お知らせの一覧 ・ 上の帯（直ったら 1 日で消える）・ 困ったとき・お知らせ の稼働状況"],
            ]}
          />
        </Card>
      </div>
    </PageBody>
  );
}

/** お知らせを出す確かめ：届く数・メンテはメールも */
export function NoticePublishConfirm({ onClose, onConfirm }: { onClose?: () => void; onConfirm?: () => void }) {
  return (
    <Confirm
      open
      onOpenChange={(o) => !o && onClose?.()}
      onConfirm={() => onConfirm?.()}
      tone="primary"
      confirmLabel="出す"
      title="このお知らせを出す"
      description="11/10（月）2:00〜3:00 メンテナンス。出すと、全部のワークスペースの人に届きます"
    >
      <Bullets
        label="出すと起きること"
        items={[
          "48 か所・延べ 312 人の「困ったとき・お知らせ」に出る",
          "11/07 から、画面の上の帯にも出る（閉じられる）",
          "メンテの間は、メンテナンス中の画面になる",
          "メンテなので、48 か所の管理者にメールも届く（使えなくなるため）",
        ]}
      />
      <Note>出したあとも、続報や書き直しはできます。出したことは運営の記録に残ります</Note>
    </Confirm>
  );
}
