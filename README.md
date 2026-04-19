# TII Demo

A minimal local AI app stack with:
- Node.js backend service (`backend`)
- MCP tools server (`mcp-server`)
- Local LLM via Docker Models (`llm` provider)

The backend talks to the MCP server for tools and to a local Docker Model Runner endpoint for chat completions.

## Prerequisites

- Docker Desktop 4.40+
- Docker Model Runner enabled in Docker Desktop

## Start

```bash
docker compose up --build
```

## Test

Backend health:

```bash
curl -sS http://localhost:3000/health
```

MCP server health:

```bash
curl -sS http://localhost:4000/health
```

List tools exposed by backend:

```bash
curl -sS http://localhost:3000/api/tools
```

Chat with backend:

```bash
curl -sS -X POST http://localhost:3000/api/chat \
  -H "Content-Type: application/json" \
  -d '{"message":"Say hello and list available tools."}'
```

## Architecture

```text
+-------------------+         +-----------------------+
|      backend      | ------> |      mcp-server       |
|   :3000 (Node)    |         |   :4000 (/mcp,health) |
+---------+---------+         +-----------------------+
          |
          v
+-------------------+
|    llm provider   |
| Docker Models/DMR |
|  ai/qwen2.5-coder |
+-------------------+
```
