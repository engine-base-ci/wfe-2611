"use client";
// 検収を頼む側のチケットの詳細の下絵の枠（キャンバス CuReview・TicketDetail）。本番の詳細と同じクラスで組む（段 7 の下絵と同じ作り方）。
//   値は見本。外枠は Shell。小窓は Shell の外に置く。右のパネルの取引先の所と「先方に見せるもの」は段 12 の部品
import type { ReactNode } from "react";
import { Band, Button, Prose, Shell, Toaster } from "@/components/k";
import { DetailTitle, InertButton } from "@/features/F4/create-ticket/detail-head";
import "@/features/F4/create-ticket/ticket-detail.css";
import type { Theme } from "@/lib/theme";
import "@/features/F11/clients/clients.css";
import "./review.css";

type Ps = "PS0" | "PS2";
const ME = "高本 聖斗";
const TITLE = "セイコー様へ 11月分の請求書を送る";

function Meta({ stage }: { stage: string }) {
  return (
    <div className="k-detail-meta k-f11v-meta">
      <span data-part="kind" className="k-detail-kind" data-tone="primary">
        タスク
      </span>
      <span data-part="number" className="k-detail-number">
        EG-128
      </span>
      <span data-part="created" className="k-detail-created">
        作成 高本 10/30 17:44
      </span>
      <span className="k-detail-meta-side">
        <span data-part="start">
          開始日 <b>10/30</b>
        </span>
        <span data-part="due">
          期限 <b>11/01</b>
        </span>
        <span data-part="stage" className="k-detail-stage" data-stage="awaiting_approval">
          {stage}
        </span>
      </span>
    </div>
  );
}

function Fields({ rows }: { rows: [string, ReactNode][] }) {
  return (
    <dl className="k-detail-fields">
      {rows.map(([k, v]) => (
        <div key={k} className="k-detail-field">
          <dt>{k}</dt>
          <dd>{v}</dd>
        </div>
      ))}
    </dl>
  );
}

/** 成果物の札。「先方に確かめてもらう」を押すと検収を頼む小窓（頼んだあとは押せない字に替わる） */
export function ArtifactBox({ ask }: { ask: "can" | "done" | "locked" }) {
  return (
    <section className="k-section" aria-label="成果物">
      <h2 id="sec-artifact">成果物</h2>
      <div className="k-f11v-artifact">
        <span className="k-f11c-sub-mark" aria-hidden="true">
          P
        </span>
        <span className="k-f11v-artifact-main">
          <b>請求書 No.2026-1101.pdf</b>
          <span className="k-f11c-sub-text">1,716,000 円（税込）・成果物の版 1 ・ データ（項目）から作成</span>
        </span>
      </div>
      <div className="k-f11v-artifact-acts">
        <InertButton size="sm">大きく見る</InertButton>
        <InertButton size="sm">データを見る</InertButton>
        <InertButton size="sm">試し打ち（自分宛）</InertButton>
        {ask === "can" ? (
          <Button size="sm" variant="outlined">
            先方に確かめてもらう
          </Button>
        ) : ask === "done" ? (
          <Button size="sm" variant="outlined" disabled>
            先方に確かめてもらっている
          </Button>
        ) : (
          <Button
            size="sm"
            variant="outlined"
            aria-disabled="true"
            tabIndex={-1}
            title="検収を頼めるのは、書ける人だけです"
          >
            先方に確かめてもらう
          </Button>
        )}
      </div>
    </section>
  );
}

export interface FrameProps {
  theme: Theme;
  ps: Ps;
  /** 題名の下の帯（先方の返事・催促など） */
  band?: ReactNode;
  /** 完了の条件の最後の行（先方の OK） */
  doneLine?: string;
  /** 成果物の札のボタンの形 */
  ask?: "can" | "done" | "locked";
  /** 右のパネルに足す区画（先方に見せるもの など） */
  panelExtra?: ReactNode;
  /** 右のパネルの取引先の行 */
  client?: string;
  dialog?: ReactNode;
  stage?: string;
}

export function TicketFrame({
  theme,
  ps,
  band,
  doneLine,
  ask = "can",
  panelExtra,
  client = "セイコー株式会社",
  dialog,
  stage = "承認待ち",
}: FrameProps) {
  return (
    <Toaster>
      <Shell
        role="R1"
        screen="tickets"
        crumbs={[{ label: "EG 営業", href: "/tickets" }, { label: "一覧", href: "/tickets" }, { label: "EG-128" }]}
        workspace={{ name: "ENGINE BASE", initial: "E" }}
        member={{ name: ME, initial: "高" }}
        bridgeConnected={ps !== "PS0"}
        theme={theme}
      >
        <div className="k-detail">
          <section className="k-root k-page" aria-labelledby="ticket-title">
            <article className="k-detail-card">
              <Meta stage={stage} />
              <DetailTitle title={TITLE} me={ME} />
              <div className="k-detail-bands">
                {band ?? (
                  <Band
                    tone="approval"
                    title="あなたの承認を待っています"
                    sub="成果物は高本のAI が 11/01 09:12 に作成 ・ 確認 ① 2 件確実 ・ ② 1 件 AI 判定 ・ ③ 1 件はあなたが見る"
                    acts={
                      <>
                        <Button size="sm">承認して送る</Button>
                        <Button size="sm" variant="outlined">
                          自分で直す
                        </Button>
                        <Button size="sm" variant="outlined">
                          差し戻す
                        </Button>
                      </>
                    }
                  />
                )}
              </div>
              <div className="k-detail-doc">
                <section className="k-section" aria-label="目的">
                  <h2 id="sec-goal">目的</h2>
                  <Prose>セイコー様に 11 月分の保守費を請求し、11/30 までに入金してもらう。</Prose>
                </section>
                <section className="k-section" aria-label="完了の条件">
                  <h2 id="sec-done">完了の条件</h2>
                  <ul className="k-f11v-conds">
                    <li>金額が見積 EG-097 保守契約の見積 の月額と一致している</li>
                    <li>インボイスの必須記載事項（登録番号・税率ごとの金額と税額）を満たしている</li>
                    <li>PDF がセイコー株式会社 経理部 @山田様 に送られ、実行後の確認で送信済みを確かめている</li>
                    {doneLine ? <li className="k-f11v-cond-new">{doneLine}</li> : null}
                  </ul>
                </section>
                <ArtifactBox ask={ask} />
              </div>
            </article>
          </section>
          <aside aria-label="チケットのパネル" className="k-detail-panel" id="ticket-talk">
            <div className="k-detail-panel-body">
              <section aria-label="担当" className="k-detail-panel-sec">
                <h2>担当</h2>
                <Fields
                  rows={[
                    ["担当者", ps === "PS2" ? "高本 聖斗 AI" : "高本 聖斗"],
                    ["承認する人", "高本（担当者）"],
                  ]}
                />
              </section>
              <section aria-label="日付と時間" className="k-detail-panel-sec">
                <h2>日付と時間</h2>
                <Fields
                  rows={[
                    ["開始日", "10/30（金）"],
                    ["期限", "11/01（日）1 日過ぎ"],
                  ]}
                />
              </section>
              <section aria-label="分類" className="k-detail-panel-sec">
                <h2>分類</h2>
                <Fields
                  rows={[
                    ["グループ", "営業（EG）"],
                    ["分類", "請求"],
                    ["取引先", client],
                  ]}
                />
              </section>
              {panelExtra}
            </div>
          </aside>
        </div>
      </Shell>
      {dialog}
    </Toaster>
  );
}
