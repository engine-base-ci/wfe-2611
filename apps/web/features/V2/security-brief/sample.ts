// この製品でできること・できないこと（K-2010）の仮の値。顧客は ENGINE BASE・見ている人は 高本 聖斗（R2）。
//   版と日付は開示資料（features/V2/disclosure/sample.ts）と合わせる：第 7 版・2026/12/16
import type { SecurityBriefViewProps } from "./views";

export const SECURITY_BRIEF: SecurityBriefViewProps = {
  lead: "情シス・コンプラの方へ。Bridge（あなたの PC で動く実行器）ができることを全部並べます。ここに無いことはできません。最終更新 2026/12/16 ・ 第 7 版",
  promises: [
    "全操作に証跡",
    "資格情報は AI に渡らない",
    "データの所在は日本（選べる）",
    "学習に使わない",
    "いつでも持ち出せる",
  ],
  cans: [
    {
      key: "browser",
      title: "あなたのブラウザを操作する",
      note: "あなたの PC・あなたのログイン済みのセッションで。画面の中身は Kaname に送らない",
      evidence: "証跡 ・ 操作ごと",
    },
    {
      key: "credential",
      title: "資格情報を入力する",
      note: "預かり先の番号から実行器が入力する。AI には値が渡らない",
      evidence: "証跡 ・ 使った時刻",
    },
    {
      key: "network",
      title: "外部サービスと通信する",
      note: "必ず 1 本の出口を通る。サービス台帳で可否を決める。規約で禁じるサービスは通らない",
      evidence: "証跡 ・ 宛先",
    },
    {
      key: "files",
      title: "ファイルを読む・書く",
      note: "あなたが指定したフォルダだけ",
      evidence: "証跡 ・ パス",
    },
    {
      key: "sleep",
      title: "PC が閉じたら止まる",
      note: "起きたときに、溜まった分を順に片づける",
      evidence: "状態 ・ 接続",
    },
  ],
  cannots: [
    {
      key: "captcha",
      title: "CAPTCHA を突破する",
      note: "出たら止めて人に渡す。突破するとお客様のアカウントが凍結される",
      evidence: "止まった記録",
    },
    {
      key: "bank",
      title: "銀行をブラウザで触る",
      note: "会計ソフトの正規の連携（API）経由だけ",
      evidence: "サービス台帳",
    },
    {
      key: "terms",
      title: "規約で自動操作を禁じるサービスを操作する",
      note: "サービス台帳で決め、通さない",
      evidence: "サービス台帳",
    },
    {
      key: "secret",
      title: "資格情報を AI に渡す",
      note: "AI が見るのは預かり先の番号だけ",
      evidence: "設計 ・ 預かり先",
    },
    {
      key: "outbound",
      title: "承認なしに外に出す",
      note: "メール・請求書・投稿・台帳の外部更新は、人が押してから",
      evidence: "承認の記録",
    },
  ],
  places: [
    {
      key: "pc",
      title: "あなたの PC",
      points: [
        "ブラウザ（あなたのセッション）",
        "Bridge（実行器）",
        "本人が契約している AI の公式の道具が AI を動かす",
      ],
    },
    {
      key: "kaname",
      title: "Kaname（所在：日本）",
      points: [
        "会社モデル・台帳・タスク・証跡",
        "資格情報は暗号化して預かる（値は AI に渡さない）",
        "学習には使わない",
      ],
    },
    {
      key: "model",
      title: "AI モデル（本人の契約）",
      points: ["既定は Bridge 経由だけ", "自分のキー・運営のキーの経路は、会社が選んだときだけ"],
    },
  ],
  hops: [
    { key: "pc-kaname", sends: "台帳の中身・タスク・証跡", holds: "画面の中身・資格情報の値は送らない" },
    { key: "kaname-model", sends: "仕事に必要な分だけ", holds: "資格情報・画面は送らない" },
  ],
  rows: [
    {
      key: "ledger",
      data: "台帳の中身",
      server: { kind: "yes", text: "送る（あなたが選んだ所在）" },
      model: { kind: "partial", text: "仕事に必要な分だけ" },
      reason: "承認・タスク・目標の集計に要る",
    },
    {
      key: "credential",
      data: "資格情報",
      server: { kind: "partial", text: "暗号化して預かる" },
      model: { kind: "no", text: "送らない" },
      reason: "AI には預かり先の番号だけ",
    },
    {
      key: "screen",
      data: "ブラウザの画面",
      server: { kind: "no", text: "送らない" },
      model: { kind: "no", text: "送らない" },
      reason: "Bridge があなたの PC の中で読む",
    },
    {
      key: "chat",
      data: "会話（自分のAI）",
      server: { kind: "yes", text: "送る" },
      model: { kind: "yes", text: "送る" },
      reason: "記憶に落とすため。学習には使わない",
    },
    {
      key: "audit",
      data: "証跡（誰が・いつ・何を）",
      server: { kind: "yes", text: "送る" },
      model: { kind: "no", text: "送らない" },
      reason: "管理者が書き出せる",
    },
  ],
  footnote:
    "学習には使わせません。データの所在（リージョン）はあなたが選びます。退会時の残留物はゼロです（30 日で完全に消します）。",
  ai: {
    name: "高本AI",
    text: "情シスから「何を送っているか」と聞かれたら、この頁をそのまま渡してください。全操作の証跡も管理者が書き出せます。",
  },
  auditHref: "/audit",
  exportHref: "/export",
  disclosureHref: "/security/disclosure",
};
