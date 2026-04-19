import express from "express";
import { randomUUID } from "crypto";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { createServer } from "./tools.js";

const app = express();
app.use(express.json());

const sessions = new Map<string, { transport: StreamableHTTPServerTransport; server: ReturnType<typeof createServer> }>();

app.get("/health", (_req, res) => {
  res.json({ status: "ok" });
});

app.post("/mcp", async (req, res) => {
  const sessionId = req.headers["mcp-session-id"] as string | undefined;
  console.log(`POST /mcp - session: ${sessionId || "new"}, body method: ${req.body?.method || "unknown"}`);

  try {
    if (sessionId && sessions.has(sessionId)) {
      // Existing session
      const { transport } = sessions.get(sessionId)!;
      await transport.handleRequest(req, res, req.body);
    } else if (sessionId && !sessions.has(sessionId)) {
      // Client sent a session ID we don't know about
      res.status(404).json({ error: "Session not found" });
    } else {
      // New session - no session ID header
      const newSessionId = randomUUID();
      const transport = new StreamableHTTPServerTransport({
        sessionIdGenerator: () => newSessionId,
      });

      const server = createServer();
      await server.connect(transport);

      // Store session immediately (sessionId is set by the generator during connect/handleRequest)
      sessions.set(newSessionId, { transport, server });
      console.log(`New session created: ${newSessionId}, total sessions: ${sessions.size}`);

      transport.onclose = () => {
        sessions.delete(newSessionId);
        console.log(`Session closed: ${newSessionId}`);
      };

      await transport.handleRequest(req, res, req.body);
    }
  } catch (error) {
    console.error("MCP POST error:", error);
    if (!res.headersSent) {
      res.status(500).json({ error: error instanceof Error ? error.message : "Unknown error" });
    }
  }
});

app.get("/mcp", (req, res) => {
  const sessionId = req.headers["mcp-session-id"] as string | undefined;
  if (sessionId && sessions.has(sessionId)) {
    const { transport } = sessions.get(sessionId)!;
    // SSE stream for server-to-client notifications
    transport.handleRequest(req, res);
  } else {
    res.status(405).json({ error: "No valid session for SSE" });
  }
});

app.delete("/mcp", (req, res) => {
  const sessionId = req.headers["mcp-session-id"] as string | undefined;
  if (sessionId && sessions.has(sessionId)) {
    const { transport } = sessions.get(sessionId)!;
    transport.close();
    sessions.delete(sessionId);
    res.status(200).json({ status: "session closed" });
  } else {
    res.status(404).json({ error: "Session not found" });
  }
});

const PORT = process.env.PORT || 4000;
app.listen(PORT, () => {
  console.log(`MCP server listening on port ${PORT}`);
});
