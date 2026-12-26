"use client";
// 目標の配分の「変える」「足す」の小窓（K-2003）。見た目とその場の動きだけ（口を呼ばない）。
//   部品の決まり：いつ＝表や一覧の行の「変える」、区画の下の「足す」「作る」を押した時／形＝選ぶ欄と入力の欄の小窓／押した後＝「保存する」でその行が替わり小窓が閉じる・「やめる」は何も変えずに閉じる。
import { useState, type ReactNode } from "react";
import { Button, Dialog, Select, TextField } from "@/components/k";
import { Note, Stack } from "@/features/V2/parts";
import type { ConversionRow, LayerDraft, ModeRow, VisibilityRow } from "./views";

const SHOW_TO = [
  "経営層だけ",
  "グループのマネージャーまで",
  "グループの全員",
  "本人とグループのマネージャー",
  "会社の全員",
];
const DOWN = ["全部", "下のグループまで", "個人まで", "自分の AI社員", "見せない"];
const SIDE = ["見せる（引き継ぎのため）", "見せない", "—"];
export const MODE_AGREE = "合意を取る";
export const MODE_DIRECT = "そのまま指示";
const MODES = [MODE_AGREE, MODE_DIRECT];
const JOIN_ADD = "変換して足す";
const JOIN_LINK = "足さない";
const JOINS = [JOIN_ADD, JOIN_LINK];

/** 選ぶ欄の選択肢（いまの値が一覧に無ければ頭に足す） */
const optionsWith = (names: readonly string[], now: string): { value: string; label: string }[] =>
  (names.includes(now) ? names : [now, ...names]).map((n) => ({ value: n, label: n }));

function Frame({
  title,
  subtitle,
  save,
  onSave,
  onClose,
  children,
}: {
  title: string;
  subtitle: string;
  save: string;
  onSave: () => void;
  onClose: () => void;
  children: ReactNode;
}) {
  return (
    <Dialog
      open
      onOpenChange={(open) => (open ? undefined : onClose())}
      title={title}
      subtitle={subtitle}
      actions={
        <>
          <Button variant="ghost" onClick={onClose}>
            やめる
          </Button>
          <Button onClick={onSave}>{save}</Button>
        </>
      }
    >
      <Stack>{children}</Stack>
    </Dialog>
  );
}

/** 見せる範囲を変える（層 1 つ分） */
export function VisibilityDialog({
  row,
  onSave,
  onClose,
}: {
  row: VisibilityRow;
  onSave: (row: VisibilityRow) => void;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState(row);
  return (
    <Frame
      title="見せる範囲を変える"
      subtitle={`層：${row.layer}`}
      save="保存する"
      onSave={() => onSave(draft)}
      onClose={onClose}
    >
      <Select
        label="この層の目標を見せる相手"
        name="vis-show"
        options={optionsWith(SHOW_TO, row.showTo)}
        value={draft.showTo}
        onValueChange={(v) => setDraft({ ...draft, showTo: v ?? row.showTo })}
      />
      <Select
        label="下をどこまで見るか"
        name="vis-down"
        options={optionsWith(DOWN, row.down)}
        value={draft.down}
        onValueChange={(v) => setDraft({ ...draft, down: v ?? row.down })}
      />
      <Select
        label="横（同じ層のほかの人）"
        name="vis-side"
        options={optionsWith(SIDE, row.side)}
        value={draft.side}
        onValueChange={(v) => setDraft({ ...draft, side: v ?? row.side })}
      />
      <Note>目標 1 本ごとの「見せる相手」は、ここで決めた範囲より広くはできません。</Note>
    </Frame>
  );
}

/** 単位の変換を足す・変える（row が無ければ足す） */
export function ConversionDialog({
  row,
  onSave,
  onClose,
}: {
  row: ConversionRow | undefined;
  onSave: (row: Omit<ConversionRow, "id">) => void;
  onClose: () => void;
}) {
  const how = row?.how ?? `${JOIN_ADD}：`;
  const cut = how.indexOf("：");
  const join0 = cut < 0 ? JOIN_ADD : how.slice(0, cut);
  const text0 = cut < 0 ? how : how.slice(cut + 1);
  const [from, setFrom] = useState(row?.from ?? "");
  const [to, setTo] = useState(row?.to ?? "");
  const [join, setJoin] = useState(join0);
  const [text, setText] = useState(text0);
  return (
    <Frame
      title={row ? "単位の変換を変える" : "単位の変換を足す"}
      subtitle="上の目標と下の目標で単位が違う時の、つなぎ方を決めます"
      save={row ? "保存する" : "足す"}
      onSave={() => onSave({ from, to, how: `${join}：${text}` })}
      onClose={onClose}
    >
      <TextField
        label="上の目標（数と単位）"
        name="conv-from"
        value={from}
        onChange={(e) => setFrom(e.target.value)}
        placeholder="例：会社 売上 12,000,000 円"
      />
      <TextField
        label="下の目標（数と単位）"
        name="conv-to"
        value={to}
        onChange={(e) => setTo(e.target.value)}
        placeholder="例：営業 受注 10 件"
      />
      <Select
        label="つなぎ方"
        name="conv-join"
        options={optionsWith(JOINS, join)}
        value={join}
        onValueChange={(v) => setJoin(v ?? JOIN_ADD)}
      />
      <TextField
        label={join === JOIN_LINK ? "つなぐ仮説" : "変換の式"}
        name="conv-text"
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder={join === JOIN_LINK ? "例：成約率 2.6% の仮説でつなぐ" : "例：平均単価 1,200,000 円 × 件数"}
      />
      <Note>
        「変換して足す」は下の実績を式で上の単位に直して積み上げます。「足さない」は数を足さず、仮説でつなぐだけです。
      </Note>
    </Frame>
  );
}

/** 配り方を変える（層の間 1 つ分） */
export function ModeDialog({
  row,
  onSave,
  onClose,
}: {
  row: ModeRow;
  onSave: (row: ModeRow) => void;
  onClose: () => void;
}) {
  const [base, setBase] = useState(row.base);
  const [thisGoal, setThisGoal] = useState(row.thisGoal.startsWith(MODE_AGREE) ? MODE_AGREE : MODE_DIRECT);
  return (
    <Frame
      title="配り方を変える"
      subtitle={row.path}
      save="保存する"
      onSave={() => onSave({ ...row, base, thisGoal, agree: base === MODE_AGREE })}
      onClose={onClose}
    >
      <Select
        label="いつもの配り方"
        name="mode-base"
        options={optionsWith(MODES, base)}
        value={base}
        onValueChange={(v) => setBase(v ?? row.base)}
      />
      <Select
        label="この目標だけの配り方"
        name="mode-this"
        options={optionsWith(MODES, thisGoal)}
        value={thisGoal}
        onValueChange={(v) => setThisGoal(v ?? MODE_DIRECT)}
      />
      <Note>「合意を取る」は相手が受けるまで合意待ちになります。「そのまま指示」はすぐ成立します。</Note>
    </Frame>
  );
}

/** 層を足す */
export function LayerDialog({ draft, onClose }: { draft: LayerDraft; onClose: () => void }) {
  return (
    <Frame
      title="層を足す"
      subtitle="足した層にも、同じ配分と見せる範囲の設定が付きます"
      save="足す"
      onSave={onClose}
      onClose={onClose}
    >
      <TextField label="層の名前" name="layer-name" placeholder="例：チーム、拠点、プロジェクト" />
      <TextField label="どこの下に" name="layer-parent" defaultValue={draft.parent} />
      <TextField label="この層の目標を見せる相手" name="layer-show" defaultValue={draft.showTo} />
      <Note>層の数は決まっていません。会社の形に合わせて足せます。</Note>
    </Frame>
  );
}

/** 単位を作る */
export function UnitDialog({ onClose }: { onClose: () => void }) {
  return (
    <Frame title="単位を作る" subtitle="単位は会社ごとに作れます" save="作る" onSave={onClose} onClose={onClose}>
      <TextField label="名前" name="unit-name" placeholder="例：面談、レビュー、リード" />
      <TextField label="記号" name="unit-mark" placeholder="例：件、回、人" />
      <TextField label="小数の桁" name="unit-digits" defaultValue="0" inputMode="numeric" />
    </Frame>
  );
}
