"use client";
// 運営のパスキーを付ける画面（段 13・領域 ops・絵は無い＝勧めの字・K-1003）：メールのリンク /ops/setup#token=… で開く。
//   運営のログインと同じ箱（k-auth）。運営の外枠は出さない。本人が名前を付けてからパスキーを付ける（D-156.66）。値を受け取って描くだけ
import { Fingerprint } from "lucide-react";
import type { ReactNode } from "react";
import { Button, TextField } from "@/components/k";
import { NoteBox } from "@/components/k/auth-parts";
import "@/features/F1/sign-up/sign-up.css";
import "./ops-shell.css";
import "./ops.css";

export type OpsSetupMode = "ready" | "done" | "invalid" | "failed";

export interface OpsSetupProps {
  mode?: OpsSetupMode;
  /** 名前の欄の値（見本） */
  name?: string;
  /** 名前が空・空白だけで押したときの字（role alert） */
  nameError?: string;
}

function Logo() {
  return (
    <div className="k-auth-logo">
      <span className="k-auth-mark" aria-hidden="true">
        K
      </span>
      <b>Kaname</b>
      <span className="k-op-tag">運営</span>
    </div>
  );
}

function Body({ mode, name, nameError }: Required<Pick<OpsSetupProps, "mode" | "name">> & OpsSetupProps): ReactNode {
  if (mode === "done") {
    return (
      <>
        <h1>パスキーを付けました</h1>
        <p role="status" className="k-auth-note">
          パスキーを付けました。運営のログインから、パスキーで入ってください
        </p>
        <a className="k-btn" data-variant="primary" data-size="lg" href="/dev/mock/f12-ops/op-login">
          運営のログインへ
        </a>
      </>
    );
  }
  if (mode === "invalid") {
    return (
      <>
        <h1>パスキーを付ける</h1>
        <p role="alert" className="k-op-alert">
          このリンクは使えなくなりました。期限が切れたか、もう使われています。運営の管理者に、新しいリンクを送ってもらってください
        </p>
      </>
    );
  }
  return (
    <>
      <h1>パスキーを付ける</h1>
      <NoteBox>運営の場所はパスキーでしか入れません。この端末の指・顔・PC のロックでパスキーを付けてください</NoteBox>
      <TextField
        label="名前"
        name="name"
        required
        readOnly
        maxLength={40}
        defaultValue={name}
        description="運営の人の一覧と記録に出る名前（40 字まで）"
        error={nameError ?? null}
      />
      <Button size="lg" icon={<Fingerprint size={18} />}>
        パスキーを付ける
      </Button>
      {mode === "failed" ? (
        <p role="alert" className="k-op-alert">
          パスキーを付けられませんでした。端末でやめたか、時間が切れました。もう一度「パスキーを付ける」を押してください
        </p>
      ) : null}
    </>
  );
}

/** パスキーを付ける：名前・注記・パスキーを付ける／付けた後／使えないリンク／付けられなかった */
export function OpsSetup({ mode = "ready", name = "佐藤 花子", nameError }: OpsSetupProps): ReactNode {
  return (
    <div className="k-root k-auth">
      <Logo />
      <main className="k-auth-card" data-part="auth-box">
        <Body mode={mode} name={name} {...(nameError ? { nameError } : {})} />
      </main>
      <nav className="k-auth-foot" aria-label="Kaname について">
        <a href="/login">顧客のログインへ</a>
      </nav>
    </div>
  );
}
