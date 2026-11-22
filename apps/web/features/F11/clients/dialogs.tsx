"use client";
// 取引先の小窓：取引先を足す（キャンバス EdClient）・先方の人を招く（EdContact）・役割を変える／外す確かめ（絵が無い・仮）。
//   値を受け取って描くだけ（口は呼ばない）。小窓は Dialog・Confirm をそのまま使う（頭と足は固定・中身だけ送れる）
import { Bot } from "lucide-react";
import { Button, Callout, Confirm, Dialog, Select, TextField } from "@/components/k";
import { NeedPc } from "./page-parts";
import "./clients-page.css";
import "../choice.css";

type Phase = "input" | "error" | "dup" | "saving";
type Ps = "PS0" | "PS2";

const noop = () => undefined;

function Radio({ name, label, sub, checked }: { name: string; label: string; sub?: string; checked?: boolean }) {
  return (
    <label className="k-f11c-radio">
      <input type="radio" name={name} defaultChecked={checked} />
      <span>
        {label}
        {sub ? <span className="k-f11c-sub-text">{sub}</span> : null}
      </span>
    </label>
  );
}

export function AddClientDialog({ phase = "input", ps = "PS2" }: { phase?: Phase; ps?: Ps }) {
  const empty = phase === "error";
  const dup = phase === "dup";
  return (
    <Dialog
      open
      onOpenChange={noop}
      title="取引先を足す"
      actions={
        <>
          <Button variant="outlined" disabled={phase === "saving"}>
            やめる
          </Button>
          <Button variant="outlined" disabled={phase === "saving"}>
            足して先方の人を招く
          </Button>
          <Button loading={phase === "saving"}>足す</Button>
        </>
      }
    >
      {dup ? (
        <Callout tone="danger" title="取引先を足せませんでした">
          同じ名前の取引先がすでにあります。名前を変えるか、その取引先を開いてください。
        </Callout>
      ) : null}
      <TextField
        name="client-name"
        label="取引先の名前"
        required
        defaultValue={empty ? "" : dup ? "セイコー株式会社" : "株式会社ハルカ"}
        error={empty ? "取引先の名前を入れてください" : dup ? "この名前の取引先がすでにあります" : undefined}
      />
      <Select
        label="担当"
        name="client-owner"
        defaultValue="me"
        options={[
          { value: "me", label: "高本（自分）" },
          { value: "sato", label: "佐藤 花子" },
        ]}
      />
      <div className="k-f11c-field">
        <span className="k-label">
          担当グループ <span className="k-f11c-sub-text">（いくつでも）</span>
        </span>
        <span className="k-f11c-groups">
          <span className="k-f11c-group">
            <span className="k-f11c-swatch" data-tone="teal" aria-hidden="true" />
            営業 ×
          </span>
          <Button size="sm" variant="outlined" aria-label="担当グループを足す">
            ＋
          </Button>
        </span>
      </div>
      <fieldset className="k-f11c-fieldset">
        <legend className="k-label">社内で見える人</legend>
        <Radio name="vis" label="ワークスペースの全員" sub="ワークスペースの既定" checked />
        <Radio name="vis" label="担当グループの人だけ" sub="鍵のしるしが付く" />
      </fieldset>
      <TextField
        name="client-domain"
        label="先方のメールのドメイン"
        hint="任意"
        defaultValue={empty ? "" : "haruka.example"}
        description="先方の人を足すとき、このドメインのメールならこの取引先に当てる。分身がチケットやメールを読むときも取引先の案を出す（Kaname がメールを受け取るわけではない）"
      />
      <div className="k-f11c-ai" data-ps={ps}>
        <Bot size={14} aria-hidden="true" />
        {ps === "PS2" ? (
          <span>分身の案：これまでのチケットに「ハルカ」が 2 件ある（EG-088・EG-101）。この取引先につなぐ</span>
        ) : (
          <NeedPc>PC がつながると分身が案を出します</NeedPc>
        )}
      </div>
    </Dialog>
  );
}

export function InviteDialog({ phase = "input" }: { phase?: "input" | "bad-mail" | "dup" | "sent" }) {
  const bad = phase === "bad-mail";
  const dup = phase === "dup";
  return (
    <Dialog
      open
      onOpenChange={noop}
      title="先方の人を招く"
      subtitle="セイコー株式会社 ・ 招いた人は「クライアントの場所」に入れる"
      actions={
        <>
          <Button variant="outlined">やめる</Button>
          <Button>{phase === "sent" ? "閉じる" : "招く"}</Button>
        </>
      }
    >
      {phase === "sent" ? (
        <Callout tone="info">招待のメールを送りました。7 日のあいだに、先方の人が開くと入れます。</Callout>
      ) : null}
      {dup ? (
        <Callout tone="danger" title="招けませんでした">
          このメールの人は、すでにこの取引先にいます。役割を変えるときは、先方の人の一覧から直してください。
        </Callout>
      ) : null}
      <TextField name="c-name" label="名前" required defaultValue="佐野 恵 様" />
      <TextField name="c-dept" label="部署" defaultValue="経理部" />
      <TextField
        name="c-mail"
        label="メール"
        required
        type="email"
        defaultValue={bad ? "sano@seiko" : dup ? "yamada@seiko.example" : "sano@seiko.example"}
        error={bad ? "メールの形が違います（例：sano@seiko.example）" : dup ? "この人はすでにいます" : undefined}
      />
      <fieldset className="k-f11c-fieldset">
        <legend className="k-label">役割</legend>
        <Radio name="role" label="依頼できる" sub="依頼を出し、見せた仕事と成果物を見て、検収に答える" checked />
        <Radio name="role" label="見るだけ" sub="見せた仕事を見るだけ" />
      </fieldset>
      <fieldset className="k-f11c-fieldset">
        <legend className="k-label">
          分身が宛先に使うとき <span className="k-f11c-sub-text">（取引先の決まりにつながる）</span>
        </legend>
        <Radio name="use" label="請求の宛先" checked />
        <Radio name="use" label="CC" />
        <Radio name="use" label="使わない" />
      </fieldset>
      <label className="k-f11c-check">
        <input type="checkbox" defaultChecked />
        <span>
          招待のメールを送る（7 日で切れる）
          <span className="k-f11c-sub-text">
            外すと、いまは招かず、宛先としてだけ登録する。クライアントの場所には入れない
          </span>
        </span>
      </label>
      <p className="k-f11c-sub-text">同じ取引先の人は互いの依頼が見える。社内のチケットやメモは見えない</p>
    </Dialog>
  );
}

/** 役割を変える・外す確かめ（絵が無い・仮の字） */
export function ContactConfirm({ kind }: { kind: "to-view" | "remove" }) {
  return kind === "to-view" ? (
    <Confirm
      open
      onOpenChange={noop}
      onConfirm={noop}
      tone="primary"
      title="鈴木 健太 様を「見るだけ」にしますか"
      description="これからは依頼を出せません。出した依頼とやり取りは残ります。"
      confirmLabel="見るだけにする"
    />
  ) : (
    <Confirm
      open
      onOpenChange={noop}
      onConfirm={noop}
      title="田村 様を外しますか"
      caution={["外すと、クライアントの場所に入れなくなります。", "招待が届いていても、開けなくなります。"]}
      description="この人が出した依頼とやり取りは残ります。"
      confirmLabel="外す"
    />
  );
}
