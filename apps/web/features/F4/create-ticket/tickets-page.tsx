"use client";
// チケットの画面の入口（K-60・画面 tickets・道 /tickets）。作る面（?new=1・K-224）と一覧（K-251・features/F4/ticket-list）を切り替える。
//   作るの入口：左のメニューの「チケットを作る」（外枠・K-138）・空の箱の「＋ チケットを作る」・URL の印 ?new=1（再読み込みでも開いたまま）。
//   書けるグループが 1 つも無い人（閲覧のみ）には「作る」を出さない（口も 403）。PC をつないでいなくても作れる（D-127.8）
//   一覧の口の答えは作る面の選択肢に使わない（親の候補は作る面が一覧の口の q で引く・K-224）
//   作る面は道の ?draft=<id>（下書きから開く・K-1470）ごとに作り直す（key）。作り直したときは先読みの下書きの一覧を渡さず読み直させる（K-1472）。
//   作るの入口と閉じるは道の draft を消す（［チケットを作る］はいつも空から・閉じた道は /tickets・D-128.180・D-128.183）
//   一覧には URL の印 ?scope=<グループ>（グループの一覧）と ?open=<番号>（右に開く詳細）を渡す（K-252）
import { useQueryClient, type QueryClient } from "@tanstack/react-query";
import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ErrorState, Loading } from "@/components/k";
import { PAGE_ERROR, errorCodeOf } from "@/components/k/error-of";
import { call } from "@/lib/api/call";
import { USABLE_MEMBERS_QUERY, usablePeople } from "@/lib/api/usable-members";
import { viewReady } from "@/features/F7/list-slots";
import { getToken } from "@/lib/api/client";
import { me } from "@/lib/auth/ext";
import { TicketListPage } from "../ticket-list/list-page";
import type { ListView } from "../ticket-list/use-ticket-list";
import { TICKET_KINDS_KEY } from "../items/use-ticket-fields";
import { PRIORITIES_KEY } from "@/features/F9/settings/use-priorities";
import { CreateHead } from "./create-head";
import { prefetchCreateMasters } from "./create-masters";
import { CreateTicket, seedParent, type Choices, type CreateSeed, type KindChoice } from "./create-ticket";
import { todayJst } from "./create-parts";
import { readDraftList } from "./draft";
import { seedDue } from "./seed-due";
import { ONCE, fetchScopes } from "./ticket-shell";
import { ShellFrame } from "./shell-host";

/** 失敗を答えの形にする（同時に呼んだ口のうち、どれが落ちても残りを待ってから順に見る） */
const settle = <T,>(p: Promise<T>): Promise<{ ok: true; value: T } | { ok: false; error: unknown }> =>
  p.then(
    (value) => ({ ok: true as const, value }),
    (error: unknown) => ({ ok: false as const, error }),
  );

/** 作る画面のログイン切れ（正本 E-PAGE-009・D-128.184 の ⑦）。作る画面は書きかけを自動で残さないので、全画面共通の
 *  E-PAGE-005（書きかけは残っている）は使わない。作る画面の外のログイン切れは PAGE_ERROR.sessionExpired のまま（K-1473） */
export const CREATE_EXPIRED = "E-PAGE-009";

/** 優先度のマスタを読む（K-1426 の useTicketPriorities と同じ口・同じ答えの形。作る面の入口で先に読み始める・K-1427） */
async function readPriorities(): Promise<unknown[]> {
  let r;
  try {
    r = await call("listTicketPriorities", { screenId: "tickets" });
  } catch {
    throw Object.assign(new Error("network"), { result: null });
  }
  if (!r.ok) throw Object.assign(new Error(r.code), { result: r });
  return (r.data ?? []) as unknown as unknown[];
}

type Load =
  { state: "loading" } | { state: "error"; code: string } | { state: "ok"; choices: Choices; writable: boolean };

export async function loadChoices(qc: QueryClient): Promise<Load> {
  // 最初の読み込みの口は全部同時に呼ぶ（前の答えを待たない・K-235）：本人（外枠と同じ鍵 ["me"]・口を 2 回呼ばない）・
  //   グループ（外枠と同じ問い合わせ・K-138）・種別・人・書きかけの一覧（本人が分かる前に呼んでおき、作る面が続きを選ぶ）
  const drafts = readDraftList();
  //   状態のマスタとマイルストーン（K-1442）も同じ段で先読みする。失敗を投げない（作る面ごと止めず、欄ごとに読めない形にする）
  // 優先度のマスタ（K-1427）：失敗したキャッシュを欄が自分から読み直さない（読み直すのは「もう一度読む」を押したときだけ）
  qc.setQueryDefaults(PRIORITIES_KEY, { retry: false, retryOnMount: false, refetchOnMount: false });
  const [who, scopes, kinds, members] = await Promise.all([
    settle(qc.fetchQuery({ queryKey: ["me"], queryFn: me, ...ONCE })),
    settle(fetchScopes(qc, "tickets")),
    call("listTicketKinds", { screenId: "tickets" }),
    call("listMembers", { query: USABLE_MEMBERS_QUERY, screenId: "tickets" }),
    prefetchCreateMasters(qc),
    // 優先度の失敗で作る面ごと止めない（prefetchQuery は投げない・欄ごとの読めない形にする）
    qc.prefetchQuery({ queryKey: PRIORITIES_KEY, queryFn: readPriorities, retry: false, staleTime: Infinity }),
  ]);
  // 4 つの口のどれかが落ちて鍵が捨てられていれば（401 で notifyUnauthorized が鍵を捨てた）、落ちた物の status や番号より先に
  //   ログイン切れにする（401 で読み込み中の問い合わせが消されると status の無い CancelledError で落ちるため・K-1473）
  if ([who, scopes, kinds, members].some((r) => !r.ok) && getToken() === null)
    return { state: "error", code: CREATE_EXPIRED };
  // 本人と本人の会社（下書きの写しの鍵・H1）。分からないうちは作る面を出さない（写しを読まない・書かない）
  if (!who.ok) {
    // 入っていない（401）は入り直しへ（lib/auth/ext が鍵と写しを捨てる）。ほかは「読み込めませんでした」
    const status = (who.error as { status?: number }).status;
    return { state: "error", code: status === 401 ? CREATE_EXPIRED : PAGE_ERROR.loadFailed };
  }
  if (!scopes.ok) {
    const r = (scopes.error as { result?: Parameters<typeof errorCodeOf>[0] }).result;
    return { state: "error", code: r ? errorCodeOf(r) : PAGE_ERROR.loadFailed };
  }
  for (const r of [kinds, members]) if (!r.ok) return { state: "error", code: errorCodeOf(r) };
  if (!kinds.ok || !members.ok) return { state: "error", code: PAGE_ERROR.loadFailed };
  // 種別の口の答えは項目の表（K-569 の useTicketKinds）と同じ鍵に置く（追加項目は各種別の fields・同じ口を 2 回呼ばない・K442-UI-026）
  const kindRows = kinds.data as unknown as (KindChoice & { fields?: unknown })[];
  qc.setQueryData(
    TICKET_KINDS_KEY,
    kindRows.map((k) => ({
      id: k.id,
      name: k.name,
      color_key: k.color_key ?? null,
      fields: Array.isArray(k.fields) ? k.fields : [],
    })),
  );
  const all = scopes.value.rows;
  const writableIds = new Set(scopes.value.writable);
  return {
    state: "ok",
    writable: writableIds.size > 0,
    choices: {
      workspace: String(who.value.tenant_id),
      member: String(who.value.member_id),
      drafts,
      scopes: all
        .filter((s) => writableIds.has(s.id))
        .map((s) => ({ id: s.id, name: s.name, ticket_prefix: s.ticket_prefix ?? null })),
      kinds: kindRows.map((k) => ({
        id: k.id,
        name: k.name,
        color_key: k.color_key ?? null,
        body_template: k.body_template ?? null,
      })),
      // 担当者に選べるのは、抜けていない・止められていない会社の人だけ（口が切る前に絞る・K-1676）
      members: usablePeople(members.data).map((m) => ({ id: m.id, display_name: m.display_name })),
    },
  };
}

/** 先読みの下書きの一覧を外した選択肢（作り直した作る面は一覧の口を読み直す・K-1472） */
const withoutDrafts = (c: Choices): Choices => {
  const rest = { ...c };
  delete rest.drafts;
  return rest;
};

const withNew = (open: boolean) => {
  const u = new URL(window.location.href);
  if (open) u.searchParams.set("new", "1");
  else u.searchParams.delete("new");
  u.searchParams.delete("draft");
  // 日の小窓から開いた印（K-1961）は閉じたら外す（次に「作る」を押したとき、前の日と題名が入らない）
  if (!open && u.searchParams.has("due")) ["due", "title"].forEach((k) => u.searchParams.delete(k));
  window.history.replaceState(null, "", `${u.pathname}${u.search}`);
};

/** ?view= の読み：all、または区画が本物の見え方（F7 の viewReady が true）ならその名前、それ以外は mine（K-600） */
const viewOf = (raw: string | null): ListView => {
  if (raw === "all") return "all";
  if ((raw === "overview" || raw === "calendar" || raw === "gantt") && viewReady(raw)) return raw;
  return "mine";
};

/** 作る面が開いていれば作る面（K-224）、それ以外は一覧（K-251）。書けるグループが無い人には作る面を出さず一覧のまま */
export function TicketsPage({ openNew }: { openNew: boolean }) {
  const [open, setOpen] = useState(openNew);
  const params = useSearchParams();
  const view = viewOf(params.get("view"));
  const scope = params.get("scope");
  const openNumber = params.get("open") || null;
  // 道の印（K-453 の空の一覧のおすすめ・詳細の「子を足す」）：題名と、uuid の形の親だけを受ける
  const seedTitle = params.get("title") ?? undefined;
  const seedParentId = seedParent(params.getAll("parent"));
  const seedDueOn = seedDue(params.getAll("due"), todayJst());
  const seed = useMemo<CreateSeed>(
    () => ({
      ...(seedTitle ? { title: seedTitle } : {}),
      ...(seedParentId ? { parent: seedParentId } : {}),
      ...(scope ? { scope } : {}),
      ...(seedDueOn ? { due: seedDueOn } : {}),
    }),
    [seedTitle, seedParentId, scope, seedDueOn],
  );
  // 外枠は根に残り、同じ /tickets の頁は移っても作り直されない（K-1341）。作る面の開き閉じを道の ?new に従わせる：
  //   外から ?new が付いた・外れた（左のメニューの［チケット］・戻る・進む）ときだけ open を合わせる（描きの中で前の値と比べる）。
  //   show が出す replaceState の変わりは、show が先に open を替えているので同じ値になり、一覧を二重に作らない
  const hasNew = params.has("new");
  const [seenNew, setSeenNew] = useState(hasNew);
  if (seenNew !== hasNew) {
    setSeenNew(hasNew);
    setOpen(hasNew);
  }
  const show = useCallback((v: boolean) => {
    setOpen(v);
    withNew(v);
  }, []);
  if (!open) return <TicketListPage view={view} scope={scope} open={openNumber} onCreate={() => show(true)} />;
  return (
    <ShellFrame
      screen="tickets"
      crumbs={[{ label: "チケット", href: "/tickets" }, { label: "作る" }]}
      onCreate={() => show(true)}
    >
      <CreateBody show={show} seed={seed} draft={params.get("draft")} />
    </ShellFrame>
  );
}

function CreateBody({ show, seed, draft }: { show: (v: boolean) => void; seed: CreateSeed; draft: string | null }) {
  const [ready, setReady] = useState(false);
  const [load, setLoad] = useState<Load>({ state: "loading" });
  const [expired, setExpired] = useState(false);
  const qc = useQueryClient();
  const here = "/tickets?new=1";

  useEffect(() => {
    if (!getToken()) window.location.replace(`/login?next=${encodeURIComponent(here)}`);
    else setReady(true);
  }, []);
  const reload = useCallback(() => {
    setLoad({ state: "loading" });
    void loadChoices(qc).then((l) => {
      if (l.state === "error" && (l.code === CREATE_EXPIRED || l.code === PAGE_ERROR.sessionExpired)) setExpired(true);
      setLoad(l);
    });
  }, [qc]);
  useEffect(() => {
    if (ready) reload();
  }, [ready, reload]);
  // 書けるグループが無い人は一覧に戻す（作る面を出さない）
  useEffect(() => {
    if (load.state === "ok" && !load.writable) show(false);
  }, [load, show]);

  /** 読み込んだときの作る面の鍵。替わったら（別の下書きを開いた）先読みの一覧の答えを使わない（K1472-UI-017） */
  const key = draft ?? "new";
  const firstKey = useRef<string | null>(null);
  if (load.state === "ok" && firstKey.current === null) firstKey.current = key;

  // ログインを確かめる間も、選ぶ物を読む間と同じ形（帯と余白のある本文の中の棒）。外枠の本文へ棒を直に置かない（K-1576・K-1630）
  if (!ready)
    return (
      <div className="k-root k-create-page">
        <CreateHead loading />
        <div className="k-create-body">
          <Loading />
        </div>
      </div>
    );
  if (expired)
    return <ErrorState code={CREATE_EXPIRED} heading={1} acts={[`/login?next=${encodeURIComponent(here)}`]} />;
  // 作る面：読み込み中と読めなかったときは空の保存の状態の帯を先に出し、読めたら作る面が帯ごと描く（K-224・D-144.8・K-442）
  return (
    <div className="k-root k-create-page">
      {load.state === "ok" ? (
        <CreateTicket
          key={key}
          choices={key === firstKey.current ? load.choices : withoutDrafts(load.choices)}
          seed={seed}
          onCreated={(id) => window.location.assign(`/tickets/${id}`)}
          onClose={() => show(false)}
          onExpired={() => setExpired(true)}
        />
      ) : (
        <>
          <CreateHead save={{ kind: "none" }} loading />
          <div className="k-create-body">
            {load.state === "loading" ? <Loading /> : <ErrorState code={load.code} acts={[reload]} />}
          </div>
        </>
      )}
    </div>
  );
}
