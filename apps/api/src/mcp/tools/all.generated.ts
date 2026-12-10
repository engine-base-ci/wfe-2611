// 生成物・手で直さない（scripts/ci/mcp_tools_cover.py gen）
import type { McpTool } from "../types.js";
import { tools as find } from "./find.js";
import { tools as handover } from "./handover.js";
import { tools as records } from "./records.js";
import { tools as run } from "./run.js";
import { tools as specs } from "./specs.js";
import { tools as thread } from "./thread.js";
import { tools as ticketSettingsLists } from "./ticket_settings_lists.js";
import { tools as tickets } from "./tickets.js";
export const MCP_TOOL_MODULES: readonly (readonly McpTool[])[] = [find, handover, records, run, specs, thread, ticketSettingsLists, tickets];
