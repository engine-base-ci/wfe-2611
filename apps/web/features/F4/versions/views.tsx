"use client";
// 版と差分の見た目（段 5・K-449・キャンバス TdVersions。枝 c/段5 の下絵・部品先行）。口とはまだつながず、値と押したときの関数を props で受けて描くだけ。
//   版は区画ごとでなく本文の版（保存するたびに増える・書いている途中の自動保存は版にしない）。戻すのは新しい版を足す形（いまの版は消えない）。
//   戻す前に確かめを挟む。本文が変わると確認の結果が古くなる注意を差分の下に出す。
import { ArrowLeft } from "lucide-react";
import { Badge, Button, Callout, Confirm, Select } from "@/components/k";
import "./versions.css";

const noop = (): void => undefined;

export interface VersionItem {
  number: number;
  /** 直した人の名前 */
  by: string;
  /** 直した日時（「MM/DD HH:MM」） */
  at: string;
  /** 何を直したか 1 行 */
  summary: string;
}

export interface DiffLine {
  kind: "same" | "add" | "del";
  text: string;
}
export interface DiffBlock {
  heading: string;
  lines: readonly DiffLine[];
}
export type DiffMode = "changes" | "full";

const countKind = (blocks: readonly DiffBlock[], kind: DiffLine["kind"]): number =>
  blocks.reduce((n, b) => n + b.lines.filter((l) => l.kind === kind).length, 0);
const changedBlocks = (blocks: readonly DiffBlock[]): DiffBlock[] =>
  blocks.filter((b) => b.lines.some((l) => l.kind !== "same"));

/** 本文の道具の帯の右の「版と差分」（詳細の本文から版と差分の画面を開く） */
export function VersionsButton({ onClick }: { onClick?: () => void }) {
  return (
    <Button variant="outlined" size="sm" className="k-detail-versions" onClick={onClick}>
      版と差分
    </Button>
  );
}

/** 左の版の一覧 */
export function VersionList({
  versions,
  currentNumber,
  selected,
  hasMore = false,
  moreBusy = false,
  onSelect,
  onMore,
}: {
  versions: readonly VersionItem[];
  /** 一覧の外にまだ前の版がある（口が返す上限の外）。「前の版をもっと見る」を出す */
  hasMore?: boolean;
  moreBusy?: boolean;
  onMore?: (() => void) | undefined;
  /** いまの版の番号（「（いま）」の印） */
  currentNumber: number;
  /** 見ている版の番号 */
  selected: number;
  onSelect?: ((number: number) => void) | undefined;
}) {
  return (
    <aside aria-label="版の一覧" className="k-f4-ver-list">
      <h2 className="k-f4-ver-list-title">{`本文の版 ・ ${versions.length} つ`}</h2>
      <ul className="k-f4-ver-items">
        {versions.map((v) => (
          <li key={v.number}>
            <button
              type="button"
              className="k-f4-ver-item"
              aria-current={v.number === selected ? "true" : undefined}
              onClick={() => onSelect?.(v.number)}
            >
              <span className="k-f4-ver-avatar" aria-hidden="true">
                {v.by.slice(0, 1)}
              </span>
              <span className="k-f4-ver-main-col">
                <span className="k-f4-ver-name">{`版 ${v.number}${v.number === currentNumber ? "（いま）" : ""}`}</span>
                <span className="k-f4-ver-meta">{`${v.by} ・ ${v.at}`}</span>
                <span className="k-f4-ver-what">{v.summary}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>
      {hasMore ? (
        <Button variant="outlined" size="sm" loading={moreBusy} onClick={onMore}>
          前の版をもっと見る
        </Button>
      ) : null}
      <p className="k-f4-ver-note">本文を保存するたびに版が増える。書いている途中の自動保存は版にしない</p>
    </aside>
  );
}

function VersionPick({
  label,
  versions,
  value,
  onChange,
}: {
  label: string;
  versions: readonly VersionItem[];
  value: number;
  onChange?: ((n: number) => void) | undefined;
}) {
  return (
    <Select
      label={<span className="sr-only">{label}</span>}
      name={label}
      value={String(value)}
      options={[...(versions.some((v) => v.number === value) ? [] : [value]), ...versions.map((v) => v.number)].map(
        (n) => ({ value: String(n), label: `版 ${n}` }),
      )}
      onValueChange={(v) => {
        if (v !== null) onChange?.(Number(v));
      }}
    />
  );
}

function DiffView({ blocks, mode }: { blocks: readonly DiffBlock[]; mode: DiffMode }) {
  const shown = mode === "changes" ? changedBlocks(blocks) : blocks;
  return (
    <div className="k-f4-ver-diff">
      {shown.map((b) => (
        <section key={b.heading} aria-label={b.heading}>
          <h3 className="k-f4-ver-heading">{b.heading}</h3>
          {b.lines.map((l, i) => (
            <div key={i} className="k-f4-ver-line" data-kind={l.kind}>
              {l.kind === "add" ? <span className="sr-only">追加：</span> : null}
              {l.kind === "del" ? <span className="sr-only">削除：</span> : null}
              {l.text}
            </div>
          ))}
        </section>
      ))}
    </div>
  );
}

export interface VersionsBodyProps {
  versions: readonly VersionItem[];
  /** いまの版の番号 */
  currentNumber: number;
  /** 比べる元・先の版の番号 */
  fromNumber: number;
  toNumber: number;
  mode: DiffMode;
  blocks: readonly DiffBlock[];
  /** 本文が変わって、確認の結果が古くなった（何件が古くなったか） */
  staleChecks?: number;
  /** 「← チケットに戻る」の行き先 */
  backHref: string;
  /** 一覧の外にまだ前の版がある（「前の版をもっと見る」を出す） */
  hasMore?: boolean;
  moreBusy?: boolean;
  onMore?: () => void;
  onFrom?: (n: number) => void;
  onTo?: (n: number) => void;
  onMode?: (mode: DiffMode) => void;
  onRestore?: () => void;
  onCopy?: () => void;
}

/** 版と差分の画面の中身（左：一覧・右：差分） */
export function VersionsBody(p: VersionsBodyProps) {
  const to = p.versions.find((v) => v.number === p.toNumber);
  const only = p.versions.length < 2;
  const places = changedBlocks(p.blocks).length;
  return (
    <div className="k-f4-ver">
      <VersionList
        versions={p.versions}
        currentNumber={p.currentNumber}
        selected={p.toNumber}
        hasMore={Boolean(p.hasMore)}
        moreBusy={Boolean(p.moreBusy)}
        onSelect={p.onTo}
        onMore={p.onMore}
      />
      <section className="k-f4-ver-main" aria-labelledby="k-f4-ver-title">
        <div className="k-f4-ver-bar">
          <a className="k-f4-ver-back" href={p.backHref}>
            <ArrowLeft size={14} aria-hidden="true" />
            チケットに戻る
          </a>
          <h1 id="k-f4-ver-title">版と差分</h1>
          {only ? null : (
            <>
              <span className="k-f4-ver-range">
                <VersionPick label="比べる元の版" versions={p.versions} value={p.fromNumber} onChange={p.onFrom} />
                <span aria-hidden="true">→</span>
                <VersionPick label="比べる先の版" versions={p.versions} value={p.toNumber} onChange={p.onTo} />
              </span>
              <span role="group" aria-label="見せ方" className="k-f4-ver-toggle">
                <button type="button" aria-pressed={p.mode === "changes"} onClick={() => p.onMode?.("changes")}>
                  変わったところだけ
                </button>
                <button type="button" aria-pressed={p.mode === "full"} onClick={() => p.onMode?.("full")}>
                  全文
                </button>
              </span>
              <span className="k-f4-ver-acts">
                <Button variant="outlined" size="sm" onClick={p.onRestore}>
                  {`版 ${p.fromNumber} に戻す`}
                </Button>
                <Button variant="outlined" size="sm" onClick={p.onCopy}>
                  この差分をコピー
                </Button>
              </span>
            </>
          )}
        </div>
        {p.hasMore && !p.versions.some((v) => v.number === p.fromNumber) ? (
          <p className="k-f4-ver-hint" role="status">
            {`比べる元の版 ${p.fromNumber} は、一覧の外にあります。「前の版をもっと見る」で一覧に出せます。`}
          </p>
        ) : null}
        {only ? (
          <p className="k-f4-ver-only" role="status">
            版は 1 つだけです。本文を書き終えるたびに、版が増えます。
          </p>
        ) : (
          <>
            <div className="k-f4-ver-sum">
              <Badge tone="danger">{`− ${countKind(p.blocks, "del")} 行`}</Badge>
              <Badge tone="success">{`＋ ${countKind(p.blocks, "add")} 行`}</Badge>
              <span className="k-f4-ver-sum-text">{`${places} か所${to ? ` ・ ${to.by} ${to.at}` : ""}`}</span>
            </div>
            <DiffView blocks={p.blocks} mode={p.mode} />
            {p.staleChecks ? (
              <Callout tone="warn">
                {`版 ${p.toNumber} で本文が変わったので、確認の結果（版 ${p.fromNumber} で通った ${p.staleChecks} 件）は古くなった。承認の前に確認がやり直される`}
              </Callout>
            ) : null}
          </>
        )}
      </section>
    </div>
  );
}

/** 版を戻す確かめ。戻すと新しい版ができる（いまの版は消えない） */
export function RestoreConfirm({
  open,
  restoreNumber,
  currentNumber,
  busy = false,
  onOpenChange,
  onConfirm,
}: {
  open: boolean;
  /** 戻す先の版 */
  restoreNumber: number;
  /** いまの版 */
  currentNumber: number;
  busy?: boolean;
  onOpenChange?: (open: boolean) => void;
  onConfirm?: () => void;
}) {
  return (
    <Confirm
      title={`版 ${restoreNumber} に戻しますか`}
      description={`版 ${restoreNumber} の本文で、新しい版（版 ${currentNumber + 1}）を作ります。いまの版 ${currentNumber} は消えず、版の一覧に残ります。確認の結果は古くなり、承認の前にやり直されます。`}
      confirmLabel={`版 ${restoreNumber} に戻す`}
      tone="primary"
      open={open}
      busy={busy}
      onOpenChange={onOpenChange ?? noop}
      onConfirm={onConfirm ?? noop}
    />
  );
}
