// 担当業務 の仮の値（K-2007）。顧客は ENGINE BASE・グループは 営業 EG／受託開発 JD／経理 KR
import type { DutiesViewProps, Duty, DutyDetail, DutyGroup, DutyTest } from "./views";

const NAVI: Duty = {
  id: "d1",
  name: "発注ナビの新着を台帳に入れる",
  when: "毎朝 6:00",
  whenFull: "毎朝 6:00 ・ 100万円以上・Web/アプリ",
  staff: "営業社員",
  scope: "会社",
  outbound: false,
  learned: 1,
  handover: "営業の全員",
};

export const GROUPS: readonly DutyGroup[] = [
  {
    key: "eg",
    name: "営業",
    color: "teal",
    duties: [
      NAVI,
      {
        id: "d2",
        name: "アプローチ文を下書きする",
        when: "新着が入ったら",
        whenFull: "新着が入ったら",
        staff: "営業社員",
        scope: "会社",
        outbound: true,
        learned: 0,
        handover: "営業の全員",
      },
      {
        id: "d3",
        name: "見積の下書きを作る",
        when: "要件が揃ったら",
        whenFull: "要件が揃ったら",
        staff: "営業社員",
        scope: "グループ ・ 営業",
        outbound: true,
        learned: 0,
        handover: "佐藤 花子・田中 美咲",
      },
    ],
  },
  {
    key: "jd",
    name: "受託開発",
    color: "plum",
    duties: [
      {
        id: "d4",
        name: "問い合わせに一次返信する",
        when: "来たら",
        whenFull: "来たら ・ 承認済みのテンプレの範囲 ・ 値段の話はしない",
        staff: "CS社員",
        scope: "会社",
        outbound: false,
        learned: 0,
        handover: "受託開発の全員",
      },
      {
        id: "d5",
        name: "納品先に近況メールを出す",
        when: "納品の 3 か月後",
        whenFull: "納品の 3 か月後 ・ 施策「近況メール」",
        staff: "CS社員",
        scope: "グループ ・ 受託開発",
        outbound: true,
        learned: 0,
        handover: "佐藤 花子",
      },
    ],
  },
  {
    key: "kr",
    name: "経理",
    color: "amber",
    duties: [
      {
        id: "d6",
        name: "納品済みの案件の請求書を作る",
        when: "納品になったら",
        whenFull: "納品になったら ・ 会計ソフトの正規の連携",
        staff: "経理社員",
        scope: "運営配布",
        outbound: true,
        learned: 0,
        handover: "鈴木 一郎",
      },
      {
        id: "d7",
        name: "入金を照合して台帳に書く",
        when: "毎朝 6:30",
        whenFull: "毎朝 6:30 ・ 会計ソフトから読む",
        staff: "経理社員",
        scope: "運営配布",
        outbound: false,
        learned: 0,
        handover: "鈴木 一郎",
      },
    ],
  },
];

const DETAIL: DutyDetail = {
  duty: NAVI,
  groupName: "営業",
  body: "発注ナビの新着を台帳に入れる。合わないものは理由を付けて見送る。",
  scopeOptions: [
    { value: "会社", label: "会社" },
    { value: "グループ ・ 営業", label: "グループ ・ 営業" },
    { value: "個人", label: "個人" },
  ],
  learnedNote: "発注ナビ 新着案件の取り込み ・ 6 手順 ・ 最後に動いたのは 9/10",
  learnedHref: "/automations/navi-new/repair",
  aiName: "高本AI",
  aiText: "条件を変えると、営業社員の次の実行から効きます。この業務は目標「新規リード 60 件／月」につながっています。",
};

const TEST: DutyTest = {
  what: "発注ナビの新着を台帳に入れる（営業社員）",
  change: "条件：100万円以上・Web/アプリ → 80万円以上・Web/アプリ/業務システム",
  promises: [
    "実際のデータは読む（発注ナビの新着 12 件）",
    "台帳への書き込みは仮（本番の台帳には入らない）",
    "メール・投稿・外への更新は一切しない",
    "終わったら「本番だとこうなります」を見せる",
  ],
  ranAt: "9/10 07:02",
  steps: [
    { step: "1 ログイン", result: "できた", tone: "success" },
    { step: "2 新着の一覧", result: "できた ・ 12 件", tone: "success" },
    { step: "3 条件で絞る", result: "できた ・ 5 件", tone: "success" },
    { step: "4 詳細を読む", result: "できた", tone: "success" },
    { step: "5 台帳へ（仮）", result: "5 件 ・ 本番なら案件が 5 件増える", tone: "warning" },
    { step: "6 見送りの理由", result: "できた ・ 7 件", tone: "success" },
  ],
  aiName: "高本AI",
  aiText: "本番だと案件が 5 件増え、うち 2 件は既にある会社です。この条件でよければ「本番で動かす」に切り替えます。",
};

// 1 人で使う会社：グループが無いので、効く範囲は 会社 か 個人
const SOLO_GROUPS: readonly DutyGroup[] = [
  {
    key: "all",
    name: "会社",
    color: "gray",
    duties: [
      { ...NAVI, when: "毎朝 7:00" },
      {
        id: "s2",
        name: "アプローチ文を作る",
        when: "新着ごと",
        whenFull: "新着ごと",
        staff: "営業社員",
        scope: "会社",
        outbound: true,
        learned: 0,
      },
      {
        id: "s3",
        name: "請求書を作る",
        when: "月末・着手金",
        whenFull: "月末・着手金",
        staff: "経理社員",
        scope: "会社",
        outbound: true,
        learned: 0,
      },
      {
        id: "s4",
        name: "入金を照合する",
        when: "毎朝",
        whenFull: "毎朝",
        staff: "経理社員",
        scope: "会社",
        outbound: false,
        learned: 0,
      },
      {
        id: "s5",
        name: "問い合わせに一次返信する",
        when: "来たら",
        whenFull: "来たら",
        staff: "CS社員",
        scope: "個人（あなた）",
        outbound: true,
        learned: 0,
      },
    ],
  },
];

const BASE: DutiesViewProps = {
  summary: "AI社員がやる仕事を決めます。行を選んで、やること・いつ・効く範囲を直します ・ AI社員 3 体 ・ 7 業務",
  groups: GROUPS,
  view: "all",
  detail: DETAIL,
  mview: "list",
  openHref: "?state=open",
  backHref: "?state=default",
};

export const DUTIES_ALL: DutiesViewProps = BASE;
/** スマホ幅：行を押して中身を開いた所 */
export const DUTIES_OPEN: DutiesViewProps = { ...BASE, mview: "detail" };
export const DUTIES_GROUPS: DutiesViewProps = { ...BASE, view: "groups" };
export const DUTIES_SCOPES: DutiesViewProps = { ...BASE, view: "scopes" };
export const DUTIES_TEST: DutiesViewProps = {
  summary: "定義を変えたあと、外に出さずに 1 回動かして確かめます",
  groups: GROUPS,
  view: "all",
  test: TEST,
};
export const DUTIES_SOLO: DutiesViewProps = {
  summary: "AI社員がやる仕事を決めます ・ AI社員 3 体 ・ 5 業務 ・ グループが無いので、効く範囲は 会社 か 個人",
  groups: SOLO_GROUPS,
  view: "all",
  solo: true,
};
export const DUTIES_EMPTY: DutiesViewProps = { summary: "AI社員がやる仕事を決めます", groups: [], view: "all" };
export const DUTIES_STOPPED: DutiesViewProps = { ...BASE, stoppedHref: "/automations/navi-new/repair" };
