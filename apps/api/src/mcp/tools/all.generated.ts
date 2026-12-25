// 生成物・手で直さない（scripts/ci/mcp_tools_cover.py gen）
import type { McpTool } from "../types.js";
import { tools as clientRequests } from "./client_requests.js";
import { tools as conversations } from "./conversations.js";
import { tools as find } from "./find.js";
import { tools as handover } from "./handover.js";
import { tools as inquiries } from "./inquiries.js";
import { tools as knowledge } from "./knowledge.js";
import { tools as org } from "./org.js";
import { tools as records } from "./records.js";
import { tools as run } from "./run.js";
import { tools as self } from "./self.js";
import { tools as specs } from "./specs.js";
import { tools as thread } from "./thread.js";
import { tools as ticketSettingsKinds } from "./ticket_settings_kinds.js";
import { tools as ticketSettingsLists } from "./ticket_settings_lists.js";
import { tools as tickets } from "./tickets.js";
import { tools as ticketsBatch } from "./tickets_batch.js";
export const MCP_TOOL_MODULES: readonly (readonly McpTool[])[] = [clientRequests, conversations, find, handover, inquiries, knowledge, org, records, run, self, specs, thread, ticketSettingsKinds, ticketSettingsLists, tickets, ticketsBatch];
