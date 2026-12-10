// K-1514 戻り先（redirect_uri）の許す先（CIMD も DCR も同じ・つなぐのは Claude だけ・D-191.6）。字のまま比べる（整えない）
//   Claude（claude.ai・claude.com）の 2 つと、Claude Code の http://localhost・127.0.0.1（番号は問わない・@ と # は不可）
const CLAUDE_CALLBACKS: ReadonlySet<string> = new Set([
  "https://claude.ai/api/mcp/auth_callback",
  "https://claude.com/api/mcp/auth_callback",
]);
const LOOPBACK = /^http:\/\/(localhost|127\.0\.0\.1):\d{1,5}\/[^\s@#]*$/;

export function redirectAllowed(uri: string): boolean {
  if (CLAUDE_CALLBACKS.has(uri)) return true;
  if (!LOOPBACK.test(uri)) return false;
  const port = Number(/:(\d+)\//.exec(uri)?.[1]);
  return port >= 1 && port <= 65535;
}
