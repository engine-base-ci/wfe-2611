"use client";
// 届いた依頼の本文（キャンバス CuRequests）：開いた依頼・分身のチケットの案・返事の下書き・受ける／詳しく聞く／断る。
//   値を受け取って描くだけ（口は呼ばない）。PC をつないでいない（ps="PS0"）あいだは、分身の案の所を押せない形にし、題名を手で書く欄を出す。
//   画面に出る字：キャンバスにある所はキャンバスのとおり。無い状態（保存中・断られた・読むだけ・聞いている・さばいた）は仮
import { Bot, ChevronDown, ChevronLeft } from "lucide-react";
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

type Status = "new" | "asking" | "done";

/** 依頼ごとの中身（題・先方の本文・分身の案・返事の下書き）。開いた依頼の題と本文と案を同じ依頼でそろえる */
interface ReqContent {
  title: string;
  who: string;
  initial: string;
  from: string;
  body: string;
  /** 分身の案の元（何から案を作ったか） */
  basis: string;
  proposal: { title: string; kind: string; owner: string; due: string; cost: string; route: string; why: string };
  ask: string;
  draft: string;
}
const CONTENT: Record<Status, ReqContent> = {
  new: {
    title: "12 月分の作業報告書もほしい",
    who: "セイコー株式会社 ・ 鈴木 健太 様 ・ 今日 10:20",
    initial: "鈴",
    from: "鈴木 健太 様 ・ 今日 10:20",
    basis: "依頼と保守契約の範囲から",
    body: "いつもありがとうございます。11 月分と同じ形で、12 月分の作業報告書もいただけますか。年内に社内に回したいです。",
    proposal: {
      title: "セイコー様 12 月分の作業報告書を作って送る",
      kind: "タスク ・ 業務の型「作業報告書」v2",
      owner: "高本（分身が実行）",
      due: "12/26（12 月分の締めのあと）",
      cost: "保守契約の範囲内（追加費用なし）",
      route: "EG 営業",
      why: "分身の案：作業報告書は保守契約の仕事なので 営業（経理ではない）",
    },
    ask: "報告書の形は 11 月分と同じでよいか ・ 宛先は山田様か鈴木様か",
    draft: "鈴木様 承知しました。11 月分と同じ形で、12/26 までにお送りします。宛先は山田様でよろしいでしょうか。",
  },
  asking: {
    title: "管理画面に検索の絞り込みを足したい",
    who: "京蟻システム株式会社 ・ 大橋 様 ・ 昨日",
    initial: "大",
    from: "大橋 様 ・ 昨日 11:40",
    basis: "依頼とこれまでの開発のやり取りから",
    body: "お世話になっております。管理画面の注文の一覧に、検索の絞り込みを足していただけますか。件数が増えて探すのに時間がかかっています。",
    proposal: {
      title: "京蟻システム様 管理画面の注文の一覧に検索の絞り込みを足す",
      kind: "タスク ・ 受託開発の改修",
      owner: "佐藤",
      due: "先方の返事のあとに決める",
      cost: "追加の開発（見積を出してから）",
      route: "JD 受託開発",
      why: "分身の案：管理画面の改修なので 受託開発",
    },
    ask: "絞り込みたい項目 ・ 使う人の範囲",
    draft:
      "大橋様 ありがとうございます。絞り込みたい項目と、使う方の範囲を教えていただけますか。いただいた内容でお見積りをお送りします。",
  },
  done: {
    title: "10 月分の請求書の再発行",
    who: "合同会社ミナト ・ 小林 様 ・ 10/30",
    initial: "小",
    from: "小林 様 ・ 10/30 09:15",
    basis: "依頼と取引先の請求の決まりから",
    body: "10 月分の請求書の宛名を、新しい部署名で出し直していただけますか。",
    proposal: {
      title: "ミナト様 10 月分の請求書を出し直す",
      kind: "タスク ・ 業務の型「請求書」v3",
      owner: "高本（分身が実行）",
      due: "10/31",
      cost: "追加費用なし",
      route: "KR 経理",
      why: "分身の案：請求書の出し直しなので 経理",
    },
    ask: "新しい部署名",
    draft: "小林様 承知しました。新しい部署名で出し直します。",
  },
};

/** スマホで開いた依頼の画面の頭に置く戻り（一覧へ）。768 以上は一覧が左に並ぶので出さない */
export function BackToRequests() {
  return (
    <a className="k-f11q-back" href="/requests">
      <ChevronLeft size={14} aria-hidden="true" />
      届いた依頼
    </a>
  );
}

export function Message({ status = "new" }: { status?: Status }) {
  const c = CONTENT[status];
  return (
    <section className="k-f11q-msg" aria-label="届いた依頼">
      <Avatar initial={c.initial} tone="plum" />
      <div>
        <b>{c.from}</b>
        <p>{c.body}</p>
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
export function TicketProposal({ ps, menuOpen, status = "new" }: { ps: Ps; menuOpen?: boolean; status?: Status }) {
  const c = CONTENT[status];
  const pr = c.proposal;
  if (ps === "PS0")
    return (
      <section className="k-f11q-card" aria-label="チケットの案">
        <h3 className="k-f11q-card-title">
          <Bot size={14} aria-hidden="true" /> 高本のAI のチケットの案
        </h3>
        <NeedPc>PC がつながると分身が案を出します</NeedPc>
        <p className="k-f11c-sub-text">いまは、題名と期限を自分で書いて受けます。</p>
        <TextField name="req-title" label="題名" defaultValue={c.title} />
        <TextField name="req-due" label="期限" placeholder="例：12/26" />
      </section>
    );
  return (
    <section className="k-f11q-card" aria-label="チケットの案">
      <h3 className="k-f11q-card-title">
        <Bot size={14} aria-hidden="true" /> 高本のAI のチケットの案 <span className="k-f11c-sub-text">{c.basis}</span>
      </h3>
      <dl className="k-f11q-dl">
        <dt>題名</dt>
        <dd>{pr.title}</dd>
        <dt>種別</dt>
        <dd>{pr.kind}</dd>
        <dt>担当</dt>
        <dd>{pr.owner}</dd>
        <dt>期限</dt>
        <dd>{pr.due}</dd>
        <dt>費用</dt>
        <dd>{pr.cost}</dd>
        <dt>届け先</dt>
        <dd>
          <span className="k-f11q-route">
            {pr.route}
            <RouteMenu {...(menuOpen ? { open: true } : {})} />
          </span>
          <span className="k-f11c-sub-text">{pr.why}</span>
        </dd>
      </dl>
      <p className="k-f11q-ask">
        <b>分身が先方に聞きたいこと：</b>
        {c.ask}
      </p>
    </section>
  );
}

export function ReplyBox({
  ps,
  edited,
  readOnly,
  status = "new",
}: {
  ps: Ps;
  edited?: boolean;
  readOnly?: boolean;
  status?: Status;
}) {
  const draft = CONTENT[status].draft;
  const editedText = `${draft}\n年内に回すご予定とのことなので、12/24 までに先にお送りすることもできます。`;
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
        {...(ps === "PS2" ? { defaultValue: edited ? editedText : draft } : { placeholder: "先方への返事を書く" })}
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
  status?: Status;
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
  const { title, who } = CONTENT[status];
  return (
    <article className="k-f11q-detail" aria-labelledby="f11q-title">
      <BackToRequests />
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
      <Message status={status} />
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
          <TicketProposal ps={ps} status={status} {...(menuOpen ? { menuOpen: true } : {})} />
          <ReplyBox ps={ps} status={status} {...(edited ? { edited: true } : {})} readOnly={!canAct} />
          {!canAct ? (
            <Callout tone="info">依頼をさばけるのは、この取引先の担当グループの人です。ここでは読むだけです。</Callout>
          ) : null}
          <Acts phase={phase} canAct={canAct} />
        </>
      ) : null}
    </article>
  );
}
