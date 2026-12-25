// K-1670（T-54）：関数の実体が立ったとき、画面の最初の読みが待つ物を減らす。
//   起動の確かめは同時に流す・表と列の読みは 1 回・許可の問い合わせ（OPTIONS）は組み立てを待たない・待った時間は Server-Timing の boot で見える
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { Hono } from "hono";
import pg from "pg";
import { loadConfig, runStartupChecks } from "@kaname/config";
import { migrate } from "@kaname/db/migrate";
import { migrateAuth } from "@kaname/auth/migrate";
import { createApp } from "../src/app.js";
import { bootApi, type Booted } from "../src/server.js";
import { withBootTiming } from "../src/server-timing.js";
import { lazyBoot, vercelFetch } from "../src/vercel.js";

const WEB = "https://web.example.com";
const never = (): Promise<Booted> => new Promise<Booted>(() => undefined);
const booted = (app: unknown): Booted => ({
  app: app as Booted["app"],
  report: {} as Booted["report"],
  close: async () => undefined,
});
const preflight = (origin = WEB, path = "/api/v1/tickets?view=all") =>
  new Request(`https://api.example.com${path}`, {
    method: "OPTIONS",
    headers: {
      origin,
      "access-control-request-method": "GET",
      "access-control-request-headers": "x-screen-id",
    },
  });
const headersOf = (r: Response) => Object.fromEntries([...r.headers].filter(([k]) => k !== "server-timing"));

describe("K-1670 起動の確かめは同時に流す", () => {
  it("K1670-API-001 全部の確かめが、ほかの答えを待たずに始まる", async () => {
    const started: string[] = [];
    let open: () => void = () => undefined;
    const gate = new Promise<void>((r) => (open = r));
    const check = (name: string) => async () => {
      started.push(name);
      await gate;
      return true;
    };
    const run = runStartupChecks({ a: check("a"), b: check("b"), c: check("c") });
    await Promise.resolve();
    expect(started, "1 つも終わっていないうちに 3 つとも始まっている").toEqual(["a", "b", "c"]);
    open();
    expect((await run).ok).toBe(true);
  });

  it("K1670-API-002 1 つが先に落ちても、ほかの結果も渡した順でそろう（落ちた物は missing・error で名指し）", async () => {
    const r = await runStartupChecks({
      slow: async () => (await new Promise((d) => setTimeout(d, 20)), true),
      thrown: async () => {
        throw new Error("x");
      },
      missing: async () => false,
    });
    expect(r.ok).toBe(false);
    expect(Object.entries(r.results)).toEqual([
      ["slow", "ok"],
      ["thrown", "error"],
      ["missing", "missing"],
    ]);
  });
});

describe("K-1670 許可の問い合わせ（OPTIONS）は組み立てを待たない", () => {
  it("K1670-API-003 組み立てが終わらなくても 204 を返し、組み立ては始めておく", async () => {
    const boot = vi.fn(never);
    const res = await vercelFetch(lazyBoot(boot), undefined, [WEB])(preflight());
    expect(res.status).toBe(204);
    expect(res.headers.get("access-control-allow-origin")).toBe(WEB);
    expect(boot).toHaveBeenCalledTimes(1);
  });

  it("K1670-API-004 先答えの頭は、本体の口の OPTIONS の答えと同じ（許した出どころ・許していない出どころ）", async () => {
    const app = createApp({ corsOrigin: WEB });
    const early = vercelFetch(never, undefined, [WEB]);
    for (const origin of [WEB, "https://evil.example.com"]) {
      const want = await app.fetch(preflight(origin));
      const got = await early(preflight(origin));
      expect(got.status, origin).toBe(want.status);
      expect(headersOf(got), origin).toEqual(headersOf(want));
    }
    expect((await early(preflight("https://evil.example.com"))).headers.get("access-control-allow-origin")).toBeNull();
  });

  it("K1670-API-005 OPTIONS でない要求・/api/ の外・出どころの設定が無いときは、今までどおり本体が答える", async () => {
    const seen: string[] = [];
    const app = new Hono().all("*", (c) => {
      seen.push(`${c.req.method} ${c.req.path}`);
      return c.text("body");
    });
    const boot = async () => booted(app);
    await vercelFetch(boot, undefined, [WEB])(new Request("https://api.example.com/api/v1/tickets"));
    await vercelFetch(boot, undefined, [WEB])(preflight(WEB, "/health"));
    await vercelFetch(boot)(preflight());
    expect(seen).toEqual(["GET /api/v1/tickets", "OPTIONS /health", "OPTIONS /api/v1/tickets"]);
  });

  it("K1670-API-006 先に始めた組み立てが落ちても OPTIONS は 204。次の本体の要求がやり直し、落ちていれば 503", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    try {
      const boot = vi.fn(async (): Promise<Booted> => {
        throw new Error("起動できない");
      });
      const handler = vercelFetch(lazyBoot(boot), undefined, [WEB]);
      expect((await handler(preflight())).status).toBe(204);
      await vi.waitFor(() => expect(log).toHaveBeenCalled());
      expect((await handler(new Request("https://api.example.com/api/v1/tickets"))).status).toBe(503);
      expect(boot).toHaveBeenCalledTimes(2);
    } finally {
      log.mockRestore();
    }
  });
});

describe("K-1670 組み立てを待った時間が見える", () => {
  it("K1670-API-007 待った要求の Server-Timing に boot が付き、温まった後の要求には付かない", async () => {
    const app = createApp({});
    const handler = vercelFetch(lazyBoot(async () => (await new Promise((r) => setTimeout(r, 40)), booted(app))));
    const first = (await handler(new Request("https://api.example.com/health"))).headers.get("server-timing") ?? "";
    const second = (await handler(new Request("https://api.example.com/health"))).headers.get("server-timing") ?? "";
    expect(first).toMatch(/^db;dur=[\d.]+, q;desc="statements";dur=\d+, boot;dur=\d+\.\d$/);
    expect(Number(/boot;dur=([\d.]+)/.exec(first)![1])).toBeGreaterThanOrEqual(30);
    expect(second).toMatch(/^db;dur=/);
    expect(second).not.toContain("boot");
  });

  it("K1670-API-008 Server-Timing の付かない答えには、待っても何も出さない", () => {
    expect(withBootTiming(new Response("x"), 500).headers.get("server-timing")).toBeNull();
  });
});

describe("K-1670 本物の組み立て", () => {
  const ADMIN = process.env["DATABASE_URL"]!;
  let close: (() => Promise<void>) | null = null;
  beforeAll(async () => {
    await migrate(ADMIN, join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "packages", "db"));
    await migrateAuth(ADMIN);
  }, 60_000);
  afterAll(async () => close?.());

  it("K1670-API-009 表と列を読む文は、組み立ての中で 1 回だけ流れる", async () => {
    const real = pg.Pool.prototype.query;
    const texts: string[] = [];
    const spy = vi.spyOn(pg.Pool.prototype, "query").mockImplementation(function (this: pg.Pool, ...a: unknown[]) {
      if (typeof a[0] === "string") texts.push(a[0]);
      return (real as (...x: unknown[]) => unknown).apply(this, a);
    } as never);
    try {
      const b = await bootApi(
        loadConfig({
          NODE_ENV: "test",
          DATABASE_URL: ADMIN.replace(/\/\/[^@]*@/, "//kaname_app:kaname_app@"),
          AUTH_DATABASE_URL: ADMIN.replace(/\/\/[^@]*@/, "//kaname_auth:kaname_auth@"),
          AUTH_SECRET: "test-secret-0123456789-abcdefghijklmnop",
          BASE_URL: "http://127.0.0.1:0",
          STORAGE_ENDPOINT: "http://127.0.0.1:9",
          STORAGE_REGION: "us-east-1",
          STORAGE_BUCKET: "unused",
          STORAGE_ACCESS_KEY_ID: "x",
          STORAGE_SECRET_ACCESS_KEY: "x",
          SECRETS_MASTER_KEY: Buffer.alloc(32, 7).toString("base64"),
        }),
        { bucketExists: async () => true },
      );
      close = b.close;
      expect(b.report.results["db:tables"]).toBe("ok");
      expect(texts.filter((t) => t.includes("information_schema.columns"))).toHaveLength(1);
    } finally {
      spy.mockRestore();
    }
  }, 60_000);
});
