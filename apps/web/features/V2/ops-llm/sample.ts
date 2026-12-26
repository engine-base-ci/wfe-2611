// 運営：AI の経路と使用量の仮の値（K-2012）。つじつま：許可 2 社の使用量の和＝提供者 3 社のトークン相当の和（いつも 62+88=150 万・従量 62+131=193 万）。従量は 1 万あたり 300 円
import type { CostRow, OpsLlmViewProps, PermitRow } from "./views";

const ENGINE_BASE: PermitRow = {
  id: "engine-base",
  company: "株式会社ENGINE BASE",
  plan: "チーム",
  route: "本人の PC",
  routeClosed: "運営のキー",
  status: "allowed",
  since: "12/1",
  usage: { used: 62, limit: 100, text: "62 / 100 万" },
};
const SUMIRE: PermitRow = {
  id: "sumire",
  company: "スミレ食品",
  plan: "チーム",
  route: "本人の PC",
  routeClosed: "運営のキー",
  status: "allowed",
  since: "11/4",
  usage: { used: 88, limit: 100, text: "88 / 100 万" },
};
const MINATO: PermitRow = {
  id: "minato",
  company: "合同会社ミナト企画",
  plan: "ビジネス",
  route: "自分のキー（Anthropic）",
  routeClosed: "自分のキー（Anthropic）",
  status: "unneeded",
  usage: null,
};
const COST_ENGINE_BASE: CostRow = {
  id: "engine-base",
  company: "株式会社ENGINE BASE",
  usage: { used: 62, limit: 100, text: "62 万 / 100 万" },
  over: "0",
  metered: null,
};

const YAMADA: PermitRow = {
  id: "yamada",
  company: "山田設計",
  plan: "無料",
  route: "本人の PC",
  routeClosed: "待つ",
  status: "requested",
  usage: null,
};

export const OPS_LLM: OpsLlmViewProps = {
  permits: [ENGINE_BASE, SUMIRE, MINATO, YAMADA],
  usage: [
    { provider: "Anthropic", companies: 2, tokens: "112", cost: "33,600 円" },
    { provider: "OpenAI", companies: 1, tokens: "28", cost: "7,000 円" },
    { provider: "Google", companies: 1, tokens: "10", cost: "2,000 円" },
  ],
  costs: [
    COST_ENGINE_BASE,
    {
      id: "sumire",
      company: "スミレ食品",
      usage: { used: 88, limit: 100, text: "88 万 / 100 万" },
      over: "0",
      metered: null,
    },
  ],
  metered: [],
};

/** スミレ食品が上限に届き、従量で続けている */
export const OPS_LLM_METERED: OpsLlmViewProps = {
  permits: [ENGINE_BASE, { ...SUMIRE, usage: { used: 131, limit: 100, text: "131 / 100 万" } }, MINATO, YAMADA],
  usage: [
    { provider: "Anthropic", companies: 2, tokens: "148", cost: "44,400 円" },
    { provider: "OpenAI", companies: 1, tokens: "33", cost: "8,300 円" },
    { provider: "Google", companies: 1, tokens: "12", cost: "2,400 円" },
  ],
  costs: [
    COST_ENGINE_BASE,
    {
      id: "sumire",
      company: "スミレ食品",
      usage: { used: 131, limit: 100, text: "131 万 / 100 万" },
      over: "31 万",
      metered: "従量 9,300 円・1/1 の請求書へ",
    },
  ],
  metered: [{ companyId: "sumire", company: "スミレ食品", toldBy: "佐藤AI" }],
};

export const OPS_LLM_EMPTY: OpsLlmViewProps = { permits: [], usage: [], costs: [], metered: [] };
