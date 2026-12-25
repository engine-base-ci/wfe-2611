// Kaname Bridge ── 顧客 PC で動く実行器（D-015・D-055）。
// 作るのは 4 つだけ。AI そのものは作らない（本人のサブスクの Claude Code を起動する・D-047）:
//   1 つなぐ（接続コードを引き取って端末として登録）／2 受け取って返す（T-B-03）
//   3 見張る（bridge-guard・T-B-04）／4 鍵を解く（資格情報は参照 ID だけ受け取る・関門 C8・T-B-05）
// この版は 1 と 自己診断 まで。2〜4 は別チケット。
import { app, BrowserWindow, ipcMain, powerSaveBlocker, shell } from "electron";
import { createAwake } from "./awake";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { chmodSync, readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { startLocalServer } from "./local";
import { claimCode, defaultDeviceLabel, loadMachineId } from "./pairing";
import { chooseBrowserOnKaname } from "./browser-choice";
import { BRIDGE_PROTOCOL, startLoop, type Browser, type LoopControl, type LoopState } from "./loop";
import { stopCurrent, isRunning, warmShellPath, chromeState } from "./runner";
import { claudeChecks, installClaude, installProgress, type Check } from "./install-claude";
import { cancelLogin, startLogin, submitCode } from "./login";
import { IDLE_PROGRESS, replaceAndConnect, startUpdater, type Updater } from "./update";
import { browserCheck, findPlaywrightMcp } from "./browser";
import pkg, { version as VERSION } from "../package.json";
import { bridgeEnv } from "./env";
import { channelOf, DEV_PORT, PROD_PORT, targetOf } from "./channel";
import { BRIDGE_UA, windowUa } from "./ua";
import { statusOf, type Status } from "./status";
import { defaultBackends } from "./embed/backends";
import { createEngine } from "./embed/engine";
import { startEmbedWorker, type EmbedWorker } from "./embed/worker";

const run = promisify(execFile);
/** 開発用か本番か（配布物かどうか・D-191.3）。つなぎ先・口・保存場所・名前を分ける。本番の組み込みは package.json の kaname の欄（配る道が書く） */
const channel = channelOf(app.isPackaged);
const picked = targetOf(channel, (pkg as unknown as { kaname?: unknown }).kaname, bridgeEnv);
const target = picked.ok ? picked.target : null;
/** つなぎ先が決められない本番（組み込みが無い・https でない・この PC の中）は、つながずに窓に理由を出す */
const targetError = picked.ok ? null : picked.reason;
const APP_NAME = target?.appName ?? "Kaname Bridge";
const PORT = target?.port ?? (channel === "prod" ? PROD_PORT : DEV_PORT);
// 名前と保存場所は二重起動の鍵（requestSingleInstanceLock）より前に決める。鍵は保存場所ごと：開発用と本番は同時に 1 つずつ立つ
app.setName(APP_NAME);
app.setPath("userData", join(app.getPath("appData"), target?.dataDirName ?? APP_NAME));
/** つなぎ先（Kaname の口）。決められないときは空（輪・更新・この PC の口を立てない） */
const API_BASE = target?.apiBase ?? "";
const STATE_PATH = join(app.getPath("userData"), "bridge.json");
/** Kaname の画面。PC 版はこの窓に画面を出す（D-084.1）。段階 2 の本番の姿の最小形 */
const WEB_BASE = target?.webBase ?? "";

interface State {
  connected: boolean;
  deviceLabel: string;
  connectedAt?: string;
  /** 引き取りで 1 回だけ受け取った PC の印（"kpc_…"・K-57・D-128.137）。これを鍵に Kaname と話す（D-090）。
   *  前の形（sessions の id）を覚えていたら、Kaname が 410 を返して捨てさせる（つなぎ直す） */
  sessionId?: string;
  /** AI が使うブラウザ（D-119.2）。既定は本人の Chrome（Claude in Chrome） */
  browser?: Browser;
  /** Kaname がこの PC に付けた番号（生きている知らせの答えで覚える）。この PC の口 /ping が画面に返す。秘密ではない */
  deviceId?: string;
}
const BROWSERS: readonly Browser[] = ["chrome", "dedicated", "off"];
let updater: Updater | null = null;
let loop: LoopState = { alive: false, lastBeatAt: null, working: null, lastError: null, verify: null };
let loopCtl: LoopControl | null = null;
/** 本人の PC で検索の埋め込みを作る仕事（K-1613）。今の仕事の列とは別の道 */
let embedWorker: EmbedWorker | null = null;
/** この PC の口を開けなかった訳（EADDRINUSE など）。窓に出す */
let portError: string | null = null;
const readState = (): State => {
  try {
    return JSON.parse(readFileSync(STATE_PATH, "utf8")) as State;
  } catch {
    return { connected: false, deviceLabel: defaultLabel() };
  }
};
/** bridge.json は PC の印（kpc_…）を持つので、持ち主だけが読み書きできる形（0600）で書く。前の版が作った広い権限のファイルも直す */
const writeState = (s: State): void => {
  mkdirSync(dirname(STATE_PATH), { recursive: true, mode: 0o700 });
  writeFileSync(STATE_PATH, JSON.stringify(s, null, 2), { encoding: "utf8", mode: 0o600 });
  chmodSync(STATE_PATH, 0o600); // mode は新しく作るときだけ効く。今あるファイルも狭める
};
/** PC の名前の既定はこの PC のホスト名（D-128.174） */
const defaultLabel = (): string => defaultDeviceLabel();
/** 置き換えの口（updater は起動の後に立つ。立つ前に押されたら届かないと答える） */
const updaterNow = {
  updateNow: async () =>
    updater
      ? updater.updateNow()
      : ({
          ok: false,
          reason: "unreachable",
          message: "Bridge の準備が終わっていません。少し待ってからもう一度押してください",
        } as const),
};
/** 窓に出す状態（status.ts が決める。「つながっています」とは言わない・K-1511） */
const currentStatus = (): Status => {
  const st = readState();
  return statusOf({
    connected: st.connected,
    connectedAt: st.connectedAt ?? null,
    loop,
    targetError,
    portError,
    port: PORT,
  });
};
const sendAll = (ch: string, v: unknown): void => {
  for (const w of BrowserWindow.getAllWindows()) w.webContents.send(ch, v);
};
const pushStatus = (): void => sendAll("bridge:status", currentStatus());

/** いま覚えている鍵が Kaname でまだ通るか（通れば、この PC は別のアカウントでつながったまま） */
async function stillConnected(sessionId: string): Promise<boolean> {
  try {
    const r = await fetch(`${API_BASE}/api/v1/bridge/heartbeat`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-bridge-session": sessionId, "user-agent": BRIDGE_UA },
      body: JSON.stringify({ protocol: BRIDGE_PROTOCOL }),
      signal: AbortSignal.timeout(5000),
    });
    return r.ok;
  } catch {
    return false; // 確かめられないときは、つないでよい（Kaname に届かないならどのみち前の鍵は使えない）
  }
}

/** 1 つなぐ：接続コードを Kaname に渡して、この PC を端末として登録する。
 *  すでに別のアカウントでつながっている（前の鍵がまだ通る）なら、本人が「切り替える」を押したときだけつなぎ直す。
 *  黙って切り替えると、同じ PC のブラウザでログインした別のアカウントに Bridge が乗っ取られる（2026-09-28 実例） */
async function claim(
  code: string,
  allowSwitch = false,
): Promise<{ ok: true } | { ok: false; message: string; reason?: "other_account" }> {
  if (targetError) return { ok: false, message: targetError };
  const st = readState();
  if (!allowSwitch && st.connected && st.sessionId && (await stillConnected(st.sessionId)))
    return {
      ok: false,
      reason: "other_account",
      message:
        "この PC の Bridge は、すでに別のアカウントでつながっています。このアカウントに切り替えるなら「このアカウントに切り替える」を押してください",
    };
  // 引き取り（K-57）：契約の口 POST /api/v1/bridge/claim。返る PC の印は 1 回だけ。コードは捨てない（届かなければもう一度押せる）
  //   この PC の印（machine_id・D-128.174）を一緒に送る。同じ人が同じ PC でつなぎ直したときだけ、Kaname は前のつながりを切る
  const r = await claimCode(API_BASE, code, {
    label: st.deviceLabel,
    machineId: loadMachineId(app.getPath("userData")),
  });
  if (!r.ok) return r;
  writeState({ ...st, connected: true, connectedAt: new Date().toISOString(), sessionId: r.token });
  loopCtl?.beatNow(); // つないだ直後の確かめ（K-1510）を 60 秒待たずに受け取る
  pushStatus();
  return { ok: true };
}

/** 自己診断：Bridge が仕事をできる状態かを自分で確かめて、結果を画面に返す（手順 4）。
 *  Claude Code の 2 行（ある・ログインできている）は install-claude.ts の claudeChecks（electron を読まずに試せる） */
async function selfCheck(): Promise<Check[]> {
  const out: Check[] = [];
  const which = async (cmd: string) => {
    try {
      const r = await run(process.platform === "win32" ? "where" : "which", [cmd]);
      return r.stdout.trim().split("\n")[0] ?? "";
    } catch {
      return "";
    }
  };
  out.push(...(await claudeChecks()));
  const chrome =
    process.platform === "darwin"
      ? existsSync("/Applications/Google Chrome.app")
      : !!(await which("chrome")) || !!(await which("google-chrome"));
  out.push({
    name: "Chrome がある（本人のログイン済みプロファイルを使う）",
    ok: chrome,
    detail: chrome ? "あり" : "見つかりません",
  });
  out.push(browserCheck(readState().browser ?? "chrome", chrome, chromeState(), findPlaywrightMcp() !== null));
  out.push({ name: "Kaname につながる", ok: await reachable(), detail: API_BASE });
  if (embedWorker) out.push(embedWorker.health()); // 検索のモデル（K-1613）：まだ配られていない・使える・この PC では動かせない
  out.push({
    name: "資格情報を直接読まない",
    ok: true,
    detail: "預かり先の参照 ID だけを受け取る（関門 C8・実装は T-B-05）",
  });
  return out;
}
async function reachable(): Promise<boolean> {
  try {
    const r = await fetch(`${API_BASE}/health`);
    return r.ok;
  } catch {
    return false;
  }
}

function createWindow(): void {
  const win = new BrowserWindow({
    width: 560,
    height: 880,
    minWidth: 480,
    minHeight: 560,
    title: APP_NAME,
    webPreferences: { preload: join(__dirname, "preload.js"), contextIsolation: true, nodeIntegration: false },
  });
  win.webContents.setUserAgent(windowUa(win.webContents.getUserAgent())); // アプリの中だと画面が分かる印
  void win.loadFile(join(__dirname, "renderer", "index.html"));
  win.webContents.setWindowOpenHandler(({ url }) => {
    void shell.openExternal(url); // 外は既定のブラウザで開く（窓の中で外部サイトを開かない）
    return { action: "deny" };
  });
}

/** Kaname の画面をこの窓で開く（D-084.1）。UA に印が付くので、画面は「アプリの中」と分かる */
function openKaname(): void {
  const win = new BrowserWindow({ width: 1280, height: 860, title: "Kaname" });
  win.webContents.setUserAgent(windowUa(win.webContents.getUserAgent()));
  if (!WEB_BASE) return; // つなぎ先が決められない本番は開かない（窓に理由が出ている）
  void win.loadURL(`${WEB_BASE}/setup/bridge`);
}
ipcMain.handle("bridge:open-kaname", () => openKaname());
ipcMain.handle("bridge:state", () => ({
  ...readState(),
  apiBase: API_BASE,
  loop,
  running: isRunning(),
  channel,
  port: PORT,
  appName: APP_NAME,
  status: currentStatus(),
}));
ipcMain.handle("bridge:stop", () => stopCurrent());
ipcMain.handle("bridge:claim", (_e, code: string) => claim(String(code ?? "")));
ipcMain.handle("bridge:check", () => selfCheck());
ipcMain.handle("bridge:set-browser", async (_e, b: string) => {
  if (!BROWSERS.includes(b as Browser)) return { ok: false };
  // Kaname が正本（D-120.1）。先に Kaname の口（setBridgeBrowser・K-366）に送り、通ったら窓の値も変える。
  //   つながっていなければ変えない（どちらが本当か分からなくしない）
  const r = await chooseBrowserOnKaname(API_BASE, readState().sessionId, b);
  if (!r.ok) return r;
  writeState({ ...readState(), browser: b as Browser });
  return { ok: true };
});
ipcMain.handle("bridge:install-claude", () =>
  installClaude((st) => {
    for (const w of BrowserWindow.getAllWindows()) w.webContents.send("bridge:install-step", st);
  }),
);
ipcMain.handle("bridge:login-start", () => startLogin());
ipcMain.handle("bridge:login-code", (_e, code: string) => submitCode(code));
ipcMain.handle("bridge:login-cancel", () => {
  cancelLogin();
  return { ok: true };
});

// 画面のボタン 1 つで起こせるようにする（kaname-bridge://）。インストーラが OS に登録し、ここで受ける
const SCHEME = "kaname-bridge";
if (!app.requestSingleInstanceLock()) {
  app.quit(); // 2 つ目は立てない。1 つ目を前に出す
} else {
  app.on("second-instance", () => {
    const w = BrowserWindow.getAllWindows()[0];
    if (w) {
      if (w.isMinimized()) w.restore();
      w.focus();
    } else createWindow();
  });
  app.on("open-url", (e) => {
    e.preventDefault(); // macOS：画面から起こされた。もう動いているので、前に出すだけ
    const w = BrowserWindow.getAllWindows()[0];
    if (w) w.focus();
    else createWindow();
  });
}

/** PC を立ち上げたら Bridge も立ち上がる（D-015.8）。人に「開いてください」と言わないための本命 */
void warmShellPath(); // 本人のシェルの PATH を先に聞いておく（待たない）

function keepRunning(): void {
  if (!app.isPackaged) return; // 開発中は勝手に登録しない
  try {
    app.setAsDefaultProtocolClient(SCHEME);
    const s = app.getLoginItemSettings();
    if (!s.openAtLogin) app.setLoginItemSettings({ openAtLogin: true, openAsHidden: true });
  } catch {
    /* 登録できなくても本体は動く（画面から起こす道は残る） */
  }
}

void app.whenReady().then(() => {
  // 前の版が広い権限で作った bridge.json（PC の印を持つ）を、起きたときに持ち主だけのものに狭める
  try {
    if (existsSync(STATE_PATH)) chmodSync(STATE_PATH, 0o600);
  } catch {
    // 狭められなくても動きは止めない（次に書くときにもう一度狭める）
  }
  keepRunning();
  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
  // つなぎ先が決められない本番は、輪・更新・この PC の口を立てず、窓だけ開いて理由を出す（開発用に黙って倒さない）
  if (!target) {
    createWindow();
    return;
  }
  // この PC の中だけの口を開く。Kaname の画面はこれで「Bridge が入っている」を知る（D-089.8）。
  //   開発用と本番で口の番号と受ける画面の出どころを分ける（D-191.3）
  const connected = (): boolean => readState().connected;
  startLocalServer(
    {
      version: VERSION,
      deviceLabel: () => readState().deviceLabel,
      connected,
      claim,
      check: () => selfCheck(),
      // 入れるところまで Bridge がやる（D-091）。進み具合は窓にも流す
      installClaude: () =>
        installClaude((st) => {
          for (const w of BrowserWindow.getAllWindows()) w.webContents.send("bridge:install-step", st);
        }),
      loginStart: () => startLogin(),
      loginCode: (code: string) => submitCode(code),
      loginCancel: () => cancelLogin(),
      installProgress,
      deviceId: () => readState().deviceId,
      channel,
      apiBase: target.apiBase,
      port: target.port,
      origins: target.webOrigins,
      verify: () => loop.verify,
      // 最新に置き換えてつなぐ（D-191.2）：つないでいなければ先に接続コードでつなぐ
      update: (code) => replaceAndConnect({ connected, claim: (c) => claim(c), updater: updaterNow }, code),
      updateProgress: () => updater?.progress() ?? IDLE_PROGRESS,
      onListenError: (c) => {
        portError = c;
        pushStatus();
      },
    },
    target.port,
  );
  // 仕事の間だけ OS に「寝ないで」を頼む（D-124.1）。画面は消えてよい・ふたを閉じたら従う・電源の設定は変えない
  const awake = createAwake(powerSaveBlocker);
  // 受け取って返す輪（T-B-03）。生存の知らせ・仕事の受け取り・結末の返送
  loopCtl = startLoop({
    apiBase: API_BASE,
    sessionId: () => readState().sessionId ?? null,
    onGone: () => {
      // 口座が消えた・停止された・つなぎ直された。覚えている鍵を捨てて、つなぎ直しを促す
      const st = readState();
      if (!st.connected && !st.sessionId) return;
      const rest = { ...st, connected: false };
      delete rest.sessionId; // 覚えている鍵を捨てる
      delete rest.connectedAt;
      delete rest.deviceId; // つなぎ直すと別の番号になる
      writeState(rest);
      sendAll("bridge:state", { connected: false });
      pushStatus();
    },
    health: async () => await selfCheck(),
    browser: () => readState().browser ?? "chrome",
    onBrowser: (b) => {
      if (readState().browser === b) return;
      writeState({ ...readState(), browser: b });
      for (const w of BrowserWindow.getAllWindows()) w.webContents.send("bridge:browser", b);
    },
    // 同じ番号を知らせ直さないのは輪の側（loop.ts）。ここは受けた番号を書くだけ（入口には分かれ道を書かない）
    onDeviceId: (id) => writeState({ ...readState(), deviceId: id }),
    dataDir: app.getPath("userData"),
    onOutdated: () => void updater?.checkNow(),
    onChange: (s) => {
      loop = s;
      awake(s.working); // 仕事の間だけ PC を寝かせない（D-124.1）。終わったら解く
      sendAll("bridge:loop", s);
      pushStatus();
    },
  });
  // 検索の埋め込みを本人の PC で作る（K-1613・D-193.4）。モデルは Kaname が配る先を返すまで受け取らない。重い部品は最初に作る時まで読み込まない
  // 同じ記録を続けて書かない（「まだ配られていません」は聞き直すたびに来る）
  let lastEmbedNote = "";
  const embedNote = (t: string): void => {
    if (t === lastEmbedNote) return;
    lastEmbedNote = t;
    console.warn(`[embed] ${t}`);
  };
  if (API_BASE)
    embedWorker = startEmbedWorker({
      apiBase: API_BASE,
      token: () => readState().sessionId ?? null,
      dir: join(app.getPath("userData"), "models"),
      makeEngine: (m) =>
        createEngine({
          backends: defaultBackends(),
          dim: m.dim,
          model: { dir: m.dir, key: m.key, dtype: m.dtype },
          onNote: embedNote,
        }),
      onNote: embedNote,
    });
  createWindow();
  // 新しい版は自分で受け取り、指紋を確かめて、仕事をしていない間に入れ替える（顧客は何もしない・D-109）
  updater = startUpdater({
    apiBase: API_BASE,
    currentVersion: app.getVersion(),
    platform: process.platform,
    arch: process.arch,
    execPath: process.execPath,
    isPackaged: app.isPackaged,
    dir: join(app.getPath("userData"), "updates"),
    isBusy: isRunning,
    deviceToken: () => readState().sessionId ?? null, // つないだ PC の印で新しい版を見る（K-57・D-128.137）
    onNote: (t) => {
      for (const w of BrowserWindow.getAllWindows())
        w.webContents.send("bridge:install-step", { text: t, state: "done" });
    },
    quit: () => app.quit(),
  });
});
app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
