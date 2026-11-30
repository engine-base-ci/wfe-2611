"use client";
// AI まわりの丸・四角の見本（K-1309）。tests/k/k1309-choice-ai-auth-pc-list.spec.ts の的。開発用の置き場（(dev)/layout.tsx・本番には出ない）
//   知らせの設定（NotifyToggles：この端末の設定を読むだけ）と、会話の「記憶に使わない」（MemoryToggle：頁の状態で持つ）を、口もログインも無しで描く
import { useState } from "react";
import { MemoryToggle } from "@/components/ai/composer";
import { NotifyToggles } from "@/components/ai/settings";

export default function KChoiceAiPage() {
  const [incognito, setIncognito] = useState(false);
  return (
    <main className="k-root k-page" aria-labelledby="choice-ai-h">
      <h1 id="choice-ai-h">AI まわりの丸・四角（K-1309）</h1>
      <NotifyToggles />
      <MemoryToggle on={incognito} onChange={setIncognito} />
    </main>
  );
}
