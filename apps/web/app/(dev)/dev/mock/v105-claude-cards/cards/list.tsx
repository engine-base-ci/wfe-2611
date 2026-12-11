// v1.0.5 下絵 v105-claude-cards（係 cd1）：Claude の会話の中のカード「一覧」（範囲 T10）。
//   purpose：会話の中で、自分に関係するチケットの今を見渡し、確かめたい 1 本を選ぶ（深い所は Kaname で開く）。
//   本番の部品（components/k の Button・Badge・Table・SkelBar）と共通の形（../frame）で組む。色・字・角は Claude の CSS 変数だけ（frame.css が向け直す）。
//   カードの中に Kaname の印・ロゴは描かない。会話の中の形：行は 5 本まで・1 行の値は 4 つ（番号と題名・状態・担当・期限）・下の操作 2 つ。
//   条件を変えるのは会話で頼む（カードに絞りの欄やメニューを置かない）。全画面の形（web・デスクトップ）だけ見えるボタンで絞る。
import { Badge, Button, Table, type BadgeTone } from "@/components/k";
import { Acts, Card, CardHead, CardSkel, CardState, type Act } from "../frame";
import { LIST_MOCKS } from "./list.mocks";

export interface TicketRow {
  no: string;
  title: string;
  stage: Stage;
  who: string;
  due: string;
  late?: boolean;
}
export type Stage = "未着手" | "作業中" | "確認中" | "承認待ち" | "実行中" | "完了";

/** Claude のカードの状態の札の色（Claude の意味の色に向く：progress＝info・ai＝secondary の面）。本番のカードの stageTone（apps/mcp-ui/cards/list/model.ts）と同じ組。
 *  Kaname の画面の色の段（components/k/tone.ts の STAGE_TONE）とは別の物（カードは Claude の色で描く）*/
export const CARD_STAGE_TONE: Record<Stage, BadgeTone> = {
  未着手: "neutral",
  作業中: "progress",
  確認中: "ai",
  承認待ち: "warning",
  実行中: "progress",
  完了: "success",
};

// 見本の値（前の下絵 v105-claude-list の data.js と同じ顔ぶれ・物語の今日は 11/02）。本物のデータにはつながない
const MINE: readonly TicketRow[] = [
  {
    no: "EG-128",
    title: "セイコー様へ 11月分の請求書を送る",
    stage: "承認待ち",
    who: "高本",
    due: "11/01",
    late: true,
  },
  { no: "JD-198", title: "京蟻 管理画面の表示崩れ（Safari）", stage: "作業中", who: "高本", due: "10/31", late: true },
  { no: "EG-119", title: "問い合わせ（山田様）に一次返信する", stage: "作業中", who: "高本", due: "11/04" },
  { no: "JD-201", title: "京蟻 予約の確認メールの文面を直す", stage: "確認中", who: "高本", due: "11/06" },
  { no: "KR-044", title: "10月分の経費を締める", stage: "未着手", who: "高本", due: "11/10" },
  { no: "EG-131", title: "展示会の出展の申し込み", stage: "未着手", who: "高本", due: "11/15" },
  { no: "JD-205", title: "京蟻 2 月の改修の見積もり", stage: "未着手", who: "高本", due: "11/20" },
];

const OPEN: Act = { label: "Kaname で開く", variant: "primary", external: true };
const FULL: Act = { label: "全画面で見る", variant: "outlined", wideOnly: true };

function Rows({ rows, picked }: { rows: readonly TicketRow[]; picked?: string }) {
  return (
    <ul className="ccc-rows" aria-label="チケット（選ぶと会話で確かめる）">
      {rows.map((r) => (
        <li key={r.no} className="ccc-row" data-picked={r.no === picked ? "" : undefined}>
          <button type="button" className="ccc-row-btn" aria-label={`${r.no} ${r.title} を会話で確かめる`}>
            <span className="ccc-row-title">
              <span className="ccc-cap">{r.no}</span>
              <b>{r.title}</b>
            </span>
            <span className="ccc-row-meta">
              <Badge tone={CARD_STAGE_TONE[r.stage]}>{r.stage}</Badge>
              <span className="ccc-row-who">{r.who}</span>
              <span className="ccc-row-due" data-late={r.late ? "" : undefined}>
                {r.late ? `${r.due} 期限切れ` : `${r.due} まで`}
              </span>
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}

const HEAD = <CardHead title="自分が担当のチケット" sub="終わっていない物 ・ 営業・受託開発・経理" />;
// 口（list_tickets）は総数を返さない：「<見せる数> 件を表示・ほかにもあります」（決め P33・K-1519 の件数の字）
const COUNT = `5 件を表示・ほかにもあります ・ 期限切れ 2 件`;

function Inline({ id }: { id: string }) {
  switch (id) {
    case "list-picked":
      return (
        <Card state={id}>
          {HEAD}
          <Rows rows={MINE.slice(0, 5)} picked="EG-119" />
          <Acts acts={[FULL, OPEN]} note={COUNT} sent="「EG-119 を確かめて」を会話に送りました" />
        </Card>
      );
    case "list-loading":
      return (
        <Card state={id}>
          {HEAD}
          <CardSkel
            rows={[
              ["wide", "chip", "chip"],
              ["half", "chip", "chip"],
              ["wide", "chip", "chip"],
              ["half", "chip", "chip"],
              ["wide", "chip", "chip"],
            ]}
          />
        </Card>
      );
    case "list-empty":
      return (
        <Card state={id}>
          {HEAD}
          <CardState title="チケットはまだありません">
            会話で「チケットを作って」と頼むか、Kaname で作れます。
          </CardState>
          <Acts acts={[OPEN]} />
        </Card>
      );
    case "list-nohit":
      return (
        <Card state={id}>
          {/* 0 件ではグループの名前が返らない：頭は headOf の字（決め P33） */}
          <CardHead title="自分が担当のチケット" sub="期限切れ" />
          <CardState title="条件に合うチケットはありません">
            条件を変えるときは、会話でそのまま頼んでください。
          </CardState>
          <Acts acts={[OPEN]} />
        </Card>
      );
    case "list-error":
      return (
        <Card state={id}>
          {HEAD}
          <CardState title="チケットを読み込めませんでした">
            通信が切れたか、Kaname が混み合っています。もう一度読んでください。
          </CardState>
          <Acts acts={[{ label: "もう一度読む", variant: "outlined" }, OPEN]} />
        </Card>
      );
    case "list-plan":
      return (
        <Card state={id}>
          {HEAD}
          <Acts
            acts={[{ ...FULL, off: true }, OPEN]}
            why="このワークスペースのプランでは、Claude からチケットの一覧を見られません。プランは管理者が変えられます。"
          />
        </Card>
      );
    case "list-auth":
      return (
        <Card state={id}>
          {HEAD}
          <CardState title="Kaname へのログインが切れました">ログインし直すと、このまま続けられます。</CardState>
          <Acts acts={[{ label: "Kaname にログインする", variant: "primary", external: true }]} />
        </Card>
      );
    default:
      return (
        <Card state={id}>
          {HEAD}
          <Rows rows={MINE.slice(0, 5)} />
          <Acts acts={[FULL, OPEN]} note={COUNT} />
        </Card>
      );
  }
}

/** 全画面の形：表と見える絞り（自分が担当／グループ全部・状態）。題名を押すと会話で確かめる */
function Full({ id }: { id: string }) {
  return (
    <Card state={id}>
      <CardHead title="チケット" sub="自分が担当 ・ 終わっていない物 7 件" />
      <div className="ccc-filters" role="group" aria-label="絞り">
        <Button variant="outlined" aria-pressed="true">
          自分が担当
        </Button>
        <Button variant="outlined" aria-pressed="false">
          グループ全部
        </Button>
        <Button variant="outlined" aria-pressed="false">
          期限切れ 2
        </Button>
      </div>
      <Table
        caption="自分が担当で終わっていないチケット"
        rowKey={(r) => r.no}
        rows={[...MINE]}
        columns={[
          { key: "no", header: "番号", cell: (r) => r.no },
          {
            key: "title",
            header: "題名",
            cell: (r) => (
              <button type="button" className="ccc-link-btn" aria-label={`${r.no} ${r.title} を会話で確かめる`}>
                {r.title}
              </button>
            ),
          },
          { key: "stage", header: "状態", cell: (r) => <Badge tone={CARD_STAGE_TONE[r.stage]}>{r.stage}</Badge> },
          { key: "who", header: "担当", cell: (r) => r.who },
          {
            key: "due",
            header: "期限",
            cell: (r) => (
              <span className="ccc-row-due" data-late={r.late ? "" : undefined}>
                {r.late ? `${r.due} 期限切れ` : r.due}
              </span>
            ),
          },
        ]}
      />
      <Acts acts={[OPEN]} note="題名を押すと、そのチケットを会話で確かめます。並べ替えや細かい絞りは Kaname で。" />
    </Card>
  );
}

/** mocks.tsx が集める（[id] の頁が行の user・reply・tool・mode で Frame に包む） */
export function ListCard({ id }: { id: string }) {
  const row = LIST_MOCKS.find((m) => m.id === id);
  if (!row) return <p>この状態はありません：{id}</p>;
  return row.mode === "fullscreen" ? <Full id={id} /> : <Inline id={id} />;
}
