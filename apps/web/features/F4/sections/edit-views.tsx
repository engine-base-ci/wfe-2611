"use client";
// 本文を書いている区画の見た目（段 5・K-447・キャンバス StEdit。枝 c/段5 の下絵・部品先行）。口とはまだつながず、値と押したときの関数を props で受けて描くだけ。
//   代表に聞くことのおすすめ（07_functional/段5-F4/代表に聞くこと.md 3）：本文は区画ごとの入力欄で直す（書く・書き終える・やめる・自動保存・書きかけの印）。
//   文章の欄だけここで持つ（入力の部品そのもの sections/input-views.tsx は別の担当。K-447 が本番でそちらに揃える）。
//   表・チェックリスト・日付の直しと、「/」「#」「@」の部品、見ている人の顔は押せない形（まだ使えません）。
//   先に別の人が直していたときは帯（Band）で知らせ、書いた分は消えないことと次の一手を小さな案内で添える。
import { Check } from "lucide-react";
import { useId, type ReactNode } from "react";
import { Badge, Band, Button, Prose } from "@/components/k";
import "./edit.css";

/** 区画の入力の形（文章・箇条書き・チェックリスト・表・日付）のうち、直す形。文章だけが今ここで直せる */
export type EditKind = "text" | "checklist" | "table" | "date";

export interface EditSectionData {
  key: string;
  label: string;
  kind: EditKind;
  text: string;
  /** いまの版の番号 */
  version: number;
  /** 書きかけ（この区画だけ直してあり、書き終えるまで版にならない） */
  draft?: boolean;
  /** 先に別の人が直していた版の番号（あれば「先に直されました」を出す） */
  conflictVersion?: number;
  /** 書けない区画（成果物・決定ログ・実行の記録など。口が書かせない鍵）。読むだけで、「書く」もつまみも出さない */
  readonly?: boolean;
}

const OFF_NOTE: Record<Exclude<EditKind, "text">, string> = {
  checklist: "チェックリストの直しは、まだ使えません",
  table: "表の直しは、まだ使えません",
  date: "日付の直しは、まだ使えません",
};

/** 自動保存の状態 */
export type SaveState = { kind: "saved"; at: string } | { kind: "saving" } | { kind: "failed"; message: string };

/** 保存の失敗の既定の文（キャンバス OnError） */
export const SAVE_FAILED = "保存できませんでした。つながったら自動でもう一度保存します";

function saveText(s: SaveState): string {
  if (s.kind === "saved") return `自動で保存しました（${s.at}）`;
  if (s.kind === "saving") return "保存しています…";
  return s.message;
}

/** 上の帯：自動保存の印と、やめる・書き終える（主ボタンは書き終えるの 1 つ） */
export function EditBar({
  save,
  busy = false,
  onFinish,
  onCancel,
}: {
  save: SaveState;
  /** 書き終えるを送っている間（押し直しを止める） */
  busy?: boolean;
  onFinish?: () => void;
  onCancel?: () => void;
}) {
  return (
    <div className="k-f4-edit-bar">
      <span role="status" className="k-f4-edit-save" data-kind={save.kind}>
        {save.kind === "saved" ? <Check size={14} aria-hidden="true" /> : null}
        {saveText(save)}
      </span>
      <span className="k-f4-edit-acts">
        <Button variant="outlined" size="sm" disabled={busy} onClick={onCancel}>
          やめる
        </Button>
        <Button size="sm" loading={busy} onClick={onFinish}>
          書き終える
        </Button>
      </span>
    </div>
  );
}

/** 先に別の人が直していたときの帯（決定 D-150.13：読み直してから、もう一度直す）。名前が分からないときは「ほかの人」 */
export function EditConflict({
  by,
  onReload,
  onCompare,
}: {
  /** 先に直した人の名前（「鈴木」。分からなければ付けない） */
  by?: string;
  onReload?: () => void;
  onCompare?: () => void;
}) {
  return (
    <div className="k-f4-edit-notice">
      <Band
        tone="wait"
        role="alert"
        title={`${by ? `${by}さん` : "ほかの人"}が先に直しました`}
        sub="読み直してから、もう一度直してください。"
        acts={
          <>
            {onCompare ? (
              <Button variant="outlined" size="sm" onClick={onCompare}>
                比べる
              </Button>
            ) : null}
            <Button variant="outlined" size="sm" onClick={onReload}>
              読み直す
            </Button>
          </>
        }
      />
    </div>
  );
}

/** ログインが切れたときの赤い箱。入り直しても書いた内容は残らない（続きから書けるとは約束しない） */
export function EditSessionLost({ onLogin }: { onLogin?: () => void }) {
  return (
    <div className="k-f4-edit-notice">
      <Band
        tone="danger"
        role="alert"
        title="ログインが切れました"
        sub="入り直すと、いま書いている内容は消えます。必要なら、先に別の場所へ写してください。"
        acts={
          <Button variant="outlined" size="sm" onClick={onLogin}>
            ログインし直す
          </Button>
        }
      />
    </div>
  );
}

/** 区画の見出しの右の印：先に直された／書きかけ／版 */
function VersionMark({ s }: { s: EditSectionData }) {
  if (s.readonly) return <span className="k-f4-edit-ver">{`版 ${s.version}・読むだけ`}</span>;
  if (s.conflictVersion !== undefined)
    return <Badge tone="danger">{`先に直されました（版 ${s.conflictVersion}）`}</Badge>;
  if (s.draft) return <Badge tone="warning">{`書きかけ（版 ${s.version} → ${s.version + 1}）`}</Badge>;
  return <span className="k-f4-edit-ver">{`版 ${s.version}`}</span>;
}

/** 欄の行数（文の行数＋1・最低 3） */
const rowsOf = (text: string): number => Math.max(3, text.split("\n").length + 1);

/** 書いている区画 1 つ。文章は欄で直せる。ほかの形はまだ直せない（薄く・理由の字） */
export function EditSection({
  section,
  active = false,
  grip,
  onChange,
}: {
  section: EditSectionData;
  /** いま書いている区画（欄にごく淡い面） */
  active?: boolean;
  /** 見出しの左のつまみ（並べ替え・add-views の SectionGrip） */
  grip?: ReactNode;
  onChange?: (key: string, text: string) => void;
}) {
  const nameId = useId();
  return (
    <section className="k-f4-edit-sec" aria-labelledby={nameId} data-active={active || undefined}>
      <h2>
        {section.readonly ? null : grip}
        <span id={nameId}>{section.label}</span>
        <VersionMark s={section} />
      </h2>
      {section.readonly ? (
        <Prose>{section.text}</Prose>
      ) : section.kind === "text" ? (
        <textarea
          className="k-input k-f4-edit-area"
          name={`sections.${section.key}`}
          aria-labelledby={nameId}
          rows={rowsOf(section.text)}
          value={section.text}
          readOnly={!onChange}
          onChange={onChange ? (e) => onChange(section.key, e.target.value) : undefined}
        />
      ) : (
        <div className="k-f4-edit-off" aria-disabled="true" title="まだ使えません">
          <Prose>{section.text}</Prose>
          <p className="k-f4-edit-off-note">{OFF_NOTE[section.kind]}</p>
        </div>
      )}
    </section>
  );
}

/** 紺の太線の枠。上に帯、下に区画を並べる */
export function EditFrame({ bar, children }: { bar: ReactNode; children: ReactNode }) {
  return (
    <div className="k-f4-edit-frame">
      {bar}
      <div className="k-f4-edit-body">{children}</div>
    </div>
  );
}
