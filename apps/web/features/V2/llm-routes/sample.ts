// AI の経路 /settings/llm の仮の値（K-2009）。顧客は ENGINE BASE・本人は 高本 聖斗。
import type { LlmRoutesViewProps } from "./views";

export const LLM_ROUTES: LlmRoutesViewProps = {
  aiName: "高本AI",
  defaults: [
    {
      value: "bridge",
      label: "Bridge（あなたの PC で、あなたの契約）",
      note: "既定。PC が開いている間に動きます。費用は Kaname の請求に乗りません。",
    },
    {
      value: "own-key",
      label: "自分の API キー（Anthropic・OpenAI・Google）",
      note: "PC が閉じていても動きます。費用は提供者から直接あなたへ請求されます。",
    },
    {
      value: "managed",
      label: "運営マネージド",
      note: "運営のキーで動きます。プランの上限まで含み、超えた分は同じ請求書に従量で乗ります。運営の許可が要ります（今：許可あり）。",
    },
  ],
  defaultValue: "bridge",
  offline: [
    {
      value: "wait",
      label: "待つ（PC が開いたら順に片づける）",
      note: "外に出るものは止まったままです。",
    },
    {
      value: "own-key",
      label: "自分の API キーで動かす",
      note: "Kaname のサーバーで動きます。承認が要るものは承認待ちで止まります。",
    },
    {
      value: "managed",
      label: "運営マネージドで動かす",
      note: "上限に近づくと 高本AI が先に言います。",
    },
  ],
  offlineValue: "wait",
  providers: ["Anthropic", "OpenAI", "Google"],
  keys: [
    { provider: "Anthropic", state: "有効", since: "12/16", checked: "12/16 10:02" },
    { provider: "OpenAI", state: "未登録" },
    { provider: "Google", state: "未登録" },
  ],
  capabilities: [
    { name: "会話・記憶・台帳の読み書き", available: true },
    { name: "ブラウザ操作（Bridge）", available: true },
    { name: "ファイルの読み書き（Bridge）", available: true },
    { name: "承認つきの外部送信", available: true },
    { name: "覚えた操作の再生", available: true },
    { name: "画像の読み取り", available: false },
  ],
  usage: [
    { label: "運営マネージド", text: "62 万 / 100 万トークン", meter: { value: 62, max: 100 } },
    { label: "自分のキー Anthropic（参考・上限なし）", text: "18 万トークン" },
  ],
  forecast: "運営マネージドが 62% です。このペースなら 1/7 に上限に届きます。超えた分は同じ請求書に従量で乗ります。",
};

export const LLM_ROUTES_KEY: LlmRoutesViewProps = { ...LLM_ROUTES, keyDialogFor: "Anthropic" };

export const LLM_ROUTES_ALERT: LlmRoutesViewProps = {
  ...LLM_ROUTES,
  keys: [
    { provider: "Anthropic", state: "無効", since: "12/16", checked: "12/26 08:40" },
    { provider: "OpenAI", state: "未登録" },
    { provider: "Google", state: "未登録" },
  ],
  usage: [
    {
      label: "運営マネージド",
      text: "100 万 / 100 万トークン",
      meter: { value: 100, max: 100, tone: "danger" },
    },
    { label: "自分のキー Anthropic（参考・上限なし）", text: "18 万トークン" },
  ],
  forecast: "運営マネージドが今月の上限に届きました。続けるか、Bridge に戻すかを選んでください。",
  alerts: [
    {
      title: "API キーが無効です",
      body: "Anthropic のキーが無効です（提供者が受け付けませんでした）。新しいキーを預けるか、経路を Bridge か運営マネージドに戻してください。動いていた仕事は止めてあります。",
      acts: ["新しいキーを預ける", "Bridge に戻す"],
    },
    {
      title: "運営マネージドが今月の上限に届きました",
      body: "今月の上限（100 万トークン）に届きました。超えた分は従量で同じ請求書に乗ります。止めるなら経路を Bridge に戻してください。",
      acts: ["従量で続ける", "Bridge に戻す"],
    },
  ],
};

export const LLM_ROUTES_STOPPED: LlmRoutesViewProps = {
  ...LLM_ROUTES,
  stoppedHref: "/automations/hacchu-navi/repair",
};
