# MCP Demo

A local AI demo stack showcasing:
- **Local LLMs** via Docker Model Runner (no cloud, no API keys)
- **MCP tools** — custom tool server + Playwright browser automation
- **RAG** — document ingestion and retrieval-augmented generation with Qdrant
- **Node.js backend** orchestrating everything with an OpenAI-compatible API

## Architecture

```text
                          ┌─────────────────────────────────────┐
                          │              backend :3000           │
                          │                                      │
  HTTP client  ──────────►│  Express API                         │
                          │  ├── /api/chat        (LLM)          │
                          │  ├── /api/rag/query   (RAG + LLM)    │
                          │  ├── /api/ingest      (RAG ingest)   │
                          │  ├── /api/rag/status  (vector store) │
                          │  ├── /api/tools       (MCP tools)    │
                          │  └── /health                         │
                          └──┬──────────┬──────────┬────────────┘
                             │          │          │
               ┌─────────────▼──┐  ┌───▼───┐  ┌──▼──────────────┐
               │  Docker Model  │  │Qdrant │  │   MCP Servers   │
               │    Runner      │  │:6333  │  │                 │
               │                │  └───────┘  │ mcp-server:4000 │
               │ ai/qwen3       │             │  get_time       │
               │ ai/smollm2     │             │  calculate      │
               │ ai/nomic-embed │             │  notes_manage   │
               └────────────────┘             │                 │
                                              │ playwright:3001 │
                                              │  browser tools  │
                                              └─────────────────┘
```

## Prerequisites

- Docker Desktop 4.40+ with **Docker Model Runner enabled**
- Models are pulled automatically on first run

## Start

```bash
docker compose up --build
```

On first startup the backend seeds 5 sample documents into Qdrant automatically.

## Services

| Service | Port | Description |
|---------|------|-------------|
| `backend` | 3000 | Node.js Express API |
| `mcp-server` | 4000 | Custom MCP tool server |
| `qdrant` | 6333 | Qdrant vector database |
| `playwright` | — | Playwright MCP (shares backend network) |
| `llm` | — | Docker Model Runner — `ai/qwen3` |
| `llm-small` | — | Docker Model Runner — `ai/smollm2` |
| `embedding` | — | Docker Model Runner — `ai/nomic-embed-text-v1.5` |

## API Reference

### Health

```bash
curl http://localhost:3000/health
curl http://localhost:4000/health
```

### Chat

Chat using the primary model (`ai/qwen3`):

```bash
curl -X POST http://localhost:3000/api/chat \
  -H "Content-Type: application/json" \
  -d '{"messages": [{"role": "user", "content": "What time is it?"}]}'
```

Chat using the small model (`ai/smollm2`):

```bash
curl -X POST http://localhost:3000/api/chat \
  -H "Content-Type: application/json" \
  -d '{"messages": [{"role": "user", "content": "Hello"}], "model": "small"}'
```

### MCP Tools

List all available tools from connected MCP servers:

```bash
curl http://localhost:3000/api/tools
```

Available tools:
- `get_time` — current date/time with optional timezone
- `calculate` — evaluate math expressions
- `notes_manage` — in-memory note CRUD (list/add/get/delete)
- Playwright browser tools — navigate, click, screenshot, extract content

Use a Playwright tool:

```bash
curl -X POST http://localhost:3000/api/chat \
  -H "Content-Type: application/json" \
  -d '{"messages": [{"role": "user", "content": "Use playwright to get the title of https://example.com"}]}'
```

### RAG

Check vector store status:

```bash
curl http://localhost:3000/api/rag/status
```

Ingest a document:

```bash
curl -X POST http://localhost:3000/api/ingest \
  -H "Content-Type: application/json" \
  -d '{"text": "Your document text here", "source": "my-docs"}'
```

Query with retrieved context (RAG-augmented chat):

```bash
curl -X POST http://localhost:3000/api/rag/query \
  -H "Content-Type: application/json" \
  -d '{"messages": [{"role": "user", "content": "What is RAG?"}]}'
```

The response includes a `contextUsed` field showing which document chunks were retrieved:

```json
{
  "message": { "role": "assistant", "content": "..." },
  "contextUsed": ["chunk 1 text", "chunk 2 text"]
}
```
