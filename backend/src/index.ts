import express from "express";
import cors from "cors";
import { connectMcpClient, getToolsForOpenAI } from "./mcp-client.js";
import { chat } from "./llm.js";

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

const PORT = process.env.PORT || 3000;

async function start() {
  await connectMcpClient();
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
