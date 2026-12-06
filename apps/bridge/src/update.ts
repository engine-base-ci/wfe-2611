// 自動更新（T-B-06・D-109）。署名が入るまでの間、Bridge が自分で新しい版を受け取って入れ替える。顧客は何もしない。
//   いつ見るか：起動時・1 時間ごと・Kaname に「この Bridge は古い」と言われたとき（checkNow）
//   受け取る：Kaname に聞いた場所から裏で受け取り、指紋（sha256）と大きさが目録と合うときだけ使う。合わなければ捨てる
//   入れ替える：仕事を動かしていない間だけ。mac は .app を丸ごと入れ替えて立ち上げ直す／win はインストーラを黙って走らせる
//   入れ替えられない（書けない場所・配布物でない起動）なら、入れ替えず「入れ直してください」と案内する
//   Apple の署名が入ったら electron-updater の正式な方式に戻す（D-109.7）
import { createHash } from "node:crypto";
import { spawn } from "node:child_process";
import {
  accessSync,
  constants,
  createWriteStream,
  mkdirSync,
  readdirSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { basename, dirname, join } from "node:path";
import { ask } from "./proc";
import { BRIDGE_UA } from "./ua";

export const BUNDLE_ID = "com.enginebase.kaname.bridge";
const HOUR_MS = 60 * 60_000;
const IDLE_POLL_MS = 5_000;
const DOWNLOAD_TIMEOUT_MS = 10 * 60_000;

export interface UpdateInfo {
  version: string;
  name: string;
  url: string;
  sha256: string;
  size: number;
}

/** 版の番号を数として比べる（0.260928.1530 > 0.1.0）。a が新しければ true */
export function newer(a: string, b: string): boolean {
  const pa = a.split(".").map((x) => Number.parseInt(x, 10));
  const pb = b.split(".").map((x) => Number.parseInt(x, 10));
  if (pa.some(Number.isNaN) || pb.some(Number.isNaN)) return false;
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const x = pa[i] ?? 0;
    const y = pb[i] ?? 0;
    if (x !== y) return x > y;
  }
  return false;
}

/** Kaname に聞く。新しい版が無い・配布していない・その OS の中身が無いなら null */
export async function fetchLatest(
  apiBase: string,
  os: "mac" | "win",
  arch: "arm64" | "x64",
  current: string,
  /** つないだ PC の印（K-57・D-128.137）。新しい版を見る口は、ログインした人か PC の印でしか呼べない */
  deviceToken?: string | null,
): Promise<UpdateInfo | null> {
  const r = await fetch(`${apiBase}/api/v1/bridge/releases/latest?os=${os}&arch=${arch}`, {
    signal: AbortSignal.timeout(15_000),
    headers: deviceToken ? { "x-bridge-session": deviceToken, "user-agent": BRIDGE_UA } : {},
  });
  if (!r.ok) throw new Error(`Kaname が ${r.status}`);
  const j = (await r.json()) as {
    data?: { released?: boolean; version?: string; update?: Omit<UpdateInfo, "version"> | null };
  };
  const d = j.data;
  if (!d?.released || !d.version || !d.update || !newer(d.version, current)) return null;
  const u = d.update;
  if (
    !/^[0-9a-f]{64}$/.test(u.sha256) ||
    !Number.isInteger(u.size) ||
    u.size <= 0 ||
    !/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(u.name)
  )
    return null;
  return {
    version: d.version,
    name: u.name,
    url: new URL(u.url, `${apiBase}/`).toString(),
    sha256: u.sha256,
    size: u.size,
  };
}

/**
 * 受け取って指紋と大きさを確かめる。合えば置いた場所を返す。合わなければ消して投げる（中途半端なものを残さない）
 */
export async function download(u: UpdateInfo, dir: string, headers: Record<string, string> = {}): Promise<string> {
  mkdirSync(dir, { recursive: true });
  const dest = join(dir, u.name);
  const part = `${dest}.part`;
  rmSync(part, { force: true });
  const r = await fetch(u.url, { signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS), headers });
  if (!r.ok || !r.body) throw new Error(`受け取れませんでした（${r.status}）`);
  const hash = createHash("sha256");
  let size = 0;
  const out = createWriteStream(part);
  try {
    for await (const chunk of r.body as unknown as AsyncIterable<Uint8Array>) {
      size += chunk.length;
      if (size > u.size) throw new Error("大きさが目録と合いません");
      hash.update(chunk);
      if (!out.write(chunk)) await new Promise<void>((res) => out.once("drain", () => res()));
    }
    await new Promise<void>((res, rej) => out.end((e?: Error | null) => (e ? rej(e) : res())));
    if (size !== u.size) throw new Error("大きさが目録と合いません");
    if (hash.digest("hex") !== u.sha256) throw new Error("指紋が目録と合いません");
  } catch (e) {
    out.destroy();
    rmSync(part, { force: true });
    throw e;
  }
  renameSync(part, dest);
  return dest;
}

/** 動いている .app の場所（…/Kaname Bridge.app）。配布物でない起動（electron dist/main.js）なら null */
export function appBundleOf(execPath: string): string | null {
  const macos = dirname(execPath);
  const contents = dirname(macos);
  const bundle = dirname(contents);
  return basename(macos) === "MacOS" && basename(contents) === "Contents" && bundle.endsWith(".app") ? bundle : null;
}

/** その場所を丸ごと入れ替えられるか（親に書けて、中身にも書ける） */
export function canReplace(bundle: string): boolean {
  try {
    accessSync(dirname(bundle), constants.W_OK);
    accessSync(bundle, constants.W_OK);
    return true;
  } catch {
    return false;
  }
}

/** 受け取った zip を展開し、中の .app が Kaname Bridge のその版であることを確かめる。展開した .app の場所を返す */
export async function unpackMac(zip: string, version: string, into: string): Promise<string> {
  rmSync(into, { recursive: true, force: true });
  mkdirSync(into, { recursive: true });
  const x = await ask("/usr/bin/ditto", ["-x", "-k", zip, into], { timeoutMs: 120_000 });
  if (x.code !== 0) throw new Error("受け取った中身を開けませんでした");
  const app = readdirSync(into).find((f) => f.endsWith(".app"));
  if (!app) throw new Error("受け取った中身に Bridge がありません");
  const path = join(into, app);
  const plist = join(path, "Contents", "Info.plist");
  const read = async (key: string) =>
    (await ask("/usr/bin/plutil", ["-extract", key, "raw", "-o", "-", plist], { timeoutMs: 10_000 })).stdout.trim();
  if ((await read("CFBundleIdentifier")) !== BUNDLE_ID)
    throw new Error("受け取った中身が Kaname Bridge ではありません");
  if ((await read("CFBundleShortVersionString")) !== version) throw new Error("受け取った中身の版が目録と合いません");
  return path;
}

const q = (s: string): string => `'${s.replace(/'/g, `'\\''`)}'`;

/**
 * いまの Bridge が終わるのを待って .app を入れ替え、立ち上げ直す手順（sh）。
 * 入れ替えに失敗したら元に戻して元の版を立ち上げる（Bridge が無くなる状態を作らない）
 */
export function replaceScript(o: {
  pid: number;
  target: string;
  source: string;
  backup: string;
  relaunch: string[];
}): string {
  const relaunch = o.relaunch.map(q).join(" ");
  return [
    "#!/bin/sh",
    `PID=${o.pid}; OLD=${q(o.target)}; NEW=${q(o.source)}; BAK=${q(o.backup)}`,
    // 終わるのを待つ（最大 60 秒。終わらなければ何もしない＝いまの版が動き続ける）。ゾンビは終わったものとみなす
    'alive() { kill -0 "$PID" 2>/dev/null && [ "$(ps -o stat= -p "$PID" 2>/dev/null | cut -c1)" != "Z" ]; }',
    'i=0; while alive; do sleep 0.2; i=$((i+1)); [ "$i" -gt 300 ] && exit 1; done',
    // 新しい版は先に元の版の隣（同じディスク）へ全部写し、写し終えてから名前の付け替え 2 回で入れ替える。
    // 写している途中で止まっても元の版は手つかず（欠けた .app を残さない）。付け替えに失敗したら退けた版を戻す
    'STAGE="$OLD.incoming"; rm -rf "$STAGE" "$BAK"',
    'if /usr/bin/ditto "$NEW" "$STAGE"; then',
    '  mv "$OLD" "$BAK" && mv "$STAGE" "$OLD" && rm -rf "$BAK" "$NEW"',
    '  [ -d "$OLD" ] || mv "$BAK" "$OLD"',
    'else rm -rf "$STAGE"; fi',
    relaunch,
    "",
  ].join("\n");
}

export interface UpdaterDeps {
  apiBase: string;
  currentVersion: string;
  platform: NodeJS.Platform;
  arch: string;
  execPath: string;
  isPackaged: boolean;
  /** 受け取ったものを置く場所（userData の下） */
  dir: string;
  /** 仕事を動かしているか（動かしている間は入れ替えない） */
  isBusy: () => boolean;
  onNote: (text: string) => void;
  /** 入れ替えの手順を走らせたあと、自分を終える */
  quit: () => void;
  /** 入れ替えの後に立ち上げ直す手順（既定は open）。テストで差す */
  relaunch?: (bundle: string) => string[];
  /** 入れ替えを待つ相手の pid（既定は自分）。テストで差す */
  pid?: number;
  /** つないだ PC の印（K-57）。無ければ新しい版を見に行かない（まだつないでいない） */
  deviceToken?: () => string | null;
  /** 試験だけ：入れ替えの手順・インストーラを起こす（既定は切り離して起こす） */
  launch?: (file: string, args: string[]) => void;
}

/** 「最新に置き換える」の答え（K-1511）。この PC の口 POST /update が状態コードに分ける */
export type UpdateNow =
  | { ok: true; state: "latest" }
  | { ok: true; state: "updating"; version: string }
  | { ok: false; reason: "blocked" | "not_connected" | "unreachable"; message: string };
export type ReplaceResult = UpdateNow | { ok: false; reason: "other_account" | "bad_code"; message: string };
export interface UpdateStep {
  text: string;
  state: "todo" | "now" | "done" | "failed";
}
/** 置き換えの進み（GET /update-progress） */
export interface UpdateProgress {
  running: boolean;
  version: string | null;
  steps: UpdateStep[];
  message: string | null;
}
export const IDLE_PROGRESS: UpdateProgress = { running: false, version: null, steps: [], message: null };
export const UPDATE_TEXT = {
  notConnected:
    "この PC の Bridge がまだつながっていないので、最新の版を確かめられません。Kaname の画面からもう一度押してください",
  unreachable: "Kaname に届かないので、最新の版を確かめられません。ネットワークを確かめてからもう一度押してください",
  unsupported: "この PC の OS には置き換える版がありません。Kaname の画面から入れ直してください",
  waitJob: "いまの仕事が終わってから置き換えます",
  launchFailed: "置き換えを始められませんでした。Kaname の画面から入れ直してください",
} as const;

export interface Updater {
  checkNow: () => Promise<void>;
  /** 今すぐ最新を確かめ、新しければ受け取りを始めて updating をすぐ返す（走っている間の 2 回目は同じ版の updating） */
  updateNow: () => Promise<UpdateNow>;
  progress: () => UpdateProgress;
  stop: () => void;
}

/** 中身の誤り（指紋・大きさ・中身が別物・版違い・開けない）。受け取りが途中で切れたのとは分ける */
const BAD_CONTENT = /指紋|大きさ|Kaname Bridge ではありません|版が目録|開けません|Bridge がありません/;
const defaultLaunch = (file: string, args: string[]): void => {
  spawn(file, args, { detached: true, stdio: "ignore" }).unref();
};

export function startUpdater(d: UpdaterDeps): Updater {
  const os = d.platform === "darwin" ? "mac" : d.platform === "win32" ? "win" : null;
  const arch = d.arch === "arm64" ? "arm64" : "x64";
  const launch = d.launch ?? defaultLaunch;
  /** 走っている 1 本（受け取り→入れ替え）。走っている間は新しく始めない */
  let active: { version: string; done: Promise<void> } | null = null;
  /** Kaname に聞いている最中の答え（続けて押しても聞くのは 1 回） */
  let deciding: Promise<UpdateNow> | null = null;
  let prog: UpdateProgress = IDLE_PROGRESS;
  let told = new Set<string>();
  let stopped = false;
  const note = (key: string, text: string) => {
    if (told.has(key)) return;
    told.add(key);
    d.onNote(text);
  };
  const waitIdle = async () => {
    while (!stopped && d.isBusy()) await new Promise((r) => setTimeout(r, IDLE_POLL_MS));
  };
  const steps = (get: UpdateStep["state"], swap: UpdateStep["state"], v: string): UpdateStep[] => [
    { text: `最新（v${v}）を受け取る`, state: get },
    { text: "置き換えて開き直す", state: swap },
  ];
  const setProg = (p: UpdateProgress): void => {
    prog = p;
  };

  /** 入れ替えられないなら理由（受け取りにも行かない） */
  const blocker = (u: UpdateInfo): string | null => {
    if (!d.isPackaged) return `新しい版（${u.version}）があります。開発中の起動なので入れ替えません`;
    if (os !== "mac") return null;
    const bundle = appBundleOf(d.execPath);
    if (!bundle) return `新しい版（${u.version}）があります。開発中の起動なので入れ替えません`;
    if (!canReplace(bundle))
      return `新しい版（${u.version}）があります。この場所には書けないので、Kaname の画面から入れ直してください`;
    return null;
  };

  const badMessage = (m: string): string => `受け取った中身を確かめられなかったので使いませんでした（${m}）`;
  /** 受け取って確かめる。合わなければ進みを failed にして null（いまの版のまま） */
  const fetchFile = async (u: UpdateInfo, token: string | null): Promise<string | null> => {
    try {
      // PC の印は Kaname 自身の置き場にだけ渡す（別の置き場の URL には送らない）
      const own = token && new URL(u.url).origin === new URL(d.apiBase).origin;
      const file = await download(u, d.dir, own ? { "x-bridge-session": token, "user-agent": BRIDGE_UA } : {});
      return file;
    } catch (e) {
      const m = e instanceof Error ? e.message : "不明";
      if (BAD_CONTENT.test(m)) {
        note(`bad-${m}`, `新しい版を受け取りましたが、確かめられなかったので使いませんでした（${m}）`);
        setProg({ ...prog, running: false, steps: steps("failed", "todo", u.version), message: badMessage(m) });
      } else {
        // 新しい版があると分かってから受け取りが途中で切れた。黙って次の機会を待たず、1 回知らせる（G-15）
        note(
          `cut-${u.version}`,
          `新しい版（${u.version}）の受け取りが途中で止まりました。いまの版のまま動き、次の機会にもう一度受け取ります（${m}）`,
        );
        setProg({
          ...prog,
          running: false,
          steps: steps("failed", "todo", u.version),
          message: `受け取りが途中で止まりました。もう一度押してください（${m}）`,
        });
      }
      return null;
    }
  };

  /** 受け取って確かめたものを、仕事をしていない間に入れ替える。起こせなければ進みを failed にして終えない */
  const apply = async (u: UpdateInfo, file: string): Promise<void> => {
    const bundle = appBundleOf(d.execPath);
    let source: string | null;
    try {
      source = os === "mac" && bundle ? await unpackMac(file, u.version, join(d.dir, `app-${u.version}`)) : null;
    } catch (e) {
      const m = e instanceof Error ? e.message : "不明";
      note(`bad-${m}`, `新しい版を受け取りましたが、確かめられなかったので使いませんでした（${m}）`);
      return setProg({ ...prog, running: false, steps: steps("failed", "todo", u.version), message: badMessage(m) });
    }
    const busy = d.isBusy();
    setProg({ ...prog, steps: steps("done", "now", u.version), message: busy ? UPDATE_TEXT.waitJob : null });
    await waitIdle();
    if (stopped) return;
    try {
      if (source && bundle) {
        const script = join(d.dir, "replace.sh");
        const relaunch = (d.relaunch ?? ((b) => ["/usr/bin/open", "-n", b]))(bundle);
        // 退ける先は元の版の隣（同じディスク＝名前の付け替えで済む。受け取りの置き場は起動のたびに消すので使わない）
        writeFileSync(
          script,
          replaceScript({ pid: d.pid ?? process.pid, target: bundle, source, backup: `${bundle}.previous`, relaunch }),
          { mode: 0o755 },
        );
        launch("/bin/sh", [script]);
      } else {
        // 1 クリックのインストーラ（人に選ばせない・管理者権限なし）を黙って走らせ、終わったら立ち上げさせる
        launch(file, ["/S", "--force-run"]);
      }
    } catch {
      return setProg({
        ...prog,
        running: false,
        steps: steps("done", "failed", u.version),
        message: UPDATE_TEXT.launchFailed,
      });
    }
    d.onNote(`新しい版（${u.version}）に入れ替えます。すぐに立ち上がり直します`);
    d.quit();
  };

  /** 受け取り→入れ替えの 1 本を始める（失敗したら次にもう一度押せるように空ける） */
  const begin = (u: UpdateInfo, token: string | null): void => {
    setProg({ running: true, version: u.version, steps: steps("now", "todo", u.version), message: null });
    const done = (async () => {
      try {
        const file = await fetchFile(u, token);
        if (file && !stopped) await apply(u, file);
      } finally {
        if (!prog.running || stopped) active = null;
      }
    })();
    active = { version: u.version, done };
  };

  /** Kaname に聞いて決める。新しければ 1 本を始めて updating */
  const running = (): UpdateNow | null => (active ? { ok: true, state: "updating", version: active.version } : null);
  const decide = async (): Promise<UpdateNow> => {
    const now = running();
    if (now) return now;
    if (!os) return { ok: false, reason: "blocked", message: UPDATE_TEXT.unsupported };
    const token = d.deviceToken ? d.deviceToken() : null;
    if (d.deviceToken && !token) return { ok: false, reason: "not_connected", message: UPDATE_TEXT.notConnected };
    let u: UpdateInfo | null;
    try {
      u = await fetchLatest(d.apiBase, os, arch, d.currentVersion, token);
    } catch (e) {
      const m = e instanceof Error ? e.message : "";
      return /^Kaname が (401|403|410)$/.test(m)
        ? { ok: false, reason: "not_connected", message: UPDATE_TEXT.notConnected }
        : { ok: false, reason: "unreachable", message: UPDATE_TEXT.unreachable };
    }
    if (!u) return { ok: true, state: "latest" };
    if (stopped) return { ok: true, state: "latest" };
    const again = running(); // 聞いている間に見回りが始めていたら、その 1 本
    if (again) return again;
    const why = blocker(u);
    if (why) return { ok: false, reason: "blocked", message: why };
    begin(u, token);
    return { ok: true, state: "updating", version: u.version };
  };
  const updateNow = (): Promise<UpdateNow> => {
    const now = running();
    if (now) return Promise.resolve(now);
    deciding ??= decide().finally(() => (deciding = null));
    return deciding;
  };
  /** 見回り（起動時・1 時間ごと・古いと言われたとき）。つながらないだけなら黙って次の機会に。入れ替えられない訳は 1 回知らせる */
  const checkNow = async (): Promise<void> => {
    if (!os || stopped) return;
    const r = await updateNow();
    if (!r.ok && r.reason === "blocked") note(`skip-${r.message}`, r.message);
    await active?.done;
  };
  // 立ち上がった＝前の入れ替えは済んだか諦めた。受け取った残り（zip・展開したもの・手順）を片づける（約 100MB を残さない）
  rmSync(d.dir, { recursive: true, force: true });
  // 前の入れ替えの途中で止まった残り（写しかけの .incoming・退けた .previous）も片づける。いま動いている版が正
  const installed = os === "mac" ? appBundleOf(d.execPath) : null;
  if (installed && d.isPackaged)
    for (const x of [`${installed}.incoming`, `${installed}.previous`]) rmSync(x, { recursive: true, force: true });
  void checkNow();
  const t = setInterval(() => void checkNow(), HOUR_MS);
  return {
    checkNow,
    updateNow,
    progress: () => ({ ...prog, steps: prog.steps.map((s) => ({ ...s })) }),
    stop: () => {
      stopped = true;
      clearInterval(t);
      told = new Set();
    },
  };
}

/** つないでから置き換える（この PC の口 POST /update）。つないでいれば接続コードを使わずに置き換える */
export async function replaceAndConnect(
  deps: {
    connected: () => boolean;
    claim: (code: string) => Promise<{ ok: true } | { ok: false; message: string; reason?: "other_account" }>;
    updater: Pick<Updater, "updateNow">;
  },
  code?: string,
): Promise<ReplaceResult> {
  if (deps.connected()) return deps.updater.updateNow();
  if (!code) return { ok: false, reason: "not_connected", message: UPDATE_TEXT.notConnected };
  const c = await deps.claim(code);
  if (!c.ok)
    return { ok: false, reason: c.reason === "other_account" ? "other_account" : "bad_code", message: c.message };
  return deps.updater.updateNow();
}
