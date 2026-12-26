"use client";
// 問い合わせる小窓（K-953・画面 inquiry・道 /inquiry）。困ったとき・お知らせのホーム（K-956 の HelpScreen）の上に小窓を開いた形。
//   見た目はモック /dev/mock/f12-user/uh-ask・uh-ask-invalid・uh-ask-file・uh-ask-sent と同じ部品（views.tsx の AskDialog）。
//   題と内容は JS が先に確かめる（口を呼ばない）。ファイルは付けた時に確かめ、通った物だけ上げる先へ送る（上げている間は送れない）。
//   送ったら /notices?sent=1 へ（ホームに「運営に届きました」）。口が断ったら小窓の上の赤い箱で、閉じずに中身を残す
import { useState } from "react";
import { useRouter } from "next/navigation";
import type { Route } from "next";
import { useQueryClient } from "@tanstack/react-query";
import { errorText } from "@/components/k";
import { askContext, askProblems, tidy, TOPIC_OF } from "./ask-shape";
import { HelpScreen } from "./help-screen";
import { AskSendError, useCreateInquiry } from "./use-ask";
import { useAskFiles } from "./use-files";
import { AskDialog, type AskNotice } from "./views";

const HOME = "/notices";
const ASK_PATH = "/inquiry";
const DEVICES_KEY = ["k138-shell", "devices"] as const;
const KIND_FIRST = "使い方";

const noticeOf = (code: string): AskNotice => ({ code, text: errorText(code).entry.message });

export function AskScreen({ from }: { from?: string | null }) {
  const router = useRouter();
  const qc = useQueryClient();
  const create = useCreateInquiry();
  const [kind, setKind] = useState(KIND_FIRST);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [withScreen, setWithScreen] = useState(true);
  const attach = useAskFiles();
  const [tried, setTried] = useState(false);
  const [notice, setNotice] = useState<AskNotice | null>(null);
  const problems = tried ? askProblems({ title, body }) : {};
  const sending = create.isPending || attach.uploading;

  const cancel = (): void => router.replace(HOME as Route);

  const send = (): void => {
    if (sending) return;
    setTried(true);
    if (Object.keys(askProblems({ title, body })).length) return;
    setNotice(null);
    const pc = qc.getQueryData<boolean>(DEVICES_KEY);
    const context = withScreen
      ? askContext({ from, here: ASK_PATH, ua: navigator.userAgent, pc: pc ?? null, at: new Date() })
      : null;
    create.mutate(
      {
        topic: TOPIC_OF[kind] ?? "other",
        title: tidy(title),
        body: tidy(body),
        attachmentIds: attach.ids(),
        context,
      },
      {
        onSuccess: () => router.push(`${HOME}?sent=1` as Route),
        onError: (e) => setNotice(noticeOf(e instanceof AskSendError ? e.code : "E-PAGE-007")),
      },
    );
  };

  return (
    <>
      <HelpScreen />
      <AskDialog
        kind={kind}
        title={title}
        body={body}
        files={attach.files}
        withScreen={withScreen}
        errors={problems}
        onKind={setKind}
        onTitle={setTitle}
        onBody={setBody}
        onWithScreen={setWithScreen}
        onPickFiles={attach.pick}
        onSend={send}
        onCancel={cancel}
        sending={sending}
        notice={notice}
      />
    </>
  );
}
