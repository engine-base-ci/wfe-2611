"use client";
// 本人確認の取り直し（K-318・D-128.162）。口が 403・STEP_UP_REQUIRED を返したら呼ぶ側がこれを開き、通ったら止まった操作を 1 回だけやり直す。
//   パスワードのある人はパスワード（2 段階の人は 6 けたも）で stepUp に { password } ／ { password, code }。
//   パスワードの無い人（パスキーだけ）はパスキーで確かめる（generate-authenticate-options → 端末 → stepUp { passkey }・頭 x-passkey-challenge・K-309）。
//   どちらで聞くかは step-up-shape.tsx が決める（運営はいつもパスキー・会社の人は開いてから安全の設定を 1 回読む・known があれば読まない・K-1316）。
//   読んでいる間は主のボタンを loading、読めないときは E-AUTH-023 と［もう一度］（ログインが切れたら E-PAGE-005）。
//   違うとき（401・STEP_UP_FAILED）はログアウトにせず、欄の下に口の文で小窓を閉じない。「やめる」は何も送らない。K-91 も同じ部品を使う
import { useRef, useState } from "react";
import { CATALOG } from "@kaname/errors/catalog";
import { PAGE_ERROR } from "@/components/k/error-of";
import { call } from "@/lib/api/call";
import { EMPTY_CODE } from "../login/code-boxes";
import { NETWORK_FAIL, passkeyFailText, stepUpWithPasskey } from "./passkey";
import { UNREAD_ERROR, useStepUpShape, type StepUpShape } from "./step-up-shape";
import { StepUpDialog } from "./views";

const expiredText = (): string => CATALOG[PAGE_ERROR.sessionExpired]?.message ?? "";
const failedText = (): string => CATALOG["E-AUTH-021"]?.message ?? "";

export interface StepUpProps {
  open: boolean;
  /** 「パスキーを外す前に、本人か確かめます」など */
  reason: string;
  /** 自分で安全の設定を読んでいる画面が渡す形（渡すと読み直さない）。ほかの画面は渡さない（step-up-shape.tsx が決める） */
  known?: StepUpShape;
  /** 通った（呼ぶ側が止まった操作を 1 回だけやり直す） */
  onDone: () => void;
  /** やめた（何も送らない） */
  onCancel: () => void;
  /** 口を呼ぶときの画面の印（既定は "mfa-setup"・K-363 の PC を外すは "bridge-setup"） */
  screenId?: string;
}

export function StepUp({ open, reason, known, onDone, onCancel, screenId = "mfa-setup" }: StepUpProps) {
  const { state, retry } = useStepUpShape(open, screenId, known);
  const shape = state.kind === "ok" ? state.shape : null;
  const withCode = shape?.withCode === true;
  const withPasskey = shape?.withPasskey === true;
  const unread =
    state.kind === "unread" ? (CATALOG[UNREAD_ERROR]?.message ?? "") : state.kind === "expired" ? expiredText() : null;
  const [password, setPassword] = useState("");
  const [code, setCode] = useState<string[]>([...EMPTY_CODE]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const sending = useRef(false);

  const reset = () => {
    setPassword("");
    setCode([...EMPTY_CODE]);
    setError(null);
  };
  const finish = (ok: boolean) => {
    reset();
    if (ok) onDone();
    else onCancel();
  };

  const submit = async () => {
    if (!shape || sending.current) return;
    sending.current = true;
    setBusy(true);
    setError(null);
    try {
      if (withPasskey) {
        const r = await stepUpWithPasskey();
        if (r.ok) return finish(true);
        setError(passkeyFailText(r, expiredText(), failedText()));
        return;
      }
      const body = withCode ? { password, code: code.join("") } : { password };
      const r = await call("stepUp", { body, screenId, keepOn401: true });
      if (r.ok) return finish(true);
      if (r.status === 401 && r.code !== "STEP_UP_FAILED") setError(expiredText());
      else setError(r.fields["password"] ?? r.fields["code"] ?? r.message ?? failedText());
    } catch {
      setError(CATALOG[NETWORK_FAIL]?.message ?? failedText()); // 網が切れた（口に届かない）
    } finally {
      sending.current = false;
      setBusy(false);
    }
  };

  return (
    <StepUpDialog
      open={open}
      reason={reason}
      withCode={withCode}
      withPasskey={withPasskey}
      error={error}
      password={password}
      code={code}
      busy={busy}
      reading={state.kind === "reading"}
      unread={unread}
      onRetry={retry}
      onPassword={setPassword}
      onCode={setCode}
      onOpenChange={(o) => {
        if (!o) finish(false);
      }}
      onSubmit={() => void submit()}
    />
  );
}
