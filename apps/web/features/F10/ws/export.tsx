"use client";
// 書き出す（記録・チケット・すべて）の小窓と、作っている／受け取れる／期限が過ぎた の帯。キャンバスに絵が無いので画面の字は仮。
//   書き出せるのは既定で管理者とマネージャー（マネージャーは自分のグループの分だけ）・本人確認を取り直す・受け取れるのは頼んだ本人だけで期限つき。
//   値を受け取って描くだけ（口は呼ばない）
import { Band, BandLine, Button, Dialog } from "@/components/k";
import "@/features/F10/invite/invite.css";
import "./ws.css";

export type ExportKind = "log" | "tickets" | "all";
const KINDS: readonly { key: ExportKind; name: string; desc: string }[] = [
  { key: "log", name: "記録", desc: "ワークスペースで起きた大事なこと（日時・誰が・何を）" },
  { key: "tickets", name: "チケット", desc: "チケットの中身・やり取り・添付の一覧" },
  { key: "all", name: "すべて", desc: "記録とチケットをまとめて（ナレッジは含みません）" },
];

/** 書き出すの小窓。マネージャーは自分のグループの分だけ（1 行の説明を足す） */
export function ExportDialog({ kind, manager = false }: { kind: ExportKind; manager?: boolean }) {
  return (
    <Dialog
      open
      title="書き出す"
      subtitle="zip にして、できたらお知らせします。受け取れるのは、頼んだ本人だけです"
      actions={
        <>
          <Button variant="outlined">やめる</Button>
          <Button>本人確認して書き出す</Button>
        </>
      }
    >
      <div className="k-dialog-stack">
        <fieldset className="k-f10w-kinds">
          <legend className="k-label">書き出すもの</legend>
          {KINDS.map((k) => (
            <label key={k.key} className="k-f10w-kind">
              <input type="radio" name="export-kind" checked={k.key === kind} readOnly />
              <span className="k-f10w-kind-main">
                <b>{k.name}</b>
                <span className="k-inv-sub">{k.desc}</span>
              </span>
            </label>
          ))}
        </fieldset>
        {manager ? <p className="k-inv-sub">マネージャーは、自分のグループの分だけ書き出せます</p> : null}
        <p className="k-inv-sub">受け取りのリンクは 7 日で使えなくなります</p>
      </div>
    </Dialog>
  );
}

export type ExportState = "running" | "ready" | "expired";

/** 書き出しの帯（記録の見出しの下）。作っている・受け取れる（期限つき）・期限が過ぎた */
export function ExportBand({ state, kindName = "記録" }: { state: ExportState; kindName?: string }) {
  if (state === "running") {
    return (
      <Band
        tone="wait"
        title={`${kindName}を書き出しています`}
        sub="できたらお知らせします。この画面を閉じても続きます"
      />
    );
  }
  if (state === "ready") {
    return (
      <Band
        tone="ok"
        title={`${kindName}の書き出しができました`}
        sub="受け取れるのは、頼んだ本人だけです"
        acts={<Button>受け取る（zip）</Button>}
      >
        <BandLine>受け取れる期限：11/29 11:20 まで（あと 7 日）</BandLine>
      </Band>
    );
  }
  return (
    <Band
      tone="plain"
      title={`${kindName}の書き出しは、受け取れる期限が過ぎました`}
      sub="もう一度書き出してください"
      acts={<Button variant="outlined">もう一度書き出す</Button>}
    />
  );
}
