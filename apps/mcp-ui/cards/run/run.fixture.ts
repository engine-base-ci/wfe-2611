// K-1522「Claude の中のカード：実行の進み」の試験の材料（切る段で書いた・carry）。実装は読まない・試験だけが読む。
//   カードに届く道具の答え（K-1532 の getTicketClaudeRun の体 { data: ClaudeRunView }・K-1516 の toResult が structuredContent にそのまま写す）を組む。
//   断りの答えは K-1516 の toResult の形：isError true・structuredContent { status, code, field?, details? }・text は利用者に見せる正本の文。
//   時刻はどれも日本の暦の 2026-12-06 10:42〜10:49（UTC 01:42〜01:49）。カードは日本の時刻で出す（試験は台の時間帯を UTC にして確かめる）。

export const TICKET_ID = "11111111-1111-4111-8111-111111111119";
export const RUN_ID = "22222222-2222-4222-8222-222222222222";
export const RUN_ID_NEW = "33333333-3333-4333-8333-333333333333";
export const ME = { id: "44444444-4444-4444-8444-444444444444", name: "高本" };
export const OTHER = { id: "55555555-5555-4555-8555-555555555555", name: "佐藤" };
export const WEB = "https://kaname.test";

/** 日本の暦の 2026-12-06 の時刻（"10:42" → ISO の UTC） */
export const at = (hm: string): string => {
  const [h, m] = hm.split(":").map(Number) as [number, number];
  return new Date(Date.UTC(2026, 11, 6, h - 9, m, 0)).toISOString();
};

export const TITLE = "問い合わせ（山田様）に一次返信する";
export const NUMBER = "EG-119";

export const PROMPT =
  "EG-119「問い合わせ（山田様）に一次返信する」の実施事項を、Kaname の道具で進めてください。終わったら確認項目で確かめ、成果物と記録を Kaname に残して、承認を待ってください。";
export const STOP_TEXT = "EG-119 の仕事を止めてください";

export type Kind = "start" | "note" | "read" | "wrote" | "ask" | "result" | "failed" | "timeout" | "stop";
export interface Ev {
  at: string;
  kind: Kind;
  text: string;
}

export const EVENTS: readonly Ev[] = [
  { at: at("10:42"), kind: "start", text: "仕事を始めました" },
  { at: at("10:42"), kind: "read", text: "チケットの本文" },
  { at: at("10:43"), kind: "read", text: "問い合わせのメール（添付 1 件）" },
  { at: at("10:45"), kind: "wrote", text: "返信の下書き 1 版" },
  { at: at("10:45"), kind: "note", text: "下書き 1 版を書きました。値引きの条件を確かめています" },
];

export interface RunPart {
  id: string;
  status: string;
  step: number;
  by: { id: string; name: string };
  started_at: string;
  last_report_at: string | null;
  finished_at: string | null;
  stopped_reason: string | null;
  asking: string | null;
  events_total: number;
  events: readonly Ev[];
  result: { checks_ok: number; checks_total: number } | null;
}

export interface ViewShape {
  ticket: { id: string; number: string; title: string; stage: string; assignee: { id: string; name: string } | null };
  todo: { total: number; open: number; items: readonly { index: number; text: string; done: boolean }[] };
  checks: { total: number; items: readonly { id: string; title: string }[] };
  run: RunPart | null;
  busy: { run_id: string; agent: "pc" | "claude"; by: { id: string; name: string } } | null;
  can: { start: boolean; why: "role" | "stage" | "busy" | "empty" | null; stop: boolean };
}

export function view(over: Partial<ViewShape> = {}): ViewShape {
  return {
    ticket: { id: TICKET_ID, number: NUMBER, title: TITLE, stage: "doing", assignee: ME },
    todo: {
      total: 3,
      open: 3,
      items: [
        { index: 0, text: "問い合わせのメールと添付を読む", done: false },
        { index: 1, text: "返信の下書きを書く", done: false },
        { index: 2, text: "値引きの条件を決まりと照らす", done: false },
      ],
    },
    checks: {
      total: 2,
      items: [
        { id: "c1", title: "敬語と宛名が正しい" },
        { id: "c2", title: "値引きの条件が決まりと合う" },
      ],
    },
    run: null,
    busy: null,
    can: { start: true, why: null, stop: false },
    ...over,
  };
}

export function run(over: Partial<RunPart> = {}): RunPart {
  return {
    id: RUN_ID,
    status: "running",
    step: 1,
    by: ME,
    started_at: at("10:42"),
    last_report_at: at("10:45"),
    finished_at: null,
    stopped_reason: null,
    asking: null,
    events_total: EVENTS.length,
    events: EVENTS,
    result: null,
    ...over,
  };
}

/** 進んでいる（自分が頼んだ・止められる） */
export const running = (over: Partial<RunPart> = {}): ViewShape =>
  view({
    run: run(over),
    busy: { run_id: over.id ?? RUN_ID, agent: "claude", by: over.by ?? ME },
    can: { start: false, why: "busy", stop: true },
  });

/** 終わった実行（止めた・止まった・承認待ち）。頼み直せる */
export const ended = (over: Partial<RunPart>): ViewShape =>
  view({ run: run(over), busy: null, can: { start: true, why: null, stop: false } });

/** 道具の答え（成功）：structuredContent は API の答えの体そのまま */
export const ok = (v: unknown) => ({ isError: false, structuredContent: { data: v }, text: "" });

/** 道具の答え（断り）：K-1516 の toResult の形 */
export const refused = (status: number, code: string, text: string) => ({
  isError: true,
  structuredContent: { status, code },
  text,
});

export const PLAN_TEXT = "いまのプランでは使えません";
export const E503 = refused(503, "E-PAGE-003", "いま Kaname が応えません。少し待ってから、もう一度ためしてください");
export const E401 = refused(401, "invalid_token", "Kaname へのログインが切れました");
export const E403_PLAN = refused(403, "E-MCP-PLAN", PLAN_TEXT);
export const E403_STOP = refused(403, "E-RUN-010", "止められるのは頼んだ人とワークスペースの管理者だけです");
export const E409_ENDED = refused(409, "DECIDED", "この実行はもう終わっています");
export const E429 = refused(429, "E-RATE-001", "読み込みが多すぎます。1 分ほど待ってから、もう一度ためしてください");

/** run_stop の成功の答え（stopActionRun の体 { ok, run }・カードはこの中身を読まず run_get を読み直す） */
export const stopOk = () => ({
  isError: false,
  structuredContent: { ok: true, run: { id: RUN_ID, status: "stopped" } },
  text: "",
});

/** 字を流し込む試し（HTML として動かないこと） */
export const XSS = `<img src=x onerror="window.__xss=1"><script>window.__xss=2</script>`;
