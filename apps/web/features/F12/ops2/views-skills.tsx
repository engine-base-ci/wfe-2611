"use client";
// 配るもの › ひな形・操作／会社の側のひな形の新しい版（段 13・領域 ops2・キャンバス OpTemplates・OpTypes）。値を受け取って描くだけ。
//   ひな形の中身は 種別（名前・色・本文のひな形）・状態・項目（勧め・代表にまだ聞いている）。業務の型は描かない（段 10 の決め）
import { Fingerprint, Plus } from "lucide-react";
import { Band, Button, Confirm, PageBody, PageHeader } from "@/components/k";
import { Bullets, Card, Note, RadioChoice, StatusBadge } from "@/features/F12/ops/ops-parts";
import { SkillsNav } from "./views-plans";
import "@/features/F12/ops/ops.css";
import "./ops2.css";
import { RespTable, type RespColumn } from "@/features/F12/shared/resp-table";

interface TemplateRow {
  id: string;
  name: string;
  body: string;
  ver: string;
  using: string;
  took: string;
  last: string;
}
const TEMPLATES: readonly TemplateRow[] = [
  {
    id: "kind",
    name: "種別",
    body: "タスク・QA・課題・会議 の名前・色・本文のひな形",
    ver: "v3",
    using: "48",
    took: "31 ／ 46",
    last: "10/20",
  },
  {
    id: "state",
    name: "状態",
    body: "未着手・作業中・確認中・承認待ち・実行中・完了",
    ver: "v2",
    using: "48",
    took: "48 ／ 48",
    last: "09/15",
  },
  {
    id: "field",
    name: "項目",
    body: "チケットの欄の並び・必須。種別ごとに持つ",
    ver: "v1",
    using: "48",
    took: "—",
    last: "09/01",
  },
];
const COLS: RespColumn<TemplateRow>[] = [
  {
    key: "name",
    header: "ひな形",
    cell: (r) => (
      <span className="k-op-name">
        <b>{r.name}</b>
        <span>{r.body}</span>
      </span>
    ),
  },
  { key: "ver", header: "版", cell: (r) => r.ver },
  { key: "using", header: "使い始めたワークスペース", num: true, cell: (r) => r.using },
  { key: "took", header: "新しい版を取り込んだ", num: true, cell: (r) => r.took },
  { key: "last", header: "最後に出した日", cell: (r) => r.last },
  {
    key: "act",
    header: <span className="sr-only">操作</span>,
    card: "action",
    cell: (r) => (
      <Button size="sm" variant="outlined" aria-label={`${r.name} の新しい版を出す`}>
        新しい版
      </Button>
    ),
  },
];

/** ひな形：中身は 種別・状態・項目。版・使っている会社の数・新しい版を取り込んだ数 */
export function TemplatesPage() {
  return (
    <PageBody labelledBy="oq-templates-title">
      <PageHeader
        id="oq-templates-title"
        title="ひな形"
        sub="新しいワークスペースが最初に使う形。取り込んだら各ワークスペースで独立して直せる"
        actions={
          <Button icon={<Plus size={14} />} aria-disabled="true" tabIndex={-1} title="まだ使えません">
            ひな形を足す
          </Button>
        }
      />
      <div className="k-op-body">
        <SkillsNav on="templates" />
        <RespTable caption="ひな形の一覧" columns={COLS} rows={[...TEMPLATES]} rowKey={(r) => r.id} />
        <Card title="新しい版を出すと">
          <ol className="k-oq-numbered">
            <li>新しく始めるワークスペースはすぐ新しい版で始まる</li>
            <li>
              もう使っているワークスペースには「新しい版があります」とお知らせが届き、管理者が差分を見て取り込むか選ぶ
            </li>
            <li>取り込まなければ今のまま。各ワークスペースが直したところは消さない</li>
          </ol>
          <Note>運営が業界ごとに作り込むことはしない。版を出す前に本人確認を取り直す</Note>
        </Card>
      </div>
    </PageBody>
  );
}

/** ひな形の新しい版を出す確かめ（会社に知らせる） */
export function TemplateReleaseConfirm({ onClose, onConfirm }: { onClose?: () => void; onConfirm?: () => void }) {
  return (
    <Confirm
      open
      onOpenChange={(o) => !o && onClose?.()}
      onConfirm={() => onConfirm?.()}
      tone="primary"
      confirmLabel="本人確認をして出す"
      title="ひな形「種別」の新しい版（v4）を出す"
      description="使っているワークスペース 48 か所のうち、まだ v3 の 46 か所にお知らせが届きます"
    >
      <div className="k-op-form">
        <Bullets
          label="出すと起きること"
          items={[
            "新しく始めるワークスペースは、すぐ v4 で始まる",
            "使っているワークスペースの管理者に「新しい版があります」とお知らせが出る。差分を見て、取り込むかを選ぶ",
            "取り込まなければ今のまま。各ワークスペースが直したところは消さない",
          ]}
        />
        <Note>
          <Fingerprint size={14} aria-hidden="true" />{" "}
          出す前に本人確認を取り直します（パスキー）。出した人・時刻・版は運営の記録に残ります
        </Note>
      </div>
    </Confirm>
  );
}

/** 操作：読むだけ（ブラウザで操作する v1.4）。上げる・直すは後のフェーズ（押せない形で出す） */
export function OperationsPage() {
  return (
    <PageBody labelledBy="oq-operations-title">
      <PageHeader
        id="oq-operations-title"
        title="操作"
        sub="全社向け。顧客には欄と説明だけが見え、中の作りは見えない"
        actions={
          <Button icon={<Plus size={14} />} aria-disabled="true" tabIndex={-1} title="まだ使えません">
            操作を上げる
          </Button>
        }
      />
      <div className="k-op-body">
        <SkillsNav on="ops" />
        <Card title="ブラウザで操作する" aside="v1.4 ・ 読むだけ">
          <p>汎用の操作 1 つ。初めてのサイトも動かし、うまくいったら動かし方を記録して次から使う</p>
          <div className="k-op-inline">
            <StatusBadge tone="success">検査 通った</StatusBadge>
            <Button size="sm" variant="outlined">
              版を見る
            </Button>
          </div>
        </Card>
        <Note>いまは読むだけです。操作を上げる・版を出す・直すは、後のフェーズで使えるようになります</Note>
      </div>
    </PageBody>
  );
}

interface DiffRow {
  id: string;
  kind: "足す" | "変える";
  target: string;
  detail: string;
}
const DIFFS: readonly DiffRow[] = [
  { id: "d1", kind: "足す", target: "種別「会議」", detail: "欄「議事録のリンク」を足す（必須ではありません）" },
  { id: "d2", kind: "足す", target: "種別「課題」", detail: "色「橙」を足す" },
  { id: "d3", kind: "足す", target: "本文のひな形「QA」", detail: "「再現の手順」の見出しを足す" },
];
const DIFF_COLS: RespColumn<DiffRow>[] = [
  { key: "kind", header: "", cell: (r) => <StatusBadge tone="success">{r.kind}</StatusBadge> },
  { key: "target", header: "どこ", cell: (r) => r.target },
  { key: "detail", header: "中身", cell: (r) => r.detail },
];

/** 会社の側（ワークスペースの管理 › 設定）：ひな形の新しい版が届いた。差分を見て取り込む（足すだけ・勧め） */
export function TemplateUpdatePage() {
  return (
    <PageBody labelledBy="oq-template-update-title">
      <PageHeader
        id="oq-template-update-title"
        title="ひな形の新しい版が届きました"
        sub="種別 v3 → v4 ・ 出した日 10/20 ・ Kaname 運営より"
        actions={
          <>
            <Button variant="outlined">今のままにする</Button>
            <Button>足すだけ取り込む</Button>
          </>
        }
      />
      <div className="k-op-body">
        <Band
          tone="info"
          title="取り込んでも、いまの設定は消えません"
          sub="新しい版にあって自分の設定に無いものを足します。直したところはそのまま残ります"
        />
        <RespTable caption="新しい版の差分" columns={DIFF_COLS} rows={[...DIFFS]} rowKey={(r) => r.id} />
        <fieldset className="k-op-fieldset">
          <legend>どうしますか</legend>
          <RadioChoice
            name="take"
            value="add"
            checked
            title="足すだけ取り込む"
            desc="上の 3 つを足します。自分で直した種別・色・本文はそのまま"
          />
          <RadioChoice
            name="take"
            value="skip"
            title="今のままにする"
            desc="あとからまた取り込めます。お知らせは設定に残ります"
          />
        </fieldset>
        <Note>取り込めるのはワークスペースの管理者だけです。取り込んだ人と日時は記録に残ります</Note>
      </div>
    </PageBody>
  );
}
