// K-1519 Claude の中のカードを 1 枚の HTML に束ねる作り手（apps/mcp-ui/build/build.mjs）と結線の試験。
//   DB なし。作り手は子の node で流す（本物の木と、一時の根に作った小さなカード〈import の無い main.tsx〉）。
//   作る物（生成物・package.json ほか）は試験の本体で読む（切る段ではまだ無い）。行 ID は 11_tickets/K-1519.md の表と 1 対 1。
//   テストはチケットを切る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）
import { spawnSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { afterEach, describe, expect, it } from "vitest";

const ROOT = fileURLToPath(new URL("../../..", import.meta.url));
const BUILD = join(ROOT, "apps/mcp-ui/build/build.mjs");
const GENERATED = join(ROOT, "apps/mcp-ui/build/cards.generated.ts");
const HEAD = "// 生成物・手で直さない（node apps/mcp-ui/build/build.mjs）";
const CARDS = ["list", "ticket", "confirm", "run", "log"] as const;
const LIMIT = 1_572_864;

const run = (args: string[], cwd = ROOT) => {
  const r = spawnSync(process.execPath, [BUILD, ...args], { cwd, encoding: "utf8", timeout: 240_000 });
  return { status: r.status, out: `${r.stdout ?? ""}${r.stderr ?? ""}` };
};

const loadCards = async (file = GENERATED): Promise<Record<string, string>> =>
  ((await import(/* @vite-ignore */ pathToFileURL(file).href)) as { CARD_HTML: Record<string, string> }).CARD_HTML;

const temps: string[] = [];
afterEach(() => {
  for (const t of temps.splice(0)) rmSync(t, { recursive: true, force: true });
});

/** 一時の根：apps/mcp-ui/cards/<名前>/main.tsx（中身は渡す字）と、空の apps/web・apps/mcp-ui/build を作る */
function tempRoot(cards: Record<string, Record<string, string>>): { root: string; out: string } {
  const root = mkdtempSync(join(tmpdir(), "k1519-"));
  temps.push(root);
  mkdirSync(join(root, "apps/web"), { recursive: true });
  mkdirSync(join(root, "apps/mcp-ui/build"), { recursive: true });
  for (const [name, files] of Object.entries(cards)) {
    const dir = join(root, "apps/mcp-ui/cards", name);
    mkdirSync(dir, { recursive: true });
    for (const [f, text] of Object.entries(files)) writeFileSync(join(dir, f), text);
  }
  return { root, out: join(root, "apps/mcp-ui/build/cards.generated.ts") };
}

const TINY = {
  "main.tsx": 'import "./a.css";\ndocument.body.dataset["k"] = "1";\n',
  "a.css": "#root { margin: 0; }\n",
};

describe("K-1519 カードを 1 枚に束ねる作り手", () => {
  it("K1519-CI-001 対象の状態：本物の木で --check は 0 で終わり、生成物を替えない", () => {
    const before = readFileSync(GENERATED, "utf8");
    const r = run(["--check"]);
    expect(r.status, r.out).toBe(0);
    expect(r.out).toMatch(/^\[mcp-ui\] PASS — カード \d+ 枚/m);
    expect(readFileSync(GENERATED, "utf8")).toBe(before);
  });

  it("K1519-CI-002 入力：生成物は決めた頭と型で、CARD_HTML の鍵は main.tsx の在るカードちょうど（CARDS の並び）", async () => {
    const text = readFileSync(GENERATED, "utf8");
    expect(text.split("\n")[0]).toBe(HEAD);
    expect(text).toContain('export type CardName = "list" | "ticket" | "confirm" | "run" | "log";');
    expect(text).toMatch(/export const CARD_HTML: Readonly<Partial<Record<CardName, string>>> = \{/);
    const want = CARDS.filter((n) => existsSync(join(ROOT, "apps/mcp-ui/cards", n, "main.tsx")));
    expect(want).toContain("list");
    expect(Object.keys(await loadCards())).toEqual(want);
  });

  it("K1519-CI-003 守り：束ねた HTML は 1 枚で、外から何も読まない", async () => {
    for (const [name, html] of Object.entries(await loadCards())) {
      expect(html.startsWith('<!doctype html><html lang="ja"><head><meta charset="utf-8">'), name).toBe(true);
      expect(html.endsWith("</script></body></html>"), name).toBe(true);
      expect(html.match(/<\/script/gi)?.length, `${name} の </script`).toBe(1);
      expect(html.match(/<\/style/gi)?.length, `${name} の </style`).toBe(1);
      expect(html.split('<div id="root"></div>').length - 1, `${name} の #root`).toBe(1);
      expect(html, `${name} に <link`).not.toMatch(/<link\b/i);
      expect(html, `${name} に src を持つ <script`).not.toMatch(/<script\b[^>]*\bsrc\s*=/i);
      const css = html.slice(html.indexOf("<style>") + "<style>".length, html.indexOf("</style>"));
      for (const bad of ["@import", "url(http", "url(//"]) expect(css, `${name} の CSS に ${bad}`).not.toContain(bad);
    }
  });

  it("K1519-CI-004 守り：カードに Kaname の印を入れない（束ねた HTML と箱の取り込み）", async () => {
    for (const [name, html] of Object.entries(await loadCards())) expect(html, name).not.toContain("k-brand");
    const files: string[] = [];
    const walk = (dir: string) => {
      for (const e of readdirSync(dir)) {
        const p = join(dir, e);
        if (statSync(p).isDirectory()) {
          if (e !== "node_modules") walk(p);
        } else if (/\.tsx?$/.test(e) && !e.endsWith(".generated.ts")) files.push(p);
      }
    };
    walk(join(ROOT, "apps/mcp-ui/build"));
    walk(join(ROOT, "apps/mcp-ui/cards"));
    expect(files.length).toBeGreaterThan(5);
    for (const f of files) {
      const t = readFileSync(f, "utf8");
      expect(t, f).not.toMatch(/components\/k\/brand/);
      expect(t, f).not.toMatch(/KanameSymbol/);
    }
  });

  it("K1519-CI-005 有限資源：どの HTML も 1.5MB 以下", async () => {
    for (const [name, html] of Object.entries(await loadCards()))
      expect(Buffer.byteLength(html, "utf8"), name).toBeLessThanOrEqual(LIMIT);
  });

  it("K1519-CI-006 失敗：生成物が古いと --check は 1 で道を出し、書かない", () => {
    const t = tempRoot({ list: TINY });
    expect(run(["--root", t.root]).status).toBe(0);
    writeFileSync(t.out, `${HEAD}\nexport const CARD_HTML = {};\n`);
    const before = readFileSync(t.out, "utf8");
    const r = run(["--check", "--root", t.root]);
    expect(r.status).toBe(1);
    expect(r.out).toContain("[mcp-ui] NG apps/mcp-ui/build/cards.generated.ts: 古い");
    expect(readFileSync(t.out, "utf8")).toBe(before);
  });

  it("K1519-CI-007 入力：知らないカードの置き場・main.tsx の無い置き場は NG で、書かない", () => {
    const a = tempRoot({ list: TINY, foo: TINY });
    const ra = run(["--root", a.root]);
    expect(ra.status).toBe(1);
    expect(ra.out).toMatch(/\[mcp-ui\] NG apps\/mcp-ui\/cards\/foo: 知らないカード/);
    expect(existsSync(a.out)).toBe(false);
    const b = tempRoot({ list: TINY, ticket: { "a.css": "#root{}\n" } });
    const rb = run(["--root", b.root]);
    expect(rb.status).toBe(1);
    expect(rb.out).toMatch(/\[mcp-ui\] NG apps\/mcp-ui\/cards\/ticket: main\.tsx が無い/);
    expect(existsSync(b.out)).toBe(false);
  });

  it("K1519-CI-008 失敗：書き誤りのカードは「束ねられない」で止まり、前の生成物のまま", () => {
    const t = tempRoot({ list: TINY });
    expect(run(["--root", t.root]).status).toBe(0);
    const before = readFileSync(t.out, "utf8");
    writeFileSync(join(t.root, "apps/mcp-ui/cards/list/main.tsx"), "const = ;\n");
    const r = run(["--root", t.root]);
    expect(r.status).toBe(1);
    expect(r.out).toContain("束ねられない（list）");
    expect(readFileSync(t.out, "utf8")).toBe(before);
  });

  it("K1519-CI-009 操作の揺れ：2 回作ってもバイトまで同じ・カード 0 枚は空の CARD_HTML", async () => {
    const t = tempRoot({ list: TINY });
    expect(run(["--root", t.root]).status).toBe(0);
    const first = readFileSync(t.out, "utf8");
    expect(run(["--root", t.root]).status).toBe(0);
    expect(readFileSync(t.out, "utf8")).toBe(first);
    expect(first.split("\n")[0]).toBe(HEAD);
    const html = (await loadCards(t.out))["list"];
    expect(html).toMatch(/^<!doctype html><html lang="ja">/);
    const z = tempRoot({});
    mkdirSync(join(z.root, "apps/mcp-ui/cards"), { recursive: true });
    expect(run(["--root", z.root]).status).toBe(0);
    expect(await loadCards(z.out)).toEqual({});
  });

  it("K1519-CI-010 入力：作り手の CARDS は K-1516 の CARD_NAMES と同じ 5 つ・同じ並び", () => {
    const uris = readFileSync(join(ROOT, "apps/api/src/mcp/cards/uris.ts"), "utf8");
    const m = uris.match(/CARD_NAMES\s*=\s*\[([^\]]*)\]/);
    expect(m, "uris.ts に CARD_NAMES の並び").not.toBeNull();
    const names = [...m![1]!.matchAll(/"([a-z]+)"/g)].map((x) => x[1]);
    expect(names).toEqual([...CARDS]);
    const b = readFileSync(BUILD, "utf8").match(/CARDS\s*=\s*\[([^\]]*)\]/);
    expect(b, "build.mjs に CARDS の並び").not.toBeNull();
    expect([...b![1]!.matchAll(/"([a-z]+)"/g)].map((x) => x[1])).toEqual([...CARDS]);
  });

  it("K1519-CI-011 入口：箱の package.json・生成物の目録・changes_ignore・API の結線", () => {
    const pkg = JSON.parse(readFileSync(join(ROOT, "apps/mcp-ui/package.json"), "utf8"));
    const web = JSON.parse(readFileSync(join(ROOT, "apps/web/package.json"), "utf8"));
    expect(pkg.name).toBe("@kaname/mcp-ui");
    expect(pkg.private).toBe(true);
    expect(pkg.type).toBe("module");
    expect(pkg.exports).toEqual({ "./cards": "./build/cards.generated.ts" });
    expect(pkg.scripts).toMatchObject({
      build: "node build/build.mjs",
      "type-check": "tsc -p build/tsconfig.json --noEmit",
    });
    expect(pkg.dependencies["@modelcontextprotocol/ext-apps"]).toBe("2.0.4");
    expect(pkg.dependencies["react"]).toBe(web.dependencies["react"]);
    expect(pkg.dependencies["react-dom"]).toBe(web.dependencies["react-dom"]);
    expect(pkg.devDependencies["esbuild"]).toBe("0.28.2");
    const gen = JSON.parse(readFileSync(join(ROOT, "scripts/ci/generated.json"), "utf8")) as {
      generators: { name: string; run: string; outputs: string[] }[];
    };
    const mine = gen.generators.filter((g) => g.outputs.includes("apps/mcp-ui/build/cards.generated.ts"));
    expect(mine).toHaveLength(1);
    expect(mine[0]!.run).toBe("node apps/mcp-ui/build/build.mjs");
    expect(mine[0]!.outputs).toEqual(["apps/mcp-ui/build/cards.generated.ts"]);
    expect(readFileSync(join(ROOT, "ticket-flow.yaml"), "utf8")).toMatch(
      /^ {2}- "apps\/mcp-ui\/build\/cards\.generated\.ts"$/m,
    );
    const api = JSON.parse(readFileSync(join(ROOT, "apps/api/package.json"), "utf8"));
    expect(api.dependencies["@kaname/mcp-ui"]).toBe("workspace:*");
    expect(readFileSync(join(ROOT, "apps/api/src/server.ts"), "utf8")).toMatch(
      /import\s*\{[^}]*\bCARD_HTML\b[^}]*\}\s*from\s*"@kaname\/mcp-ui\/cards"/,
    );
  });

  it("K1519-CI-012 守り：外の資源を読む CSS・Kaname の印の字は NG で、書かない", () => {
    const a = tempRoot({
      list: { "main.tsx": 'import "./a.css";\n', "a.css": "@import url(https://x.example/a.css);\n" },
    });
    const ra = run(["--root", a.root]);
    expect(ra.status).toBe(1);
    expect(ra.out).toContain("外の資源");
    expect(existsSync(a.out)).toBe(false);
    const b = tempRoot({ list: { "main.tsx": 'document.body.className = "k-brand-symbol";\n' } });
    const rb = run(["--root", b.root]);
    expect(rb.status).toBe(1);
    expect(rb.out).toContain("Kaname の印");
    expect(existsSync(b.out)).toBe(false);
  });

  it("K1519-CI-013 入力：箱の型の検査が 0 で終わる", () => {
    const tsc = join(ROOT, "node_modules/typescript/bin/tsc");
    const r = spawnSync(process.execPath, [tsc, "-p", join(ROOT, "apps/mcp-ui/build/tsconfig.json"), "--noEmit"], {
      cwd: ROOT,
      encoding: "utf8",
      timeout: 240_000,
    });
    expect(r.status, `${r.stdout}${r.stderr}`).toBe(0);
  });
});
