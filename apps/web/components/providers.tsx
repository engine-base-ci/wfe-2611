"use client";
import type { ReactNode } from "react";
import { Toaster } from "sonner";
import { ConfirmHost } from "@/components/ui/confirm";
import { ApiProvider } from "@/lib/api/query";
import { WelcomeGate } from "@/components/k/brand-welcome";

/** 小さな知らせ（コピーした・タスクにした 等）の置き場は全画面で 1 つ。右パネルが無い画面でも出る */
export function Providers({ children }: { children: ReactNode }) {
  return (
    <ApiProvider>
      {children}
      <Toaster position="bottom-center" richColors />
      <ConfirmHost />
      {/* ようこそ（K-1338）：ブラウザで新しく開いたときと、はじめの設定の最初の画面。根に 1 つだけ */}
      <WelcomeGate />
    </ApiProvider>
  );
}
