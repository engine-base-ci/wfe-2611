"use client";
import type { ReactNode } from "react";
import { DuplicateHow } from "@/features/F4/duplicate/duplicate-how";
import { AiHowButton, SelfHowButton } from "@/features/F5/room/create-talk-aside";
// チケットを作る画面の帯（K-224・キャンバス Create の header）。見出し・作り方の切り替え。
//   作り方は「自分で書く」と「AI と話して作る」（道 how=ai・欄の右に会話・K-767・D-153.17）と「過去のチケットから複製」（元を選ぶ小窓 → 複製の小窓・K-446 の DuplicateHow）
//   下書きは「下書きのまま閉じる」を押したときだけ残す（K-1470・D-128.180）。保存の状態は出さない
//   書きかけで「過去のチケットから複製」を押したら、元を選ぶ小窓の前に作る面が確かめる（beforeDuplicate・K-1471）
//   知らせの鈴は外枠の上の帯にある（どの幅でも・D-147）。この帯には置かない
//   作り方の並びの右に差し込み口 drafts（［下書き N］と下書きの一覧の小窓・K-1472・下絵 create-drafts-open。Tab の順も「過去のチケットから複製」の次）
//   右に「下書きのまま閉じる」と「作る」（action・K-442・下絵 v2 の f4v2-create-head と同じ div.k-f4d-head-acts）。読み込み中は action なし

export interface CreateHeadProps {
  /** 読まない。v1.0.4 の下絵（v104-controls/create.tsx）がまだ渡すので受けるだけ（下絵から外れたら消す・K-1470 の申し送り） */
  save?: unknown;
  /** 作り方の並びの右の差し込み口（［下書き N］・K-1472） */
  drafts?: ReactNode;
  action?: ReactNode;
  /** 「過去のチケットから複製」で元を選ぶ小窓を開く前に通す（書きかけを確かめる・K-1471） */
  beforeDuplicate?: (open: () => void) => void;
  /** 作る面を読み込んでいる間（と読めなかった時）の帯。「過去のチケットから複製」は押せない。
   *  読み終えると作る面が帯ごと描き直すので、この帯で開いた小窓は黙って閉じてしまう（K456-STG-02・2026-12-23） */
  loading?: boolean;
}

export function CreateHead({ drafts, action, beforeDuplicate, loading = false }: CreateHeadProps) {
  return (
    <header className="k-page-head k-create-head">
      <h1 id="create-ticket-title" title="チケットを作る">
        チケットを作る
      </h1>
      <DuplicateHow
        lead={
          <>
            <SelfHowButton />
            <AiHowButton />
          </>
        }
        disabled={loading}
        {...(beforeDuplicate ? { beforeOpen: beforeDuplicate } : {})}
      />
      {drafts}
      {action ? <div className="k-f4d-head-acts">{action}</div> : null}
    </header>
  );
}
