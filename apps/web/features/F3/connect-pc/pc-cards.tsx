"use client";
// PC と使った量の本文のカード（K-230・キャンバス MePC・MePCInstalled）。
//   つないでいる PC：白いカードの行（PC の絵・名前・札・11px の補足・「…」）。切れている行は直し方の箱と「Bridge を起こす」。
//   K-1512：札と補足は一覧の usable で決める（usable.ts の pillOf・detailOf・D-191.1）。切れた行のボタンは、この PC の行だけ「つなぎ直す」・
//   ほかの PC の行はボタンなし（usable の無い前の答えは今の「Bridge を起こす」のまま）。この PC の Bridge のカードは this-pc-bridge.tsx に移した。
//   使った量：箱は出し、本当の値が無いので数は出さない（D-145.9）。
//   値の無い物（どの PC をいつも使うか・PC の操作のメニュー）はキャンバスどおり出し、グレーで押せない形にする（D-145.9）
import type { ReactNode } from "react";
import { Button } from "@/components/k";
import { errorText } from "@/components/k/error-of";
import type { Device } from "./devices";
import { AddPcButton, AddPcReason } from "./pc-row-parts";
import { detailOf, jstStamp, pillOf, usableOf } from "./usable";
import type { UsageMeter, UsageView } from "./usage-text";

/** 日本時間の MM/DD（HH:MM）は決まりの関数 usable.ts に置いた（React を読まない所からも使う）。読む側のためにここからも出す */
export { jstStamp };

export const nameOf = (d: Device): string => d.device_label ?? "この PC";

function PcIcon() {
  return (
    <span className="k-pc-icon" aria-hidden="true">
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
        <rect x="3" y="4" width="18" height="12" rx="2" />
        <path d="M8 20h8M12 16v4" />
      </svg>
    </span>
  );
}

/** 「…」（PC の操作のメニュー）。メニューはまだ前の設定の画面にあるので、押せない形で出す */
function More({ name }: { name: string }) {
  return (
    <button type="button" className="k-pc-more" aria-disabled="true" tabIndex={-1} aria-label={`…（${name} の操作）`}>
      …
    </button>
  );
}

function Row({
  d,
  first,
  thisPc,
  onWake,
  onReconnect,
  extra,
  more,
}: {
  d: Device;
  first: boolean;
  /** この PC の行（/ping の device_id か覚えた id・K-1512） */
  thisPc: boolean;
  onWake: () => void;
  onReconnect: () => void;
  /** 本文の最後に差す物（K-349・pc-row-extra.tsx） */
  extra?: ReactNode;
  /** 「…」の代わりに出す物（K-349・pc-row-more.tsx）。無ければ今の押せない「…」 */
  more?: ReactNode;
}) {
  const name = nameOf(d);
  const u = usableOf(d);
  const p = pillOf(d);
  const pill = (
    <span className="k-pc-pill" data-tone={p.tone}>
      {p.text}
    </span>
  );
  const head = (
    <span className="k-pc-name">
      <span className="k-pc-label">{name}</span> {pill}
      {first ? (
        <>
          {" "}
          <span className="k-pc-pill k-pc-pill-off" data-tone="neutral" aria-disabled="true">
            いつも使う
          </span>
        </>
      ) : null}
    </span>
  );
  const detail = <span className="k-pc-detail">{detailOf(d, { thisPc })}</span>;
  // 切れている行：usable が在れば lost、無ければ前の asleep
  const lost = u ? u === "lost" : d.state === "asleep";
  let main: ReactNode;
  if (lost) {
    main = (
      <section className="k-pc-main" aria-label="切れています">
        {head}
        {detail}
        <span className="k-pc-fix">
          <b>直し方</b>
          <br />
          1. PC を起こして、Kaname の常駐アプリが開いているか見る
          <br />
          2. 「スリープしない」にしておくと、承認したあとすぐ実行される
          <br />
          <span className="k-pc-fix-note">
            いつも使う PC が閉じているときは、承認したものは「実行待ち」になり、開いたら動く
          </span>
          <span className="k-pc-fix-msg">{errorText("E-CONN-001").entry.message}</span>
          {/* usable の無い前の答えは「Bridge を起こす」。この PC の切れた行は「つなぎ直す」・ほかの PC の行はボタンを出さない（行の差す物が開く場所の 1 行） */}
          {!u ? (
            <Button variant="outlined" className="k-pc-btn k-pc-wake" data-act="wake" onClick={onWake}>
              Bridge を起こす
            </Button>
          ) : thisPc ? (
            <Button className="k-pc-btn k-pc-wake" data-act="reconnect" onClick={onReconnect}>
              つなぎ直す
            </Button>
          ) : null}
        </span>
        {extra}
      </section>
    );
  } else {
    // 読み上げの 1 行：使える（usable ready）・前の答えで生きている（live）
    const sr = u === "ready" ? `使えます：${name}` : !u && d.state === "live" ? `つながっています：${name}` : null;
    main = (
      <span className="k-pc-main">
        {head}
        {detail}
        {sr ? (
          <span role="status" className="sr-only">
            {sr}
            {d.version ? `・Bridge ${d.version}` : ""}
          </span>
        ) : null}
        {extra}
      </span>
    );
  }
  return (
    <li className="k-pc-row" data-state={d.state} data-device={d.id}>
      <PcIcon />
      {main}
      {more ?? <More name={name} />}
    </li>
  );
}

export interface PcListProps {
  devices: Device[];
  /** 「＋ PC をつなぐ」を押した（無ければボタンを出さない：この PC の Bridge のとき・キャンバス MePCInstalled） */
  onAdd?: (() => void) | undefined;
  onWake: () => void;
  /** 行の本文の最後に差す物（K-349・pc-row-extra.tsx）。無ければ何も差さない */
  renderExtra?: ((d: Device) => ReactNode) | undefined;
  /** 行の「…」の代わりに出す物（K-349・pc-row-more.tsx）。無ければ今の押せない「…」 */
  renderMore?: ((d: Device) => ReactNode) | undefined;
  /** この端末に Bridge を入れられるか（K-373・pair-device.ts の canPairHere）。false なら「＋ PC をつなぐ」は押せない形で、すぐ下に理由。無ければ true */
  canPair?: boolean | undefined;
  /** この PC の id（K-1512・usable.ts の thisPcIdOf）。切れた行の「つなぎ直す」はこの行だけ */
  thisId?: string | null | undefined;
  /** この PC の切れた行の「つなぎ直す」（無ければ onWake） */
  onReconnect?: (() => void) | undefined;
}
export function PcList({
  devices,
  onAdd,
  onWake,
  renderExtra,
  renderMore,
  canPair = true,
  thisId = null,
  onReconnect,
}: PcListProps) {
  return (
    <section className="k-pc-card" aria-labelledby="pc-list-title">
      <div className="k-pc-card-head">
        <h2 id="pc-list-title">つないでいる PC</h2>
        {onAdd ? <AddPcButton canPair={canPair} onAdd={onAdd} /> : null}
      </div>
      {onAdd ? <AddPcReason canPair={canPair} /> : null}
      {devices.length ? (
        <ul className="k-pc-list">
          {devices.map((d, i) => (
            <Row
              key={d.id}
              d={d}
              first={i === 0}
              thisPc={thisId !== null && d.id === thisId}
              onWake={onWake}
              onReconnect={onReconnect ?? onWake}
              extra={renderExtra?.(d)}
              more={renderMore?.(d)}
            />
          ))}
        </ul>
      ) : (
        <p className="k-pc-empty">まだありません</p>
      )}
    </section>
  );
}

/** 使った量（5 時間の枠・今月）と、ワークスペースごとの内訳（K-1960）。
 *  値は口 getMyUsage の答え（use-usage.ts）。値のある窓は「いま N% ・ HH:MM にまた満ちる」と帯の長さを出す。
 *  値の無い窓（今月は元の値がまだ無い）・読む前は、今までどおり数も帯の長さも出さない（D-145.9）。
 *  読めなかった時は 5 時間の枠の箱に正本の文を 1 行で出す */
export function Usage({ usage, failed }: { usage?: UsageView | null; failed?: string | null } = {}) {
  return (
    <>
      <UsageMeters {...(usage ? { usage } : {})} {...(failed ? { failed } : {})} />
      <section className="k-pc-card" aria-labelledby="pc-per-ws-title">
        <div className="k-pc-card-head">
          <h2 id="pc-per-ws-title">ワークスペースごとの内訳（今月）</h2>
        </div>
      </section>
      <Limits />
    </>
  );
}

/** 使った量の箱だけ（5 時間の枠・今月）。メンバーの「詳しく」の下絵（K-1963）も同じ箱を使う */
export function UsageMeters({ usage, failed }: { usage?: UsageView | null; failed?: string | null } = {}) {
  const meter = (title: string, m: UsageMeter | null, note?: string | null) => (
    <div {...(m ? { "data-percent": String(m.percent) } : {})}>
      <h2>{title}</h2>
      <div className="k-pc-usage-desc" {...(note ? { role: "status" } : {})}>
        {m ? m.line : (note ?? null)}
      </div>
      {m ? (
        <progress className="k-pc-meter" value={m.bar} max={100} aria-label={`${title} ${m.percent}%`} />
      ) : (
        <span className="k-pc-bar">
          <span />
        </span>
      )}
    </div>
  );
  return (
    <section className="k-pc-card k-pc-usage" aria-label="使った量">
      {meter("5 時間の枠", usage?.five_hour ?? null, failed ? errorText(failed).entry.message : null)}
      {meter("今月", usage?.month ?? null)}
    </section>
  );
}

/** 超えそうなとき（キャンバス MePC）。決める口がまだ無い（選べる中身の決めが無い）ので、中身は空で押せない形（D-145.9）。
 *  切り替えは「切」の形（今は知らせが出ないのが本当）・選ぶ欄は値の字を出さない */
function Limits() {
  return (
    <section className="k-pc-card" aria-labelledby="pc-limits-title">
      <div className="k-pc-card-head">
        <h2 id="pc-limits-title">超えそうなとき</h2>
      </div>
      <div className="k-pc-set-row">
        <span className="k-pc-set-label">80% を超えたら知らせる</span>
        <button
          type="button"
          role="switch"
          aria-checked="false"
          aria-disabled="true"
          tabIndex={-1}
          aria-label="80% を超えたら知らせる（まだ選べません）"
          className="k-pc-switch"
        >
          <span aria-hidden="true" />
        </button>
      </div>
      <div className="k-pc-set-row">
        <span className="k-pc-set-label">枠を使い切ったら</span>
        <button
          type="button"
          aria-disabled="true"
          tabIndex={-1}
          aria-label="枠を使い切ったら（まだ選べません）"
          className="k-pc-pick"
        >
          <span aria-hidden="true">▾</span>
        </button>
      </div>
    </section>
  );
}
