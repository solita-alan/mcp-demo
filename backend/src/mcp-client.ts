import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

const MCP_SERVER_URL = process.env.MCP_SERVER_URL || "http://mcp-server:4000/mcp";

let client: Client;

export async function connectMcpClient(): Promise<void> {
  let attempt = 0;
  const maxAttempts = 10;
  while (attempt < maxAttempts) {
    try {
      client = new Client(
        { name: "tii-demo-backend", version: "1.0.0" },
        { capabilities: {} }
      );
      const transport = new StreamableHTTPClientTransport(new URL(MCP_SERVER_URL));
      await client.connect(transport);
      console.log("Connected to MCP server");
      return;
    } catch (err: unknown) {
      attempt++;
      const errMsg = err instanceof Error ? err.message : String(err);
      const errStack = err instanceof Error ? err.stack : "";
      console.error(`MCP connection attempt ${attempt} failed: ${errMsg}`);
      if (errStack) console.error(errStack);
      if (attempt >= maxAttempts) throw err;
      const delay = Math.min(1000 * Math.pow(2, attempt), 10000);
      console.log(`Retrying in ${delay}ms...`);
      await new Promise((r) => setTimeout(r, delay));
    }
  }
}

// Convert MCP tools to OpenAI function-calling format
export async function getToolsForOpenAI(): Promise<
  Array<{
    type: "function";
    function: { name: string; description: string; parameters: Record<string, unknown> };
  }>
> {
  const { tools } = await client.listTools();
  return tools.map((tool) => ({
    type: "function" as const,
    function: {
      name: tool.name,
      description: tool.description || "",
      parameters: tool.inputSchema as Record<string, unknown>,
    },
  }));
}

// Call a tool on the MCP server
export async function callTool(name: string, args: Record<string, unknown>): Promise<string> {
  const result = await client.callTool({ name, arguments: args });
  const textParts = (result.content as Array<{ type: string; text?: string }>)
    .filter((c) => c.type === "text" && c.text)
    .map((c) => c.text);
  return textParts.join("\n");
}
