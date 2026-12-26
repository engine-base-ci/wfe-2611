"use client";
// ワークスペースの管理 › 記録（キャンバス WsLog）。記録は追記だけ（消せない・直せない）。値を受け取って描くだけ（口は呼ばない）。
//   書き出し（持ち出し）は作らない（D-154.4）。記録を開けるのは管理者と、自分のグループの分を見るマネージャーだけ（D-154.2・.11）。
//   「消した」の行の「戻す」は、消したチケットなら押せる（K-1943・口 restoreTicket）。相手の無い行と下絵は押せない形。キャンバスに無い状態の字は仮
//   本番の画面（K-825）は任意の props（onTab・onSearch・searchLabel・filterNote・more・onRetry・emptyHint・stale・content）を渡す。渡さない呼び方（下絵）は今の見た目のまま
//   ことばの欄は打ちながら絞る（K-1399・部品 useLiveQuery）。新しい答えを待つ間（stale）は前の記録・0 件の文・件数の字を出したまま薄くする（D-128.216）
import type { ReactNode } from "react";
import {
  Button,
  Empty,
  ErrorState,
  LIVE_QUERY_WAIT_MS,
  PAGE_ERROR,
  PersonName,
  SearchField,
  SkelBar,
  useLiveQuery,
} from "@/components/k";
import "@/features/F10/invite/invite.css";
import "./ws.css";

const inert = { "aria-disabled": true, tabIndex: -1, title: "まだ使えません" } as const;

export type LogTab = "perm" | "out" | "device" | "ai" | "deleted" | "ops";
export const LOG_TABS: readonly { key: LogTab; label: string; inert?: boolean }[] = [
  { key: "perm", label: "権限が変わった" },
  { key: "out", label: "外に出した" },
  { key: "device", label: "新しい端末で入った" },
  { key: "ai", label: "分身に許可した" },
  { key: "deleted", label: "消した（30 日は戻せる）" },
  { key: "ops", label: "運営がしたこと", inert: true },
];

export interface LogEntry {
  id: string;
  when: string;
  who: string;
  /** 起こした人（who はこの名前で始まる）。人の丸と人の色を付ける。人でない行（Kaname）には無い（K-1690） */
  person?: { id: string; name: string };
  /** 「が」より後ろの文 */
  text: string;
  reason?: string;
  device?: string;
  stepUp?: boolean;
  /** 消したものの行（「戻す」を出す） */
  deleted?: boolean;
  /** 戻せる相手（消したチケットの id）。無い行の「戻す」は押せない形（K-1943） */
  restoreId?: string;
}

/** 「戻す」の結果を行に出す字（id はその行） */
export interface RestoreNote {
  id: string;
  text: string;
  ok: boolean;
}

export interface LogPageProps {
  entries: readonly LogEntry[];
  query?: string;
  tab?: LogTab | null;
  /** ok＝並びを出す・empty＝見つからない・failed＝読めない */
  status?: "ok" | "empty" | "failed";
  /** マネージャー：自分のグループの分（自分のグループのチケットと、その人たちの操作の記録）だけ（D-154.11）。
   *  null＝役がまだ分からない（読み込み中）：補足は棒・道具（言葉の欄と札）は出さない（K-1405） */
  manager?: boolean | null;
  /** ほかの人（scope self・D-191.12）：自分の操作と、見られるチケットの記録だけ。札なし（manager と同じ本文だけの形・字だけ違う） */
  self?: boolean;
  /** 札を押したとき（押した札をもう一度押すと null）。無ければ札は描くだけ */
  onTab?: (t: LogTab | null) => void;
  /** ことばを打ち終わったとき（部品 useLiveQuery が渡す）。無ければ欄は読むだけ */
  onSearch?: (q: string) => void;
  /** 探したときの件数の字（無ければ「N 件見つかりました」。stale の間は渡ったときだけ出す） */
  searchLabel?: string;
  /** 新しい答えを待つ間（前の答えを出したまま薄くする・印 data-stale と aria-busy） */
  stale?: boolean;
  /** URL で 1 人（とチケット）に絞っている札と、外す関数 */
  filterNote?: { text: string; clearLabel: string; onClear: () => void };
  /** 続きを読む（無ければ出さない） */
  more?: { onClick: () => void; busy: boolean; failed: boolean };
  /** 読めなかったときの「もう一度」 */
  onRetry?: () => void;
  /** 見つからないときの下の字（無ければ「ことばを変えるか…」） */
  emptyHint?: string;
  /** 消した行の「戻す」を押したとき（K-1943）。無ければ押せない形（下絵） */
  onRestore?: (e: LogEntry) => void;
  /** 戻す答えを待っている行の id（その間はどの「戻す」も押せない） */
  restoring?: string | null;
  restoreNote?: RestoreNote | null;
  /** 渡したら見出しの帯と道具の下はこれだけ（読み込み中の棒。並び・空・失敗・続き・知らせは出さない・K-1405） */
  content?: ReactNode;
}

const Q_MAX = 100;
const SEARCH_LABEL = "記録をことばで探す";
const SEARCH_HINT = "鈴木さんの役割を変えたのは誰？ ことばで探せる";
const EMPTY_HINT = "ことばを変えるか、札をはずして探してみてください";
const MORE_FAILED = "続きを読めませんでした。もう一度押してください";
const noop = (): void => undefined;
const SUB_ALL = "ワークスペースで起きた大事なこと。消せない・直せない";
const SUB_MANAGER = "自分のグループのチケットと、その人たちの操作の記録（仮）";
const SUB_SELF = "自分の操作と、見られるチケットの記録";
const NOTE_ALL = "ワークスペース全体は管理者、自分のグループの分はマネージャーが見られる。契約中はずっと残る（仮）";
const NOTE_MANAGER = "ワークスペース全体の記録は、管理者だけが見られる（仮）";
const NOTE_SELF = "ワークスペース全体の記録は、管理者だけが見られる";

/** 打ちながら絞る欄（打ち終わって待ってから渡す・変換中は渡さない・Enter はすぐ。外から query が変われば部品が欄を合わせる） */
function LiveSearchBox({ query, onSearch }: { query: string; onSearch: (q: string) => void }) {
  const live = useLiveQuery(onSearch, LIVE_QUERY_WAIT_MS, query);
  return <SearchField label={SEARCH_LABEL} placeholder={SEARCH_HINT} maxLength={Q_MAX} {...live.input} />;
}

/** ことばの欄：onSearch があれば入力できる。無ければ読むだけ */
function SearchBox({ query, onSearch }: { query: string; onSearch?: (q: string) => void }) {
  if (!onSearch) return <SearchField label={SEARCH_LABEL} placeholder={SEARCH_HINT} value={query} readOnly />;
  return <LiveSearchBox query={query} onSearch={onSearch} />;
}

/** 待つ間の印（偽なら属性ごと出さない。"false" の字で残すと [data-stale] が当たる） */
const staleMark = (stale: boolean) =>
  stale ? ({ "data-stale": "", "aria-busy": true } as const) : ({} as Record<string, never>);

interface RestoreProps {
  onRestore?: ((e: LogEntry) => void) | undefined;
  restoring?: string | null | undefined;
  note?: RestoreNote | null | undefined;
}

function Entry({ e, onRestore, restoring, note }: { e: LogEntry } & RestoreProps) {
  const mine = note && note.id === e.id ? note : null;
  const sub = [e.reason ? `理由：${e.reason}` : null, e.device ?? null, e.stepUp ? "本人確認を取り直した" : null]
    .filter(Boolean)
    .join(" ・ ");
  return (
    <li className="k-f10w-entry">
      <time className="k-f10w-when">{e.when}</time>
      <div className="k-f10w-what">
        <p className="k-f10w-line">
          <b>
            {e.person ? (
              <>
                <PersonName id={e.person.id} name={e.person.name} />
                {e.who.slice(e.person.name.length)}
              </>
            ) : (
              e.who
            )}
          </b>{" "}
          が {e.text}
        </p>
        {sub ? <p className="k-inv-sub">{sub}</p> : null}
        {mine ? (
          <p className={mine.ok ? "k-inv-sub" : "k-inv-sub k-err"} role={mine.ok ? "status" : "alert"}>
            {mine.text}
          </p>
        ) : null}
      </div>
      {e.deleted ? (
        onRestore && e.restoreId ? (
          <Button variant="outlined" size="sm" disabled={restoring != null} onClick={() => onRestore(e)}>
            戻す
          </Button>
        ) : (
          <Button variant="outlined" size="sm" {...inert}>
            戻す
          </Button>
        )
      ) : null}
    </li>
  );
}

export function LogPage({
  entries,
  query = "",
  tab = null,
  status = "ok",
  manager = false,
  self = false,
  onTab,
  onSearch,
  searchLabel,
  filterNote,
  more,
  onRetry,
  emptyHint,
  stale = false,
  content,
  onRestore,
  restoring,
  restoreNote,
}: LogPageProps) {
  const searching = query !== "" || tab !== null || filterNote !== undefined;
  // 待つ間は前の答えの件数の字（渡った searchLabel）だけ出す。今の字から新しい数に見える字を作らない
  const count = stale ? searchLabel : searching ? (searchLabel ?? `${entries.length} 件見つかりました`) : undefined;
  const narrow = manager === true || self;
  const empty = <Empty title="見つかりませんでした">{emptyHint ?? EMPTY_HINT}</Empty>;
  return (
    <section className="k-root k-page k-me-page k-inv-page" aria-labelledby="log-title">
      <header className="k-page-head">
        <h1 id="log-title">記録</h1>
        <p className="k-page-sub">
          {manager === null ? <SkelBar w="half" /> : self ? SUB_SELF : manager ? SUB_MANAGER : SUB_ALL}
        </p>
      </header>
      {manager === null ? null : (
        <div className="k-f10w-tools">
          <SearchBox query={query} {...(onSearch ? { onSearch } : {})} />
          {narrow ? null : (
            <div className="k-f10w-chips" role="group" aria-label="札で絞る">
              {LOG_TABS.map((t) => (
                <button
                  key={t.key}
                  type="button"
                  className="k-f10w-chip"
                  aria-pressed={tab === t.key}
                  {...(t.inert ? inert : onTab ? { onClick: () => onTab(tab === t.key ? null : t.key) } : {})}
                >
                  {t.label}
                </button>
              ))}
            </div>
          )}
          {filterNote ? (
            <p className="k-inv-sub">
              {filterNote.text}{" "}
              <Button variant="outlined" size="sm" onClick={filterNote.onClear} aria-label={filterNote.clearLabel}>
                外す
              </Button>
            </p>
          ) : null}
        </div>
      )}
      {content !== undefined ? (
        content
      ) : status === "failed" ? (
        <>
          <ErrorState code={PAGE_ERROR.loadFailed} acts={[onRetry ?? noop]} />
          {onRetry ? (
            <Button variant="outlined" onClick={onRetry}>
              もう一度読む
            </Button>
          ) : null}
        </>
      ) : status === "empty" ? (
        stale ? (
          <div {...staleMark(true)}>{empty}</div>
        ) : (
          empty
        )
      ) : (
        <div className="k-inv-body">
          {count !== undefined ? (
            <p className="k-inv-sub" {...staleMark(stale)}>
              {count}
            </p>
          ) : null}
          <ul className="k-f10w-entries" {...staleMark(stale)}>
            {entries.map((e) => (
              <Entry key={e.id} e={e} onRestore={onRestore} restoring={restoring} note={restoreNote} />
            ))}
          </ul>
          {more ? (
            <>
              {more.failed ? <p className="k-inv-sub">{MORE_FAILED}</p> : null}
              <Button variant="outlined" onClick={more.onClick} disabled={more.busy} aria-busy={more.busy || undefined}>
                続きを読む
              </Button>
            </>
          ) : null}
          <p className="k-inv-sub">{self ? NOTE_SELF : manager ? NOTE_MANAGER : NOTE_ALL}</p>
        </div>
      )}
    </section>
  );
}
