// テスト仕様の型・字・① 機械の判定の型と設定値の欄の表（段 5・K-450 の下絵）。見た目を持たない（views.tsx・spec-fields.tsx・lint-views.tsx が読む）。
//   設定値の欄は型ごとに違う（口の葉 K-434 の表と同じ・11_tickets/K-450.md「型ごとの設定値の欄」）。調べる対象は全部の型で要る。
export type SpecKind = "machine" | "ai" | "human";

export const SPEC_KIND_LABEL: Record<SpecKind, string> = {
  machine: "① 機械",
  ai: "② AI",
  human: "③ 人",
};
/** 種類の説明（キャンバス TdCheck） */
export const SPEC_KIND_HELP =
  "① 機械：決まった調べ方で白黒つく ・ ② AI：別のセッションが根拠つきで判定 ・ ③ 人：人が見て決める";
/** ② ③ の判定のしかた（キャンバスの字） */
export const SPEC_JUDGE_AI = "別のセッションで 2 回判定・引用つき";
export const SPEC_JUDGE_HUMAN = "承認する人がチェック";

/** 判定の型の 1 つ（口の meta.judge_types の形） */
export interface JudgeTypeOption {
  key: string;
  label: string;
}

/** ① 機械の判定の型（8 つ・口の meta.judge_types と同じ言い方・同じ順） */
export const SPEC_JUDGE_TYPES: readonly JudgeTypeOption[] = [
  { key: "required_field", label: "必須の欄" },
  { key: "number_calc", label: "数値の一致と計算" },
  { key: "date_range", label: "日付の前後と範囲" },
  { key: "registry_match", label: "登録値との照合" },
  { key: "word_list", label: "禁止語と必須語" },
  { key: "format", label: "形式" },
  { key: "size", label: "文字数と添付" },
  { key: "compare", label: "他の成果物や前回との一致" },
];

/** 設定値の欄 1 つ（鍵 → 口へ送る params の鍵） */
export interface ParamField {
  key: string;
  label: string;
  /** text＝文字・date＝日付（YYYY-MM-DD）・number＝整数・choice＝選ぶ */
  kind: "text" | "date" | "number" | "choice";
  placeholder?: string;
  options?: readonly { value: string; label: string }[];
  /** 「どちらか 1 つは要る」の組の名前（同じ組の欄の先頭に説明を出す） */
  anyOf?: string;
}

const TARGET: ParamField = { key: "target", label: "調べる対象", kind: "text", placeholder: "例：EG-097 の月額" };
const EITHER = "どちらか 1 つは入れてください";

/** 型の key → その型の設定値の欄（先頭は調べる対象）。口の葉と同じ表の 1 か所 */
export const PARAM_FIELDS: Readonly<Record<string, readonly ParamField[]>> = {
  required_field: [TARGET],
  number_calc: [TARGET, { key: "expected", label: "期待する値", kind: "text" }],
  date_range: [
    TARGET,
    { key: "after", label: "この日より後", kind: "date", anyOf: EITHER },
    { key: "before", label: "この日より前", kind: "date", anyOf: EITHER },
  ],
  registry_match: [TARGET, { key: "registry", label: "登録値の名前", kind: "text" }],
  word_list: [
    TARGET,
    {
      key: "forbidden",
      label: "使ってはいけない語",
      kind: "text",
      placeholder: "読点（、）かカンマで区切る",
      anyOf: EITHER,
    },
    {
      key: "required",
      label: "必ず入れる語",
      kind: "text",
      placeholder: "読点（、）かカンマで区切る",
      anyOf: EITHER,
    },
  ],
  format: [TARGET, { key: "format", label: "形式", kind: "text" }],
  size: [
    TARGET,
    { key: "max_chars", label: "最大の文字数", kind: "number", anyOf: EITHER },
    { key: "max_files", label: "最大の添付数", kind: "number", anyOf: EITHER },
  ],
  compare: [
    TARGET,
    {
      key: "against",
      label: "比べる相手",
      kind: "choice",
      options: [
        { value: "previous", label: "前回" },
        { value: "artifact", label: "他の成果物" },
      ],
    },
  ],
};

export interface SpecRow {
  id: string;
  title: string;
  kind: SpecKind;
  /** 判定のしかた（表に出す字。① は「型（対象）」・型が無ければ空） */
  judge: string;
  /** 使う（ON） */
  on: boolean;
  /** 使わない理由（OFF のとき） */
  offReason?: string;
}

export interface SpecDraft {
  title: string;
  kind: SpecKind;
  /** ① のときの判定の型の key（空なら決めていない） */
  judgeType: string;
  /** ① のときの設定値（鍵 → 文字。欄は型で変わる） */
  params: Readonly<Record<string, string>>;
}
export interface SpecDraftErrors {
  title?: string;
  judgeType?: string;
  /** 設定値の欄ごとの理由（鍵 → 文） */
  params?: Readonly<Record<string, string>>;
}
