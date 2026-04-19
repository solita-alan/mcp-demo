import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";

type Note = {
  content: string;
  createdAt: string;
};

const notes = new Map<string, Note>();

export function createServer(): McpServer {
  const server = new McpServer({
    name: "tii-demo-mcp",
    version: "1.0.0",
  });

  server.tool(
    "get_time",
    "Get the current date and time, optionally in a specific timezone",
    {
      timezone: z
        .string()
        .optional()
        .describe("IANA timezone like 'America/New_York'"),
    },
    async ({ timezone }) => {
      try {
        const formatted = new Intl.DateTimeFormat(undefined, {
          dateStyle: "full",
          timeStyle: "long",
          timeZone: timezone,
        }).format(new Date());

        return {
          content: [{ type: "text", text: formatted }],
        };
      } catch (error) {
        const message =
          error instanceof Error ? error.message : "Invalid timezone provided";
        return {
          content: [{ type: "text", text: `Error: ${message}` }],
        };
      }
    }
  );

  server.tool(
    "notes_manage",
    "Manage a simple notes store - create, list, get, or delete notes",
    {
      action: z
        .enum(["list", "add", "get", "delete"])
        .describe("Action to perform"),
      id: z.string().optional().describe("Note ID (required for get/delete)"),
      content: z.string().optional().describe("Note content (required for add)"),
    },
    async ({ action, id, content }) => {
      if (action === "list") {
        if (notes.size === 0) {
          return {
            content: [{ type: "text", text: "No notes found." }],
          };
        }

        const lines = Array.from(notes.entries()).map(([noteId, note]) => {
          const preview = note.content.length > 60
            ? `${note.content.slice(0, 60)}...`
            : note.content;
          return `${noteId}: ${preview}`;
        });

        return {
          content: [{ type: "text", text: lines.join("\n") }],
        };
      }

      if (action === "add") {
        if (!content) {
          return {
            content: [{ type: "text", text: "Error: content is required for add." }],
          };
        }

        const noteId = Math.random().toString(36).slice(2, 10);
        notes.set(noteId, {
          content,
          createdAt: new Date().toISOString(),
        });

        return {
          content: [{ type: "text", text: `Added note with ID: ${noteId}` }],
        };
      }

      if (action === "get") {
        if (!id) {
          return {
            content: [{ type: "text", text: "Error: id is required for get." }],
          };
        }

        const note = notes.get(id);
        if (!note) {
          return {
            content: [{ type: "text", text: `Note not found for ID: ${id}` }],
          };
        }

        return {
          content: [
            {
              type: "text",
              text: `ID: ${id}\nCreated: ${note.createdAt}\nContent: ${note.content}`,
            },
          ],
        };
      }

      if (action === "delete") {
        if (!id) {
          return {
            content: [{ type: "text", text: "Error: id is required for delete." }],
          };
        }

        const deleted = notes.delete(id);
        if (!deleted) {
          return {
            content: [{ type: "text", text: `Note not found for ID: ${id}` }],
          };
        }

        return {
          content: [{ type: "text", text: `Deleted note with ID: ${id}` }],
        };
      }

      return {
        content: [{ type: "text", text: "Error: unsupported action." }],
      };
    }
  );

  server.tool(
    "calculate",
    "Evaluate a mathematical expression safely",
    {
      expression: z
        .string()
        .describe("Math expression like '2 + 3 * 4' or 'Math.sqrt(16)'"),
    },
    async ({ expression }) => {
      const allowedChars = /^[0-9+\-*/%().\sA-Za-z_]+$/;
      if (!allowedChars.test(expression)) {
        return {
          content: [{ type: "text", text: "Error: expression contains invalid characters." }],
        };
      }

      const withoutMathCalls = expression.replace(/Math\.[A-Za-z0-9_]+/g, "");
      if (/[A-Za-z_]/.test(withoutMathCalls)) {
        return {
          content: [{ type: "text", text: "Error: only Math.<function> identifiers are allowed." }],
        };
      }

      try {
        const result = new Function(`return ${expression}`)();
        return {
          content: [{ type: "text", text: String(result) }],
        };
      } catch (error) {
        const message =
          error instanceof Error ? error.message : "Failed to evaluate expression";
        return {
          content: [{ type: "text", text: `Error: ${message}` }],
        };
      }
    }
  );

  return server;
}
