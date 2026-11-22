"use client";
// 届いた依頼の本文（キャンバス CuRequests）：開いた依頼・分身のチケットの案・返事の下書き・受ける／詳しく聞く／断る。
//   値を受け取って描くだけ（口は呼ばない）。PC をつないでいない（ps="PS0"）あいだは、分身の案の所を押せない形にし、題名を手で書く欄を出す。
//   画面に出る字：キャンバスにある所はキャンバスのとおり。無い状態（保存中・断られた・読むだけ・聞いている・さばいた）は仮
import { Bot, ChevronDown } from "lucide-react";
import {
  Badge,
  Band,
  BandLine,
  Button,
  Callout,
  Menu,
  MenuItem,
  MenuPopup,
  MenuTrigger,
  NoticeBox,
  TextArea,
  TextField,
} from "@/components/k";
import { Avatar } from "@/features/F11/clients/parts";
import { NeedPc } from "@/features/F11/clients/page-parts";
import "./requests.css";

export type Phase = "idle" | "saving" | "accepted" | "accept-failed" | "asked" | "declined";
type Ps = "PS0" | "PS2";

const DRAFT = "鈴木様 承知しました。11 月分と同じ形で、12/26 までにお送りします。宛先は山田様でよろしいでしょうか。";
const EDITED = `${DRAFT}\n年内に回すご予定とのことなので、12/24 までに先にお送りすることもできます。`;

export function Message() {
  return (
    <section className="k-f11q-msg" aria-label="届いた依頼">
      <Avatar initial="鈴" tone="plum" />
      <div>
        <b>鈴木 健太 様 ・ 今日 10:20</b>
        <p>
          いつもありがとうございます。11 月分と同じ形で、12 月分の作業報告書もいただけますか。年内に社内に回したいです。
        </p>
      </div>
    </section>
  );
}

function RouteMenu({ open }: { open?: boolean }) {
  return (
    <Menu defaultOpen={Boolean(open)}>
      <MenuTrigger className="k-f11q-change" label="届け先を変える">
        変える <ChevronDown size={12} aria-hidden="true" />
      </MenuTrigger>
      <MenuPopup align="start" className="k-f11c-menu">
        <MenuItem>EG 営業</MenuItem>
        <MenuItem>KR 経理</MenuItem>
        <MenuItem>JD 受託開発</MenuItem>
      </MenuPopup>
    </Menu>
  );
}

/** 分身のチケットの案（PS2）／PC なしの押せない形と手で書く欄（PS0） */
export function TicketProposal({ ps, menuOpen }: { ps: Ps; menuOpen?: boolean }) {
  if (ps === "PS0")
    return (
      <section className="k-f11q-card" aria-label="チケットの案">
        <h3 className="k-f11q-card-title">
          <Bot size={14} aria-hidden="true" /> 高本のAI のチケットの案
        </h3>
        <NeedPc>PC がつながると分身が案を出します</NeedPc>
        <p className="k-f11c-sub-text">いまは、題名と期限を自分で書いて受けます。</p>
        <TextField name="req-title" label="題名" defaultValue="12 月分の作業報告書もほしい" />
        <TextField name="req-due" label="期限" placeholder="例：12/26" />
      </section>
    );
  return (
    <section className="k-f11q-card" aria-label="チケットの案">
      <h3 className="k-f11q-card-title">
        <Bot size={14} aria-hidden="true" /> 高本のAI のチケットの案{" "}
        <span className="k-f11c-sub-text">依頼と保守契約の範囲から</span>
      </h3>
      <dl className="k-f11q-dl">
        <dt>題名</dt>
        <dd>セイコー様 12 月分の作業報告書を作って送る</dd>
        <dt>種別</dt>
        <dd>タスク ・ 業務の型「作業報告書」v2</dd>
        <dt>担当</dt>
        <dd>高本（分身が実行）</dd>
        <dt>期限</dt>
        <dd>12/26（12 月分の締めのあと）</dd>
        <dt>費用</dt>
        <dd>保守契約の範囲内（追加費用なし）</dd>
        <dt>届け先</dt>
        <dd>
          <span className="k-f11q-route">
            EG 営業
            <RouteMenu {...(menuOpen ? { open: true } : {})} />
          </span>
          <span className="k-f11c-sub-text">分身の案：作業報告書は保守契約の仕事なので 営業（経理ではない）</span>
        </dd>
      </dl>
      <p className="k-f11q-ask">
        <b>分身が先方に聞きたいこと：</b>報告書の形は 11 月分と同じでよいか ・ 宛先は山田様か鈴木様か
      </p>
    </section>
  );
}

export function ReplyBox({ ps, edited, readOnly }: { ps: Ps; edited?: boolean; readOnly?: boolean }) {
  return (
    <section className="k-f11q-reply" aria-label="先方に返す">
      <h3 className="k-f11q-card-title">
        先方に返す <Badge tone="progress">先方に見える</Badge>
      </h3>
      <TextArea
        name="reply"
        label="返事"
        rows={4}
        readOnly={readOnly}
        {...(ps === "PS2" ? { defaultValue: edited ? EDITED : DRAFT } : { placeholder: "先方への返事を書く" })}
        description={
          ps === "PS2"
            ? edited
              ? "分身が下書きした返事を、あなたが直しました。"
              : "分身が下書きした返事。直せる"
            : undefined
        }
      />
      {ps === "PS0" ? <NeedPc>PC がつながると分身が返事の下書きを出します</NeedPc> : null}
    </section>
  );
}

function Acts({ phase, canAct }: { phase: Phase; canAct: boolean }) {
  const saving = phase === "saving";
  const off = !canAct;
  const lock = off
    ? { "aria-disabled": "true" as const, tabIndex: -1, title: "依頼をさばけるのは、この取引先の担当グループの人です" }
    : {};
  return (
    <div className="k-f11q-acts">
      <p className="k-f11c-sub-text">
        受けるとチケットになり、依頼とつながったまま残る。先方には「受けました」と期限が見える
      </p>
      <div className="k-f11q-btns">
        <Button variant="outlined" disabled={saving} {...lock}>
          断る（理由を返す）
        </Button>
        <Button variant="outlined" disabled={saving} {...lock}>
          返事を送って詳しく聞く
        </Button>
        <Button loading={saving} {...lock}>
          {saving ? "チケットを作っています" : "受けてチケットにする"}
        </Button>
      </div>
    </div>
  );
}

export interface RequestDetailProps {
  ps?: Ps;
  phase?: Phase;
  /** 開いた依頼の状態（新しい・聞いている・さばいた） */
  status?: "new" | "asking" | "done";
  edited?: boolean;
  menuOpen?: boolean;
  /** 依頼をさばける人か（読むだけは false） */
  canAct?: boolean;
}

export function RequestDetail({
  ps = "PS2",
  phase = "idle",
  status = "new",
  edited,
  menuOpen,
  canAct = true,
}: RequestDetailProps) {
  const title =
    status === "done"
      ? "10 月分の請求書の再発行"
      : status === "asking"
        ? "管理画面に検索の絞り込みを足したい"
        : "12 月分の作業報告書もほしい";
  const who =
    status === "new"
      ? "セイコー株式会社 ・ 鈴木 健太 様 ・ 今日 10:20"
      : status === "asking"
        ? "京蟻システム株式会社 ・ 大橋 様 ・ 昨日"
        : "合同会社ミナト ・ 小林 様 ・ 10/30";
  return (
    <article className="k-f11q-detail" aria-labelledby="f11q-title">
      <header className="k-f11q-head">
        <h1 id="f11q-title">{title}</h1>
        <p className="k-f11c-sub-text">{who} ・ 同じ取引先の人にも見えている</p>
      </header>
      {phase === "accepted" ? (
        <Band
          tone="ok"
          title="チケットにしました（EG-131）"
          sub="依頼とつながったまま残ります。先方には「受けました」と期限 12/26 が見えています。"
          acts={
            <Button size="sm" variant="outlined">
              チケットを開く
            </Button>
          }
        />
      ) : null}
      {phase === "asked" ? (
        <Band tone="wait" title="返事を送りました" sub="先方の返事を待っています。返事が来たら、ここに出ます。" />
      ) : null}
      {phase === "declined" ? (
        <Band tone="plain" title="断りました" sub="理由を先方に返しました。この依頼は「さばいたもの」に移ります。" />
      ) : null}
      {phase === "accept-failed" ? (
        <NoticeBox>
          チケットを作れませんでした。もう一度「受けてチケットにする」を押してください。書いた返事と直した内容は、この画面に残っています。
        </NoticeBox>
      ) : null}
      <Message />
      {status === "asking" ? (
        <Band
          tone="wait"
          title="先方に詳しく聞いています"
          sub="昨日 15:02 に返事を送った ・ 先方の返事をまだ受け取っていません"
        >
          <BandLine>聞いたこと：絞り込みたい項目と、使う人の範囲</BandLine>
        </Band>
      ) : null}
      {status === "done" ? (
        <Band
          tone="ok"
          title="チケットにしました（EG-124）"
          sub="依頼とつながったまま残っています ・ 10/30 に受けた"
          acts={
            <Button size="sm" variant="outlined">
              チケットを開く
            </Button>
          }
        />
      ) : null}
      {status !== "done" && phase !== "accepted" && phase !== "declined" ? (
        <>
          <TicketProposal ps={ps} {...(menuOpen ? { menuOpen: true } : {})} />
          <ReplyBox ps={ps} {...(edited ? { edited: true } : {})} readOnly={!canAct} />
          {!canAct ? (
            <Callout tone="info">依頼をさばけるのは、この取引先の担当グループの人です。ここでは読むだけです。</Callout>
          ) : null}
          <Acts phase={phase} canAct={canAct} />
        </>
      ) : null}
    </article>
  );
}
