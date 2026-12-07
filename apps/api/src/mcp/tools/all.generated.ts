// 生成物・手で直さない（scripts/ci/mcp_tools_cover.py gen）
import type { McpTool } from "../types.js";
import { tools as tickets } from "./tickets.js";

export const MCP_TOOL_MODULES: readonly (readonly McpTool[])[] = [tickets];
