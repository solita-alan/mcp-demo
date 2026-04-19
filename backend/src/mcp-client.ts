import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

interface McpConnection {
  name: string;
  client: Client;
  url: string;
}

const connections: McpConnection[] = [];

function getMcpUrls(): Array<{ name: string; url: string }> {
  const urls: Array<{ name: string; url: string }> = [];

  const mcpServerUrl = process.env.MCP_SERVER_URL;
  if (mcpServerUrl) {
    urls.push({ name: "tools", url: mcpServerUrl });
  }

  const playwrightUrl = process.env.PLAYWRIGHT_MCP_URL;
  if (playwrightUrl) {
    urls.push({ name: "playwright", url: playwrightUrl });
  }

  if (urls.length === 0) {
    urls.push({ name: "tools", url: "http://mcp-server:4000/mcp" });
  }

  return urls;
}

async function connectToServer(name: string, url: string): Promise<McpConnection> {
  let attempt = 0;
  const maxAttempts = 10;
  while (attempt < maxAttempts) {
    try {
      const client = new Client(
        { name: `tii-demo-backend-${name}`, version: "1.0.0" },
        { capabilities: {} }
      );
      const transport = new StreamableHTTPClientTransport(new URL(url));
      await client.connect(transport);
      console.log(`Connected to MCP server: ${name} (${url})`);
      return { name, client, url };
    } catch (err: unknown) {
      attempt++;
      const errMsg = err instanceof Error ? err.message : String(err);
      console.error(`MCP connection to ${name} attempt ${attempt} failed: ${errMsg}`);
      if (attempt >= maxAttempts) throw err;
      const delay = Math.min(1000 * Math.pow(2, attempt), 10000);
      console.log(`Retrying ${name} in ${delay}ms...`);
      await new Promise((r) => setTimeout(r, delay));
    }
  }
  throw new Error(`Failed to connect to ${name} after ${maxAttempts} attempts`);
}

export async function connectMcpClient(): Promise<void> {
  const urls = getMcpUrls();

  const results = await Promise.allSettled(
    urls.map((s) => connectToServer(s.name, s.url))
  );

  for (const result of results) {
    if (result.status === "fulfilled") {
      connections.push(result.value);
    } else {
      console.error(`Failed to connect to an MCP server: ${result.reason}`);
    }
  }

  if (connections.length === 0) {
    throw new Error("Failed to connect to any MCP server");
  }

  console.log(`Connected to ${connections.length} MCP server(s)`);
}

// Convert MCP tools to OpenAI function-calling format (aggregated from all servers)
export async function getToolsForOpenAI(): Promise<
  Array<{
    type: "function";
    function: { name: string; description: string; parameters: Record<string, unknown> };
  }>
> {
  const allTools: Array<{
    type: "function";
    function: { name: string; description: string; parameters: Record<string, unknown> };
  }> = [];

  for (const conn of connections) {
    try {
      const { tools } = await conn.client.listTools();
      for (const tool of tools) {
        allTools.push({
          type: "function" as const,
          function: {
            name: tool.name,
            description: tool.description || "",
            parameters: tool.inputSchema as Record<string, unknown>,
          },
        });
      }
    } catch (err) {
      console.error(`Failed to list tools from ${conn.name}: ${err}`);
    }
  }

  return allTools;
}

// Call a tool - find which server has it and call it there
export async function callTool(name: string, args: Record<string, unknown>): Promise<string> {
  for (const conn of connections) {
    try {
      const { tools } = await conn.client.listTools();
      const hasTool = tools.some((t) => t.name === name);
      if (hasTool) {
        const result = await conn.client.callTool({ name, arguments: args });
        const textParts = (result.content as Array<{ type: string; text?: string }>)
          .filter((c) => c.type === "text" && c.text)
          .map((c) => c.text);
        return textParts.join("\n");
      }
    } catch (err) {
      console.error(`Error checking/calling tool ${name} on ${conn.name}: ${err}`);
    }
  }
  throw new Error(`Tool "${name}" not found on any connected MCP server`);
}
