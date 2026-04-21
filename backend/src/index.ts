import express from "express";
import cors from "cors";
import { connectMcpClient, getToolsForOpenAI } from "./mcp-client.js";
import { chat } from "./llm.js";
import { initRag, ingestDocument, retrieveContext, getDocumentCount } from "./rag.js";

const app = express();
app.use(cors());
app.use(express.json());

// Health check
app.get("/health", (_req, res) => {
  res.json({ status: "ok" });
});

// List available MCP tools
app.get("/api/tools", async (_req, res) => {
  try {
    const tools = await getToolsForOpenAI();
    res.json({ tools });
  } catch (err) {
    res.status(500).json({ error: "Failed to fetch tools" });
  }
});

// Chat endpoint
app.post("/api/chat", async (req, res) => {
  try {
    const { messages, model } = req.body;
    if (!messages || !Array.isArray(messages)) {
      res.status(400).json({ error: "messages array is required" });
      return;
    }
    const modelChoice = model === "small" ? "small" : "primary";
    const response = await chat(messages, modelChoice);
    res.json({ message: { role: "assistant", content: response } });
  } catch (err) {
    console.error("Chat error:", err);
    res.status(500).json({ error: "Failed to process chat request" });
  }
});

// POST /api/ingest - add a document to the vector store
app.post("/api/ingest", async (req, res) => {
  try {
    const { text, source } = req.body;
    if (!text || typeof text !== "string" || text.trim().length === 0) {
      res.status(400).json({ error: "text is required and must be a non-empty string" });
      return;
    }
    if (text.length > 100_000) {
      res.status(400).json({ error: "text exceeds maximum size of 100000 characters" });
      return;
    }
    const chunksStored = await ingestDocument(text.trim(), source || "unknown");
    res.json({ success: true, chunksStored });
  } catch (err) {
    console.error("Ingest error:", err);
    res.status(503).json({ error: "Vector store unavailable" });
  }
});

// POST /api/rag/query - chat with RAG context
app.post("/api/rag/query", async (req, res) => {
  try {
    const { messages, model, topK } = req.body;
    if (!messages || !Array.isArray(messages)) {
      res.status(400).json({ error: "messages array is required" });
      return;
    }
    // Extract last user message as the retrieval query
    const lastUserMessage = [...messages].reverse().find((m: { role: string }) => m.role === "user");
    const query = lastUserMessage?.content || "";

    let context: string[] = [];
    if (query) {
      try {
        context = await retrieveContext(query, topK ?? 5);
      } catch (err) {
        console.error("Context retrieval failed:", err);
      }
    }

    const modelChoice = model === "small" ? "small" : "primary";
    const response = await chat(messages, modelChoice, context.length > 0 ? context : undefined);
    res.json({ message: { role: "assistant", content: response }, contextUsed: context });
  } catch (err) {
    console.error("RAG query error:", err);
    res.status(500).json({ error: "Failed to process RAG query" });
  }
});

// GET /api/rag/status - check RAG health and document count
app.get("/api/rag/status", async (_req, res) => {
  try {
    const documentCount = await getDocumentCount();
    res.json({ status: "ready", documentCount });
  } catch {
    res.json({ status: "unavailable", documentCount: 0 });
  }
});

const PORT = process.env.PORT || 3000;

async function start() {
  await connectMcpClient();
  try {
    await initRag();
  } catch (err) {
    console.error("RAG initialization failed (continuing without RAG):", err);
  }
  app.listen(PORT, () => {
    console.log(`Backend listening on port ${PORT}`);
  });
}

// Graceful shutdown
process.on("SIGTERM", () => {
  console.log("Shutting down...");
  process.exit(0);
});

start().catch((err) => {
  console.error("Failed to start:", err);
  process.exit(1);
});
