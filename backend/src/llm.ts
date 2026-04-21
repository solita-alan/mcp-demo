import OpenAI from "openai";
import { getToolsForOpenAI, callTool } from "./mcp-client.js";

// Primary model (more capable)
const primaryClient = new OpenAI({
  baseURL: process.env.LLM_URL || "http://llm:80/v1",
  apiKey: "not-needed",
});
const PRIMARY_MODEL = process.env.LLM_MODEL || "ai/qwen3";

// Small model (faster, less capable)
const smallClient = new OpenAI({
  baseURL: process.env.LLM_SMALL_URL || "http://llm-small:80/v1",
  apiKey: "not-needed",
});
const SMALL_MODEL = process.env.LLM_SMALL_MODEL || "ai/smollm2";

const MAX_TOOL_ITERATIONS = 10;

interface Message {
  role: "system" | "user" | "assistant" | "tool";
  content: string;
  tool_call_id?: string;
}

type ModelChoice = "primary" | "small";

function getClient(model: ModelChoice) {
  return model === "small"
    ? { client: smallClient, modelName: SMALL_MODEL }
    : { client: primaryClient, modelName: PRIMARY_MODEL };
}

export async function chat(messages: Message[], model: ModelChoice = "primary", context?: string[]): Promise<string> {
  const { client: openai, modelName } = getClient(model);
  const tools = await getToolsForOpenAI();

  const conversationMessages: OpenAI.ChatCompletionMessageParam[] = [];

  // Add system prompt if not already provided
  const hasSystemMessage = messages.some((m) => m.role === "system");
  if (!hasSystemMessage) {
    let systemContent = "";

    if (context && context.length > 0) {
      systemContent += `Use the following retrieved context to answer the user's question accurately. If the context does not contain relevant information, say so and answer from general knowledge.\n\nRetrieved context:\n---\n${context.join("\n\n")}\n---\n\n`;
    }

    if (tools.length > 0) {
      systemContent += 'You are a helpful assistant. You MUST use the available tools to answer questions. Do NOT describe what tools you have - USE them. When asked about the time, call get_time. When asked to do math, call calculate. When asked about notes, call notes_manage. Never say "I have access to" - just call the tool directly.';
    } else {
      systemContent += "You are a helpful assistant.";
    }

    conversationMessages.push({ role: "system", content: systemContent });
  }

  // Add user messages
  conversationMessages.push(
    ...messages.map((m) => {
      if (m.role === "tool") {
        return { role: "tool" as const, content: m.content, tool_call_id: m.tool_call_id! };
      }
      return { role: m.role, content: m.content };
    })
  );

  let iterations = 0;

  while (iterations < MAX_TOOL_ITERATIONS) {
    const response = await openai.chat.completions.create({
      model: modelName,
      messages: conversationMessages,
      tools: tools.length > 0 ? tools : undefined,
      tool_choice: tools.length > 0 ? "auto" : undefined,
      max_tokens: 2048,
    });

    const choice = response.choices[0];
    console.log(`LLM response (${modelName}):`, JSON.stringify(choice.message, null, 2));
    const assistantMessage = choice.message;

    // If no tool calls, return the final response
    if (!assistantMessage.tool_calls || assistantMessage.tool_calls.length === 0) {
      if (assistantMessage.content) {
        return assistantMessage.content;
      }
      // Model returned empty content - ask it to summarize
      conversationMessages.push({ role: "assistant", content: "" });
      conversationMessages.push({
        role: "user",
        content: "Please provide your response based on the tool results above.",
      });
      const retry = await openai.chat.completions.create({
        model: modelName,
        messages: conversationMessages,
        max_tokens: 2048,
      });
      return retry.choices[0].message.content || "No response generated.";
    }

    // Add assistant message with tool calls to conversation
    conversationMessages.push(assistantMessage);

    // Execute each tool call
    for (const toolCall of assistantMessage.tool_calls) {
      try {
        const args = JSON.parse(toolCall.function.arguments);
        const result = await callTool(toolCall.function.name, args);
        conversationMessages.push({
          role: "tool",
          tool_call_id: toolCall.id,
          content: result,
        });
      } catch (err) {
        conversationMessages.push({
          role: "tool",
          tool_call_id: toolCall.id,
          content: `Error calling tool: ${err instanceof Error ? err.message : String(err)}`,
        });
      }
    }

    iterations++;
  }

  // If we hit max iterations, get a final response without tools
  const finalResponse = await openai.chat.completions.create({
    model: modelName,
    messages: conversationMessages,
    max_tokens: 2048,
  });

  const finalChoice = finalResponse.choices[0];
  console.log(`LLM final response (${modelName}):`, JSON.stringify(finalChoice.message, null, 2));

  if (finalChoice.message.content) {
    return finalChoice.message.content;
  }

  conversationMessages.push({ role: "assistant", content: "" });
  conversationMessages.push({
    role: "user",
    content: "Please provide your response based on the tool results above.",
  });
  const summaryResponse = await openai.chat.completions.create({
    model: modelName,
    messages: conversationMessages,
    max_tokens: 2048,
  });
  return summaryResponse.choices[0].message.content || "No response generated.";
}
