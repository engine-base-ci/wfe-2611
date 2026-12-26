"use client";
// 2 段階認証を外す・バックアップコードを作り直す（K-1940・口 disableTwoFactor・regenerateBackupCodes）。
//   どちらも「確かめの小窓 → 口 → 403・STEP_UP_REQUIRED なら本人確認の取り直し（StepUp）→ 同じ口を 1 回だけ送り直す」。
//   作り直したコードは、付けた時と同じ小窓（BackupDialog）でいまだけ見せる（画面の状態にだけ持つ・保存はブラウザのダウンロードだけ）。
//   「外す」はパスキーを持つ人だけに出す（パスワードだけで入る人は 2 段階が必ず要る・D-128.61。口も 409・E-AUTH-026 で断る）
import { useRef, useState, type ReactNode } from "react";
import { Confirm } from "@/components/k";
import { call } from "@/lib/api/call";
import { msgOf, offline, SCREEN, toLogin } from "./common";
import { StepUp } from "./step-up";
import type { StepUpShape } from "./step-up-shape";
import { downloadCodes } from "./two-factor";
import { BackupDialog } from "./views";

type Kind = "disable" | "regenerate";
export const MANAGE_TEXT = {
  disable: {
    title: "2 段階認証を外しますか？",
    description: "外すと、入るときに認証アプリの 6 けたを聞かなくなります。バックアップコードも使えなくなります。",
    confirm: "外す",
    reason: "2 段階認証を外す前に、本人か確かめます",
    done: "2 段階認証を外しました",
  },
  regenerate: {
    title: "バックアップコードを作り直しますか？",
    description: "新しい 10 個を作ります。前のコードは使えなくなります。",
    confirm: "作り直す",
    reason: "バックアップコードを作り直す前に、本人か確かめます",
    done: "バックアップコードを作り直しました",
  },
} as const;

export interface TwoFactorManageDeps {
  /** 本人確認の取り直しの聞き方（安全の画面が読んだ値。渡すと読み直さない） */
  known: StepUpShape;
  reload: () => Promise<void>;
  notify: (text: string, stay?: boolean) => void;
}
export interface TwoFactorManage {
  disable: () => void;
  regenerate: () => void;
  ui: ReactNode;
}

export function useTwoFactorManage(d: TwoFactorManageDeps): TwoFactorManage {
  const [ask, setAsk] = useState<Kind | null>(null);
  const [stepUp, setStepUp] = useState<Kind | null>(null);
  const [busy, setBusy] = useState(false);
  const [codes, setCodes] = useState<string[] | null>(null);
  const sending = useRef(false);

  const run = async (kind: Kind, retried: boolean) => {
    if (sending.current) return;
    sending.current = true;
    setBusy(true);
    try {
      const r =
        kind === "disable"
          ? await call("disableTwoFactor", { screenId: SCREEN, keepOn401: true })
          : await call("regenerateBackupCodes", { body: {}, screenId: SCREEN, keepOn401: true });
      if (r.ok) {
        setAsk(null);
        if (kind === "regenerate") {
          const got = (r.data as { codes?: unknown }).codes;
          setCodes(Array.isArray(got) ? got.map(String) : []);
        } else d.notify(MANAGE_TEXT.disable.done);
        return void d.reload();
      }
      if (r.status === 401) return toLogin();
      if (r.kind === "step_up" && !retried) {
        setAsk(null);
        return setStepUp(kind);
      }
      setAsk(null);
      d.notify(r.message ?? msgOf(r.code), true);
      if (r.status === 409) void d.reload(); // 別のタブで先に外した・パスキーを外した後など
    } catch {
      setAsk(null);
      d.notify(offline(), true);
    } finally {
      sending.current = false;
      setBusy(false);
    }
  };

  const text = ask ? MANAGE_TEXT[ask] : null;
  const ui = (
    <>
      <Confirm
        open={ask !== null}
        title={text?.title ?? ""}
        description={text?.description ?? ""}
        confirmLabel={text?.confirm ?? ""}
        tone={ask === "disable" ? "danger" : "primary"}
        busy={busy}
        onOpenChange={(o) => {
          if (!o && !busy) setAsk(null);
        }}
        onConfirm={() => {
          if (ask) void run(ask, false);
        }}
      />
      <StepUp
        open={stepUp !== null}
        reason={stepUp ? MANAGE_TEXT[stepUp].reason : ""}
        known={d.known}
        onDone={() => {
          const kind = stepUp;
          setStepUp(null);
          if (kind) void run(kind, true);
        }}
        onCancel={() => setStepUp(null)}
      />
      <BackupDialog
        open={codes !== null}
        codes={codes ?? []}
        onOpenChange={(o) => {
          if (!o) setCodes(null); // 閉じると二度と出ない
        }}
        onDownload={() => downloadCodes(codes ?? [])}
        onCopy={() => void navigator.clipboard?.writeText((codes ?? []).join("\n")).catch(() => undefined)}
        onPrint={() => window.print()}
        onDone={() => setCodes(null)}
      />
    </>
  );
  return { disable: () => setAsk("disable"), regenerate: () => setAsk("regenerate"), ui };
}
