// K-1519 Claude とつなぐ口（MCP Apps・@modelcontextprotocol/ext-apps 2.0.4 の app-with-deps）。全部のカードが useCard で使う。
//   App を作り、道具の入力・答え・取りやめ・host の文脈の変わりを connect の前に受け、connect（既定の PostMessageTransport＝親の窓）。
//   高さは autoResize（size-changed）で Claude に知らせる。色と字は Claude の変数（無い分は theme.css の既定）
import { useEffect, useMemo, useRef, useState } from "react";
import {
  App,
  applyDocumentTheme,
  applyHostFonts,
  applyHostStyleVariables,
} from "@modelcontextprotocol/ext-apps/app-with-deps";
import type { CardName } from "./cards.generated";
import type { ToolResultLike } from "./outcome";

export type DisplayMode = "inline" | "fullscreen" | "pip";

export interface CardView {
  theme: "light" | "dark";
  displayMode: DisplayMode;
  canFullscreen: boolean;
  mobile: boolean;
}

export interface CardHost {
  sendMessage(text: string): Promise<boolean>;
  openLink(url: string): Promise<boolean>;
  callTool(name: string, args: Record<string, unknown>): Promise<ToolResultLike>;
  requestDisplayMode(mode: "inline" | "fullscreen"): Promise<boolean>;
}

export type CardPhase = "connecting" | "waiting" | "ready" | "cancelled" | "failed";

export interface CardState {
  phase: CardPhase;
  /** 主から来た道具の名前（hostContext.toolInfo.tool.name・字でなければ null・決め P22） */
  tool: string | null;
  input: Record<string, unknown> | null;
  result: ToolResultLike | null;
  view: CardView;
  host: CardHost | null;
  refetch(tool: string, args: Record<string, unknown>): Promise<void>;
}

/** callTool が器の誤りで答えを得られなかった時の答え（投げない） */
const HOST_CALL_FAILED: ToolResultLike = { isError: true, structuredContent: { status: 0, code: "HOST_CALL_FAILED" } };

type Ctx = Record<string, unknown>;

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const MODES: readonly DisplayMode[] = ["inline", "fullscreen", "pip"];
const modeOf = (v: unknown): DisplayMode | null => (MODES.includes(v as DisplayMode) ? (v as DisplayMode) : null);

function viewOf(ctx: Ctx): CardView {
  const modes = Array.isArray(ctx["availableDisplayModes"]) ? (ctx["availableDisplayModes"] as unknown[]) : [];
  const mobile = ctx["platform"] === "mobile";
  return {
    theme: ctx["theme"] === "dark" ? "dark" : "light",
    displayMode: modeOf(ctx["displayMode"]) ?? "inline",
    canFullscreen: modes.includes("fullscreen") && !mobile,
    mobile,
  };
}

function toolOf(ctx: Ctx): string | null {
  const info = ctx["toolInfo"];
  const tool = isObj(info) ? info["tool"] : null;
  const name = isObj(tool) ? tool["name"] : null;
  return typeof name === "string" ? name : null;
}

/** Claude の色と字を文書に当てる（変わった所だけ） */
function applyTheme(ctx: Ctx): void {
  if ("theme" in ctx) applyDocumentTheme(ctx["theme"] === "dark" ? "dark" : "light");
  const styles = ctx["styles"];
  if (!isObj(styles)) return;
  const vars = styles["variables"];
  applyHostStyleVariables((isObj(vars) ? vars : {}) as Parameters<typeof applyHostStyleVariables>[0]);
  const css = styles["css"];
  const fonts = isObj(css) ? css["fonts"] : null;
  if (typeof fonts === "string" && fonts !== "") applyHostFonts(fonts);
}

const notError = (r: unknown): boolean => !(isObj(r) && r["isError"] === true);

interface Inner {
  phase: CardPhase;
  input: Record<string, unknown> | null;
  result: ToolResultLike | null;
  ctx: Ctx;
}

export function useCard(card: CardName): CardState {
  const [inner, setInner] = useState<Inner>({ phase: "connecting", input: null, result: null, ctx: {} });
  const [app, setApp] = useState<App | null>(null);
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const a = new App(
      { name: `kaname-${card}`, version: "1.0.5" },
      { availableDisplayModes: ["inline", "fullscreen"] },
      { autoResize: true },
    );
    a.ontoolinput = (params) => {
      const args = isObj(params.arguments) ? (params.arguments as Record<string, unknown>) : {};
      setInner((s) => ({ ...s, phase: s.phase === "failed" ? s.phase : "waiting", input: args, result: null }));
    };
    a.ontoolresult = (r) => {
      setInner((s) => ({ ...s, phase: "ready", result: r as unknown as ToolResultLike }));
    };
    a.ontoolcancelled = () => {
      setInner((s) => ({ ...s, phase: "cancelled" }));
    };
    a.onhostcontextchanged = (p) => {
      const partial = p as unknown as Ctx;
      applyTheme(partial);
      setInner((s) => ({ ...s, ctx: { ...s.ctx, ...partial } }));
    };
    a.connect()
      .then(() => {
        const ctx = (a.getHostContext() ?? {}) as unknown as Ctx;
        applyTheme({ theme: "light", ...ctx });
        setInner((s) => ({ ...s, phase: s.phase === "connecting" ? "waiting" : s.phase, ctx: { ...ctx, ...s.ctx } }));
        setApp(a);
      })
      .catch(() => {
        setInner((s) => ({ ...s, phase: "failed" }));
      });
  }, [card]);

  const host = useMemo<CardHost | null>(() => {
    if (app === null) return null;
    return {
      sendMessage: async (text) => {
        try {
          return notError(await app.sendMessage({ role: "user", content: [{ type: "text", text }] }));
        } catch {
          return false;
        }
      },
      openLink: async (url) => {
        try {
          return notError(await app.openLink({ url }));
        } catch {
          return false;
        }
      },
      callTool: async (name, args) => {
        try {
          // callServerTool は進みの印（params._meta.progressToken）を必ず足す。Claude へ送る tools/call は { name, arguments } だけにする
          //   （同じ入力の呼び直しが同じ体になる・K1519-UI-008・015・025・027・032）。進みは受けない（答えを待つだけ）
          return (await app.request({
            method: "tools/call",
            params: { name, arguments: args },
          })) as unknown as ToolResultLike;
        } catch {
          return HOST_CALL_FAILED;
        }
      },
      requestDisplayMode: async (mode) => {
        try {
          const r = (await app.requestDisplayMode({ mode })) as unknown;
          const got = isObj(r) ? modeOf(r["mode"]) : null;
          if (got !== null) setInner((s) => ({ ...s, ctx: { ...s.ctx, displayMode: got } }));
          return got === mode;
        } catch {
          return false;
        }
      },
    };
  }, [app]);

  const refetch = useMemo(
    () =>
      async (tool: string, args: Record<string, unknown>): Promise<void> => {
        if (host === null) return;
        setInner((s) => ({ ...s, phase: "waiting", input: args }));
        const result = await host.callTool(tool, args);
        setInner((s) => ({ ...s, phase: "ready", input: args, result }));
      },
    [host],
  );

  return {
    phase: inner.phase,
    tool: toolOf(inner.ctx),
    input: inner.input,
    result: inner.result,
    view: viewOf(inner.ctx),
    host,
    refetch,
  };
}
