import { createMCPClient, type JSONRPCMessage, type MCPClient, type MCPTransport } from "@ai-sdk/mcp";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { tool, type ToolSet } from "ai";
import { z } from "zod";
import { isWriteMcpTool, METRICS_TOOL_NAME, type WriteMcpToolName } from "@/lib/ai-chat";
import type { McpTokenScope } from "@/lib/mcp-tokens";
import { createGridlyMcpServer } from "./mcp-server";

function wrapInMemoryTransport(transport: InMemoryTransport): MCPTransport {
  return {
    start: () => transport.start(),
    send: (message: JSONRPCMessage) => transport.send(message as Parameters<InMemoryTransport["send"]>[0]),
    close: () => transport.close(),
    get onmessage() {
      return transport.onmessage as MCPTransport["onmessage"];
    },
    set onmessage(handler) {
      transport.onmessage = handler
        ? (message) => handler(message as JSONRPCMessage)
        : undefined;
    },
    get onerror() {
      return transport.onerror;
    },
    set onerror(handler) {
      transport.onerror = handler;
    },
    get onclose() {
      return transport.onclose;
    },
    set onclose(handler) {
      transport.onclose = handler;
    },
  };
}

export const showMetricsInputSchema = z.object({
  items: z
    .array(
      z.object({
        label: z.string().trim().min(1).max(40),
        value: z.string().trim().min(1).max(32),
        tone: z.enum(["neutral", "positive", "negative"]).optional(),
      })
    )
    .min(2)
    .max(3),
});

export interface GridlyChatMcpBridge {
  tools: ToolSet;
  readOnlyToolNames: string[];
  writeToolNames: string[];
  close: () => Promise<void>;
}

/**
 * Connects Vercel AI SDK directly to Gridly's in-process MCP server for the
 * authenticated user, with fail-safe approval gating: only MCP tools explicitly
 * declaring `annotations.readOnlyHint === true` execute autonomously; all other
 * MCP tools are wrapped with `needsApproval: true`.
 */
export interface GridlyChatMcpBridgeOptions {
  /** "read" registers only the read tools; "write" registers read + approval-gated write tools. */
  scope?: McpTokenScope;
  /** Registers the UI-only `show_metrics` tool. */
  includeMetricsTool?: boolean;
}

export async function createGridlyChatMcpBridge(
  userId: string,
  { scope = "write", includeMetricsTool = true }: GridlyChatMcpBridgeOptions = {}
): Promise<GridlyChatMcpBridge> {
  const server = createGridlyMcpServer(userId, scope);
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();

  let mcpClient: MCPClient | null = null;
  let closed = false;

  const close = async () => {
    if (closed) return;
    closed = true;
    await Promise.allSettled([mcpClient?.close(), server.close()]);
  };

  try {
    await server.connect(serverTransport);
    mcpClient = await createMCPClient({
      transport: wrapInMemoryTransport(clientTransport),
      protocolVersionDiscovery: false,
      clientName: "gridly-assistant",
      version: "1.0.0",
    });

    const definitions = await mcpClient.listTools();
    const readOnlySet = new Set(
      definitions.tools
        .filter((definition) => definition.annotations?.readOnlyHint === true)
        .map((definition) => definition.name)
    );

    const mcpTools = mcpClient.toolsFromDefinitions(definitions);
    const tools: ToolSet = {};
    const readOnlyToolNames: string[] = [];
    const writeToolNames: string[] = [];

    for (const [name, mcpTool] of Object.entries(mcpTools)) {
      if (readOnlySet.has(name)) {
        tools[name] = mcpTool;
        readOnlyToolNames.push(name);
      } else {
        tools[name] = {
          ...mcpTool,
          needsApproval: true,
        };
        writeToolNames.push(name);
      }
    }

    if (includeMetricsTool) {
      tools[METRICS_TOOL_NAME] = tool({
        description:
          "Display 2 to 3 compact financial figures side by side (for example a year-over-year comparison or period summary). Use sparingly only when side-by-side cards make the numbers clearer than prose.",
        inputSchema: showMetricsInputSchema,
        execute: async (input) => input,
      });
    }

    return {
      tools,
      readOnlyToolNames: readOnlyToolNames.sort(),
      writeToolNames: writeToolNames.sort(),
      close,
    };
  } catch (error) {
    await close();
    throw error;
  }
}

/**
 * Executes a single user-confirmed MCP write tool in-process for `userId` and
 * returns the raw MCP `CallToolResult` (to be parsed with `parseMcpToolOutput`).
 * Used by Telegram callback confirmations after atomic approval consumption.
 */
export async function executeGridlyMcpWriteTool(
  userId: string,
  toolName: WriteMcpToolName,
  input: Record<string, unknown>
): Promise<unknown> {
  if (!isWriteMcpTool(toolName)) {
    throw new Error(`Unsupported write tool: ${String(toolName)}`);
  }

  const server = createGridlyMcpServer(userId, "write");
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  let mcpClient: MCPClient | null = null;

  try {
    await server.connect(serverTransport);
    mcpClient = await createMCPClient({
      transport: wrapInMemoryTransport(clientTransport),
      protocolVersionDiscovery: false,
      clientName: "gridly-assistant-telegram",
      version: "1.0.0",
    });
    return await mcpClient.callTool({ name: toolName, arguments: input });
  } finally {
    await Promise.allSettled([mcpClient?.close(), server.close()]);
  }
}
