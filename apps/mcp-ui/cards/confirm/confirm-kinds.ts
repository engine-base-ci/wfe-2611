// K-1521 確かめのカード：道具ごとの題・説明・値・押す字・押せない理由・送った後（純粋・React も器も読まない）。
//   下書きの形は各道具の葉の md のまま（K-1526 の draft・can_apply・changes・impact・draft_token／K-1529 の戻す／
//   K-1531 の preview・handovers・current／K-1533 の request／K-1538 の招く〈draft に tool も input も無い〉）。
//   形の振り分け（状態・断り・押した答え）は confirm-shape.ts。字は 11_tickets/K-1521.md の「道具ごと」の表と下絵 cf-* のまま。

export type Rec = Readonly<Record<string, unknown>>;
export type Variant = "primary" | "outlined" | "danger";

/** 道具ごとの関数が読む物。draft は structuredContent.draft・input は draft.input（招くは draft そのもの）か入力の args */
export interface KindCtx {
  readonly tool: string;
  readonly draft: Rec | null;
  readonly input: Rec;
  /** 下書きの labels（id や値 → 名前）。下書きが無い（入力の args から読む）時は null＝名前の無い id は出さない */
  readonly labels: Readonly<Record<string, string>> | null;
  /** 日本の今日（YYYY-MM-DD） */
  readonly today: string;
}

/** 値の 1 行（src は「直しました」を比べる入力の欄・形を返す前に外す） */
export interface RawFact {
  readonly label: string;
  readonly value: string;
  readonly before?: string;
  readonly mark?: { readonly tone: "fixed" | "bad"; readonly text: string };
  readonly src?: string;
}

export interface Target {
  readonly path: string;
  readonly query?: readonly (readonly [string, string])[];
}

export interface Press {
  readonly label: string;
  readonly sending: string;
  readonly variant: Variant;
  readonly fail: string;
}

export interface DoneShape {
  readonly badge: { readonly tone: "success" | "warning"; readonly text: string };
  readonly facts: readonly RawFact[];
  /** 送った後の字（time は押した時の日本の「MM/DD HH:mm」） */
  readonly sent: (time: string) => string;
  readonly open: Target;
  /** 番号の横に出す題名（答えの data に題名が無い時・依頼を受けるの「〈番号〉 〈題名〉」） */
  readonly itemTitle?: string;
}

export interface Kind {
  readonly title: (c: KindCtx) => string;
  readonly sub: string;
  readonly facts: (c: KindCtx) => readonly RawFact[];
  /** 押す主の操作。戻す 2 つは下書きが無いので null */
  readonly press: (c: KindCtx) => Press | null;
  /** 押せない理由（欄の誤りより先に当てる）。押せるなら null */
  readonly block: (c: KindCtx) => string | null;
  /** 題名と期限の欄の誤り（作る・依頼を受ける）を押す前に出すか */
  readonly checksFields: boolean;
  readonly open: (c: KindCtx) => Target;
  readonly done: (c: KindCtx, data: Rec) => DoneShape;
  readonly call: (c: KindCtx) => { name: string; arguments: Record<string, unknown> } | null;
  /** プランの断りの〈プランの字〉 */
  readonly plan: string;
  /** 届かない時の〈まだの字〉 */
  readonly pending: string;
  /** 出し直しの字の〈直す・渡す・…〉 */
  readonly verb: string;
  /** 依頼の道具（開けない時の字と探す先） */
  readonly request: boolean;
}

export const ME = "あなた";
export const LOG = `記録：${ME}（Claude から）が`;
export const INVALID_WHY = "まだ作れません。題名と期限を会話で Claude に伝えるか、Kaname で開いて直してください";

// ---------------------------------------------------------------- 読み取りの小さな道具

export const isRec = (v: unknown): v is Rec => typeof v === "object" && v !== null && !Array.isArray(v);
export const str = (v: unknown): string | null => (typeof v === "string" ? v : null);
export const rec = (v: unknown): Rec | null => (isRec(v) ? v : null);
export const arr = (v: unknown): readonly unknown[] => (Array.isArray(v) ? v : []);
export const filled = (v: unknown): string | null => {
  const s = str(v);
  return s !== null && s !== "" ? s : null;
};

const WEEK = ["日", "月", "火", "水", "木", "金", "土"] as const;
const DATE_ONLY = /^(\d{4})-(\d{2})-(\d{2})$/;
const JST_MS = 9 * 60 * 60 * 1000;

/** 日本の日付（YYYY-MM-DD）。日付だけの字はそのまま・時刻つきは日本の暦に直す。読めなければ null */
export function jstDay(v: string): string | null {
  if (DATE_ONLY.test(v)) return v;
  const ms = Date.parse(v);
  if (Number.isNaN(ms)) return null;
  return new Date(ms + JST_MS).toISOString().slice(0, 10);
}

export const todayOf = (now: Date): string => new Date(now.getTime() + JST_MS).toISOString().slice(0, 10);

/** 「M/D（曜）」（前 0 なし）。読めない字はそのまま */
export function dayText(v: string): string {
  const d = jstDay(v);
  const m = d === null ? null : DATE_ONLY.exec(d);
  if (!m) return v;
  const [y, mo, da] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const w = WEEK[new Date(Date.UTC(y, mo - 1, da)).getUTCDay()] ?? "";
  return `${mo}/${da}（${w}）`;
}

/** 日本の時刻「MM/DD HH:mm」 */
export function timeText(at: Date): string {
  const s = new Date(at.getTime() + JST_MS).toISOString();
  return `${s.slice(5, 7)}/${s.slice(8, 10)} ${s.slice(11, 16)}`;
}

/** id の値：labels の名前・無ければ「—」・null と空は「なし」 */
function idText(v: unknown, labels: Readonly<Record<string, string>>): string {
  const s = filled(v);
  if (s === null) return "なし";
  return labels[s] ?? "—";
}

/** 欄の値の字（欄の名前で書き方を決める） */
export function fieldText(field: string, v: unknown, labels: Readonly<Record<string, string>>): string {
  if (v === null || v === undefined || v === "") return "なし";
  if (field.endsWith("_on") || field.endsWith("_due")) return typeof v === "string" ? dayText(v) : String(v);
  if (field.endsWith("_id")) return idText(v, labels);
  if (field === "estimate_minutes" || field === "actual_minutes") return `${String(v)} 分`;
  const s = typeof v === "string" ? v : String(v);
  return labels[s] ?? s;
}

/** id の欄の 1 行。下書きが無い（labels null）時は出さない（名前の無い id は出さない） */
function idFact(label: string, field: string, c: KindCtx): RawFact[] {
  if (c.labels === null) return [];
  return [{ label, value: idText(c.input[field], c.labels), src: field }];
}

function dueFact(label: string, field: string, c: KindCtx): RawFact[] {
  const s = filled(c.input[field]);
  return [{ label, value: s === null ? "なし" : dayText(s), src: field }];
}

const textFact = (label: string, v: unknown, src?: string): RawFact[] => {
  const s = filled(v);
  return s === null ? [] : [{ label, value: s, ...(src ? { src } : {}) }];
};

// ---------------------------------------------------------------- チケットの道具に共通の物

const ticketOf = (c: KindCtx): Rec | null => rec(c.draft?.["ticket"]);
export const numberOf = (c: KindCtx): string | null => filled(ticketOf(c)?.["number"]) ?? filled(c.input["number"]);

function ticketTitle(prefix: string, fallback: string) {
  return (c: KindCtx): string => {
    const t = filled(ticketOf(c)?.["title"]);
    return t === null ? fallback : `${prefix}：${t}`;
  };
}

const ticketIdOf = (c: KindCtx): string | null => filled(ticketOf(c)?.["id"]) ?? filled(c.input["ticket_id"]);
const ticketOpen = (c: KindCtx): Target => {
  const id = ticketIdOf(c);
  return { path: id === null ? "/tickets" : `/tickets/${id}` };
};

export const canApplyBlock = (c: KindCtx): string | null =>
  c.draft !== null && c.draft["can_apply"] === false ? (str(c.draft["reason"]) ?? "") : null;

export const press = (label: string, sending: string, fail: string, variant: Variant = "primary"): Press => ({
  label,
  sending,
  variant,
  fail,
});

/** K-1526 の 5 つ：下書きの input＋direct＋同じ合言葉（口の冪等で二重にしない） */
const callWithToken = (c: KindCtx) => {
  if (c.draft === null) return null;
  const input = rec(c.draft["input"]) ?? {};
  const token = str(c.draft["draft_token"]);
  return { name: c.tool, arguments: { ...input, direct: true, ...(token === null ? {} : { draft_token: token }) } };
};
/** K-1531・K-1533：下書きの input＋direct（二度押しは口の 409） */
const callDirect = (c: KindCtx) => {
  if (c.draft === null) return null;
  return { name: c.tool, arguments: { ...(rec(c.draft["input"]) ?? {}), direct: true } };
};

export const T_PEND = "まだ何も変わっていません";

// ---------------------------------------------------------------- 作る・依頼を受けるの値

function createFacts(c: KindCtx, title: unknown): RawFact[] {
  return [
    { label: "題名", value: str(title) ?? "", src: "title" },
    ...idFact("担当者", "assignee_member_id", c),
    ...dueFact("期限", "due_on", c),
    ...idFact("グループ", "scope_id", c),
  ];
}

const createDoneFacts = (c: KindCtx): RawFact[] => [
  ...idFact("担当者", "assignee_member_id", c),
  ...dueFact("期限", "due_on", c),
  ...idFact("グループ", "scope_id", c),
];

// ---------------------------------------------------------------- 直す

const FIELD_NAMES: Readonly<Record<string, string>> = {
  due_on: "期限",
  start_on: "始める日",
  priority: "優先",
  kind_id: "種別",
  stage_id: "段",
  stage_key: "段",
  milestone_id: "マイルストーン",
  estimate_minutes: "見込み",
  actual_minutes: "実績",
  parent_ticket_id: "親",
  scope_id: "グループ",
  title: "題名",
};

/** 欄の画面の名前：決まった欄は表・fields.<追加項目の id> は labels の追加項目の名前（無ければ「追加項目」・K-1595）・どれでもなければ「項目」
 *  （中の欄名は出さない・answer=ea868b127e32） */
export const fieldName = (field: string, labels: Readonly<Record<string, string>>): string =>
  FIELD_NAMES[field] ?? (field.startsWith("fields.") ? (labels[field.slice("fields.".length)] ?? "追加項目") : "項目");

function changeFacts(c: KindCtx): RawFact[] {
  const labels = c.labels ?? {};
  const changes = arr(c.draft?.["changes"]).filter(isRec);
  if (changes.length > 0) {
    return changes.flatMap((ch) => {
      const field = str(ch["field"]);
      if (field === null) return [];
      return [
        {
          label: fieldName(field, labels),
          before: fieldText(field, ch["before"], labels),
          value: fieldText(field, ch["after"], labels),
          src: field,
        },
      ];
    });
  }
  // 変わる所が無い（cf-nochange）・下書きが無い：入力の値に「（今のまま）」
  return Object.keys(c.input).flatMap((field) => {
    const name = FIELD_NAMES[field];
    if (name === undefined) return [];
    if (field.endsWith("_id") && c.labels === null) return [];
    const v = fieldText(field, c.input[field], labels);
    return [{ label: name, value: c.draft === null ? v : `${v}（今のまま）`, src: field }];
  });
}

const changedNames = (c: KindCtx): string =>
  arr(c.draft?.["changes"])
    .filter(isRec)
    .map((ch) => {
      const f = str(ch["field"]) ?? "";
      return fieldName(f, c.labels ?? {});
    })
    .join("・");

// ---------------------------------------------------------------- 消す

const CHILDREN: Readonly<Record<string, string>> = {
  move: "上のチケットへ移す",
  cascade: "子と孫も消す",
  detach: "つながりを外して残す",
};

function deleteFacts(c: KindCtx): RawFact[] {
  const impact = rec(c.draft?.["impact"]);
  if (impact === null) return [];
  const n = typeof impact["descendants"] === "number" ? impact["descendants"] : 0;
  const until = filled(impact["restorable_until"]);
  const how = str(c.input["children"]);
  return [
    { label: "子と孫", value: n === 0 ? "なし" : `${n} 件` },
    ...(n > 0 && how !== null ? [{ label: "子の扱い", value: CHILDREN[how] ?? how, src: "children" }] : []),
    ...(until === null ? [] : [{ label: "戻せる期限", value: dayText(until) }]),
  ];
}

// ---------------------------------------------------------------- 渡す

const handPreview = (c: KindCtx): Rec | null => rec(c.draft?.["preview"]);
const nameOf = (v: unknown): string | null => filled(rec(v)?.["name"]);

function handTarget(c: KindCtx): { value: string | null; why: string | null } {
  const pv = handPreview(c);
  const labels = c.labels ?? {};
  const scopeId = filled(c.input["to_scope_id"]);
  if (scopeId !== null) {
    const g = arr(pv?.["groups"])
      .filter(isRec)
      .find((x) => x["id"] === scopeId);
    const name = nameOf(g) ?? labels[scopeId] ?? null;
    if (pv === null) return { value: name === null ? null : `${name}（グループ）`, why: null };
    return g === undefined
      ? {
          value: name === null ? "—" : `${name}（グループ）`,
          why: "選んだ相手には渡せません（渡せる人の中にいません）。会話で別の相手を伝えてください",
        }
      : { value: `${name ?? "—"}（グループ）`, why: null };
  }
  const memberId = filled(c.input["to_member_id"]);
  if (memberId === null) return { value: null, why: null };
  if (pv === null) return { value: labels[memberId] ?? null, why: null };
  const cand = arr(pv["candidates"])
    .filter(isRec)
    .find((x) => x["id"] === memberId);
  if (cand === undefined) {
    const name = labels[memberId];
    return name === undefined
      ? { value: "—", why: "選んだ相手には渡せません（渡せる人の中にいません）。会話で別の相手を伝えてください" }
      : {
          value: `${name}（外れたメンバー）`,
          why: `${name}さんはこのワークスペースから外れたため、渡せません。会話で別の相手を伝えてください`,
        };
  }
  const name = nameOf(cand) ?? labels[memberId] ?? "—";
  const group = nameOf(cand["group"]);
  const value = group === null ? name : `${name}（${group}）`;
  if (cand["self"] === true) return { value, why: "自分には渡せません。会話で別の相手を伝えてください" };
  if (cand["state"] === "suspended")
    return { value, why: `${name}さんは止まっているため、渡せません。会話で別の相手を伝えてください` };
  if (cand["state"] === "invited")
    return { value, why: `${name}さんは招待中のため、渡せません。会話で別の相手を伝えてください` };
  return { value, why: null };
}

function handDue(c: KindCtx): string | null {
  return filled(c.input["reply_due"]) ?? filled(handPreview(c)?.["default_reply_due"]);
}

function handFacts(c: KindCtx): RawFact[] {
  const to = handTarget(c).value;
  const due = handDue(c);
  return [
    ...(to === null
      ? []
      : [{ label: "相手", value: to, src: c.input["to_scope_id"] ? "to_scope_id" : "to_member_id" }]),
    ...textFact("一言", c.input["reason"], "reason"),
    ...(due === null ? [] : [{ label: "期限", value: dayText(due), src: "reply_due" }]),
  ];
}

const BLOCKED: Readonly<Record<string, string>> = {
  ai_running: "AI の実行（承認）が終わってから渡してください",
  approval: "AI の実行（承認）が終わってから渡してください",
  closed: "完了した・消したチケットは渡せません",
};

function handBlock(c: KindCtx): string | null {
  const pv = handPreview(c);
  if (pv === null) return null;
  const kind = str(c.input["kind"]);
  const kinds = arr(pv["kinds"]);
  if (kind !== null && !kinds.includes(kind)) return "このチケットでは、この操作はできません";
  const blocked = str(pv["blocked"]);
  if (blocked === "waiting") {
    const who = nameOf(rec(pv["waiting"])?.["to"]) ?? "相手";
    return `いま${who}さんの返事を待っています。先にその渡しを取り消してください`;
  }
  if (blocked !== null) return BLOCKED[blocked] ?? "このチケットでは、この操作はできません";
  return handTarget(c).why;
}

// ---------------------------------------------------------------- 答える

const handoverOf = (c: KindCtx): Rec | undefined =>
  arr(c.draft?.["handovers"])
    .filter(isRec)
    .find((h) => h["id"] === c.input["handover_id"]);
const declines = (c: KindCtx): boolean => c.input["decision"] === "decline";

// ---------------------------------------------------------------- 依頼

const requestOf = (c: KindCtx): Rec | null => rec(c.draft?.["request"]);
const requestTitle = (c: KindCtx): string | null => filled(requestOf(c)?.["title"]);
const requestHead = (prefix: string) => (c: KindCtx) => {
  const t = requestTitle(c);
  return t === null ? prefix : `${prefix}：${t}`;
};
const requestOpen = (c: KindCtx): Target => {
  const id = filled(c.input["id"]);
  return { path: id === null ? "/requests" : `/requests/${id}` };
};
const requestFact = (c: KindCtx): RawFact[] => textFact("依頼", requestTitle(c));

// ---------------------------------------------------------------- 招く

const ROLES: Readonly<Record<string, string>> = {
  member: "メンバー",
  manager: "マネージャー",
  viewer: "閲覧のみ",
  requester: "取引先",
};

function inviteFacts(c: KindCtx): RawFact[] {
  const emails = arr(c.input["emails"]).filter((e): e is string => typeof e === "string");
  const role = str(c.input["role_key"]);
  const scope = nameOf(c.input["scope"]);
  const guest = nameOf(c.input["guest_group"]);
  const group = scope ?? (guest === null ? null : `${guest}（ゲスト）`);
  const first = emails[0];
  return [
    ...(first === undefined
      ? []
      : [
          {
            label: "宛て",
            value: emails.length === 1 ? first : `${first} ほか ${emails.length - 1} 人`,
            src: "emails",
          },
        ]),
    ...(role === null ? [] : [{ label: "役割", value: ROLES[role] ?? role, src: "role_key" }]),
    ...(group === null ? [] : [{ label: "グループ", value: group, src: "scope" }]),
    ...textFact("一言", c.input["message"], "message"),
  ];
}

function inviteCall(c: KindCtx) {
  if (c.draft === null) return null;
  const d = c.draft;
  const scopeId = filled(rec(d["scope"])?.["id"]);
  const guestId = filled(rec(d["guest_group"])?.["id"]);
  const message = filled(d["message"]);
  const args: Record<string, unknown> = {
    emails: arr(d["emails"]),
    role_key: d["role_key"],
    ...(scopeId === null ? {} : { scope_id: scopeId }),
    ...(scopeId === null && guestId !== null ? { guest_group_id: guestId } : {}),
    ...(message === null ? {} : { message }),
    ...(d["request_id"] === undefined || d["request_id"] === null ? {} : { request_id: d["request_id"] }),
  };
  return { name: "send_invitations", arguments: args };
}

// ---------------------------------------------------------------- 道具の表

const noBlock = canApplyBlock;

const restore = (): Kind => ({
  title: () => "戻しました",
  sub: "戻すと記録に「あなた（Claude から）」と残ります",
  facts: () => [],
  press: () => null,
  block: () => null,
  checksFields: false,
  open: ticketOpen,
  done: (c) => ({
    badge: { tone: "success", text: "戻しました" },
    facts: [],
    sent: (t) => `${LOG}戻した・${t}`,
    open: ticketOpen(c),
  }),
  call: () => null,
  plan: "チケットを戻せません",
  pending: T_PEND,
  verb: "戻す",
  request: false,
});

export const KINDS: Readonly<Record<string, Kind>> = {
  create_ticket: {
    title: () => "チケットを作る",
    sub: `作ると${ME}の名前で作られ、記録に「${ME}（Claude から）」と残ります`,
    facts: (c) => createFacts(c, c.input["title"]),
    press: () => press("作る", "作っています…", "作れませんでした"),
    block: canApplyBlock,
    checksFields: true,
    open: (c) => ({
      path: "/tickets",
      query: [
        ["new", "1"],
        ["title", str(c.input["title"]) ?? ""],
      ],
    }),
    done: (c, data) => {
      const id = filled(c.input["assignee_member_id"]);
      const who = id === null || c.labels === null ? undefined : c.labels[id];
      const bell = who === undefined ? "" : `${who}さんに鈴で知らせました。`;
      const newId = filled(data["id"]);
      return {
        badge: { tone: "success", text: "作りました" },
        facts: createDoneFacts(c),
        sent: (t) => `${bell}${LOG}作った・${t}`,
        open: { path: newId === null ? "/tickets" : `/tickets/${newId}` },
      };
    },
    call: callWithToken,
    plan: "チケットを作れません",
    pending: "チケットはまだできていません",
    verb: "作る",
    request: false,
  },
  update_ticket: {
    title: ticketTitle("直す", "チケットを直す"),
    sub: `直すと記録に「${ME}（Claude から）」と変わった所が残ります`,
    facts: changeFacts,
    press: () => press("直す", "直しています…", "直せませんでした"),
    block: noBlock,
    checksFields: false,
    open: ticketOpen,
    done: (c) => ({
      badge: { tone: "success", text: "直しました" },
      facts: changeFacts(c),
      sent: (t) => `${LOG}${changedNames(c)}を変えた・${t}`,
      open: ticketOpen(c),
    }),
    call: callWithToken,
    plan: "チケットを直せません",
    pending: T_PEND,
    verb: "直す",
    request: false,
  },
  update_ticket_body: {
    title: ticketTitle("本文を書く", "チケットの本文を書く"),
    sub: `書くと記録に「${ME}（Claude から）」と残ります`,
    facts: (c) =>
      typeof c.input["version"] === "number"
        ? [{ label: "本文", value: `版 ${c.input["version"]} に重ねて書きます` }]
        : [],
    press: () => press("書く", "書いています…", "書けませんでした"),
    block: noBlock,
    checksFields: false,
    open: ticketOpen,
    done: (c) => ({
      badge: { tone: "success", text: "書きました" },
      facts: [],
      sent: (t) => `${LOG}本文を書いた・${t}`,
      open: ticketOpen(c),
    }),
    call: callWithToken,
    plan: "チケットの本文を書けません",
    pending: T_PEND,
    verb: "本文を書く",
    request: false,
  },
  complete_ticket: {
    title: ticketTitle("完了にする", "チケットを完了にする"),
    sub: `完了にすると記録に「${ME}（Claude から）」と残ります`,
    facts: () => [],
    press: () => press("完了にする", "完了にしています…", "完了にできませんでした"),
    block: noBlock,
    checksFields: false,
    open: ticketOpen,
    done: (c) => ({
      badge: { tone: "success", text: "完了にしました" },
      facts: [],
      sent: (t) => `${LOG}完了にした・${t}`,
      open: ticketOpen(c),
    }),
    call: callWithToken,
    plan: "チケットを完了にできません",
    pending: T_PEND,
    verb: "完了にする",
    request: false,
  },
  delete_ticket: {
    title: ticketTitle("消す", "チケットを消す"),
    sub: `消すと 30 日の間は Kaname で戻せます。記録に「${ME}（Claude から）」と残ります`,
    facts: deleteFacts,
    press: () => press("消す", "消しています…", "消せませんでした", "danger"),
    block: noBlock,
    checksFields: false,
    open: ticketOpen,
    done: (c, data) => {
      const until = filled(data["restorable_until"]) ?? filled(rec(c.draft?.["impact"])?.["restorable_until"]);
      return {
        badge: { tone: "success", text: "消しました" },
        facts: [],
        sent: (t) => (until === null ? `${LOG}消した・${t}` : `${dayText(until)}までは Kaname で戻せます`),
        open: ticketOpen(c),
      };
    },
    call: callWithToken,
    plan: "チケットを消せません",
    pending: T_PEND,
    verb: "消す",
    request: false,
  },
  restore_ticket_version: restore(),
  restore_ticket_items: restore(),
  create_ticket_handover: {
    title: ticketTitle("渡す", "チケットを渡す"),
    sub: `渡すと相手に Kaname の帯と鈴で届き、記録に「${ME}（Claude から）」と残ります`,
    facts: handFacts,
    press: () => press("渡す", "渡しています…", "渡せませんでした"),
    block: (c) => canApplyBlock(c) ?? handBlock(c),
    checksFields: false,
    open: ticketOpen,
    done: (c, data) => {
      const name = nameOf(data["to"]) ?? nameOf(data["to_scope"]) ?? handTarget(c).value ?? "相手";
      const due = filled(data["reply_due"]) ?? handDue(c);
      return {
        badge: { tone: "warning", text: "返事待ち" },
        facts: [{ label: "相手", value: name }, ...(due === null ? [] : [{ label: "期限", value: dayText(due) }])],
        sent: () => `${name}さんに渡しました。受ける・断るの返事は Kaname の鈴で届きます。取り消し・催促は Kaname で`,
        open: ticketOpen(c),
      };
    },
    call: callDirect,
    plan: "チケットを渡せません",
    pending: T_PEND,
    verb: "渡す",
    request: false,
  },
  answer_ticket_handover: {
    title: (c) =>
      ticketTitle(declines(c) ? "渡しを断る" : "渡しを受ける", declines(c) ? "渡しを断る" : "渡しを受ける")(c),
    sub: "答えると渡した人に鈴で届きます",
    facts: (c) => {
      const h = handoverOf(c);
      return [
        ...textFact("渡した人", nameOf(h?.["from"])),
        ...textFact("一言", h?.["reason"]),
        ...(declines(c) ? textFact("断る理由", c.input["decline_reason"], "decline_reason") : []),
      ];
    },
    press: (c) =>
      declines(c)
        ? press("断る", "送っています…", "断れませんでした", "danger")
        : press("受ける", "送っています…", "受けられませんでした"),
    block: (c) => {
      const own = canApplyBlock(c);
      if (own !== null) return own;
      if (c.draft === null) return null;
      const h = handoverOf(c);
      return h === undefined || h["state"] !== "waiting"
        ? "この渡しはもう決まっています（受けた・断った・取り消された）"
        : null;
    },
    checksFields: false,
    open: ticketOpen,
    done: (c) => {
      const from = nameOf(handoverOf(c)?.["from"]);
      return {
        badge: { tone: "success", text: declines(c) ? "断りました" : "受けました" },
        facts: [],
        sent: () => (from === null ? "渡した人に鈴で知らせました" : `${from}さんに鈴で知らせました`),
        open: ticketOpen(c),
      };
    },
    call: callDirect,
    plan: "渡しに答えられません",
    pending: T_PEND,
    verb: "答える",
    request: false,
  },
  update_ticket_guest_shares: {
    title: ticketTitle("ゲストに見せる", "ゲストに見せる"),
    sub: "見せるとゲストのグループの人がこのチケットを見られます",
    facts: (c) => {
      const names = (field: string): RawFact[] => {
        const ids = arr(c.input[field]).filter((x): x is string => typeof x === "string");
        if (ids.length === 0 || c.labels === null) return [];
        const labels = c.labels;
        return [
          {
            label: field === "add" ? "見せる" : "外す",
            value: ids.map((i) => labels[i] ?? "—").join("・"),
            src: field,
          },
        ];
      };
      return [...names("add"), ...names("remove")];
    },
    press: () => press("見せる", "変えています…", "変えられませんでした", "danger"),
    block: noBlock,
    checksFields: false,
    open: ticketOpen,
    done: (c) => ({
      badge: { tone: "success", text: "変えました" },
      facts: [],
      sent: (t) => `${LOG}見せる相手を変えた・${t}`,
      open: ticketOpen(c),
    }),
    call: callDirect,
    plan: "ゲストに見せる相手を変えられません",
    pending: T_PEND,
    verb: "見せる",
    request: false,
  },
  accept_client_request: {
    title: requestHead("依頼を受ける"),
    sub: `作ると${ME}の名前で作られ、記録に「${ME}（Claude から）」と残ります`,
    facts: (c) => createFacts(c, str(c.input["title"]) ?? requestTitle(c)),
    press: () => press("受ける", "受けています…", "受けられませんでした"),
    block: canApplyBlock,
    checksFields: true,
    open: requestOpen,
    done: (c, data) => {
      const id = filled(data["ticket_id"]);
      const num = filled(data["number"]);
      const title = str(c.input["title"]) ?? requestTitle(c);
      return {
        badge: { tone: "success", text: "受けました" },
        facts: createDoneFacts(c),
        sent: () => `${num ?? "チケット"} を作りました。取引先に受けたことが届きます`,
        open: { path: id === null ? "/tickets" : `/tickets/${id}` },
        ...(title === null ? {} : { itemTitle: title }),
      };
    },
    call: callDirect,
    plan: "依頼を受けられません",
    pending: T_PEND,
    verb: "受ける",
    request: true,
  },
  decline_client_request: {
    title: requestHead("依頼を断る"),
    sub: "断る理由は取引先に届きます（取引先の画面とメール）",
    facts: (c) => [...requestFact(c), ...textFact("断る理由", c.input["reason"], "reason")],
    press: () => press("断る", "断っています…", "断れませんでした", "danger"),
    block: noBlock,
    checksFields: false,
    open: requestOpen,
    done: (c) => ({
      badge: { tone: "success", text: "断りました" },
      facts: [],
      sent: () => "取引先に届きました",
      open: requestOpen(c),
    }),
    call: callDirect,
    plan: "依頼を断れません",
    pending: T_PEND,
    verb: "断る",
    request: true,
  },
  reply_client_request: {
    title: requestHead("依頼に返事する"),
    sub: "返事は取引先に届きます（取引先の画面とメール）",
    facts: (c) => [...requestFact(c), ...textFact("返事", c.input["body"], "body")],
    press: () => press("送る", "送っています…", "送れませんでした"),
    block: noBlock,
    checksFields: false,
    open: requestOpen,
    done: (c) => ({
      badge: { tone: "success", text: "送りました" },
      facts: [],
      sent: () => "取引先に届きました",
      open: requestOpen(c),
    }),
    call: callDirect,
    plan: "依頼に返事できません",
    pending: T_PEND,
    verb: "返事する",
    request: true,
  },
  invite_members: {
    title: () => "メールで招く",
    sub: `送ると相手にメールが届きます。記録に「${ME}（Claude から）」と残ります`,
    facts: inviteFacts,
    press: () => press("送る", "送っています…", "送れませんでした"),
    block: () => null,
    checksFields: false,
    open: () => ({ path: "/members" }),
    done: (c, data) => {
      const n = Array.isArray(data["invitations"]) ? data["invitations"].length : arr(c.input["emails"]).length;
      return {
        badge: { tone: "success", text: "送りました" },
        facts: [],
        sent: () => `${n} 人に招待のメールを送りました。招待中は Kaname の人の並びで見られます`,
        open: { path: "/members" },
      };
    },
    call: inviteCall,
    plan: "人を招けません",
    pending: T_PEND,
    verb: "招く",
    request: false,
  },
};

/** 題名と期限の欄の誤り（押す前に出す）。印つきの値と、誤りが在るか */
export function checkFields(facts: readonly RawFact[], c: KindCtx): { facts: RawFact[]; bad: boolean } {
  let bad = false;
  const out = facts.map((f): RawFact => {
    if (f.src === "title" && f.value.trim() === "") {
      bad = true;
      return { ...f, value: "", mark: { tone: "bad", text: "空です" } };
    }
    const due = f.src === "due_on" ? filled(c.input["due_on"]) : null;
    const day = due === null ? null : jstDay(due);
    if (day !== null && day < c.today) {
      bad = true;
      return { ...f, mark: { tone: "bad", text: "過ぎた日です" } };
    }
    return f;
  });
  return { facts: out, bad };
}
