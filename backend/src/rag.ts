import { QdrantClient } from "@qdrant/js-client-rest";
import OpenAI from "openai";

const COLLECTION = "documents";
const VECTOR_SIZE = 768; // nomic-embed-text-v1.5 dimensions
const EMBEDDING_MODEL = process.env.EMBEDDING_MODEL || "ai/nomic-embed-text-v1.5";

let qdrant: QdrantClient;
let embedder: OpenAI;

// Seed documents for the demo
const SEED_DOCUMENTS = [
  {
    source: "docker-docs",
    text: "Docker Model Runner (DMR) makes it easy to manage, run, and deploy AI models using Docker. It serves models via OpenAI and Ollama-compatible APIs from within Docker Desktop and Docker Engine. Models are pulled from Docker Hub on first use and cached locally.",
  },
  {
    source: "ai-concepts",
    text: "Retrieval-Augmented Generation (RAG) is a technique that combines a retrieval system with a generative language model. Instead of relying solely on trained knowledge, RAG fetches relevant documents from an external store and injects them into the prompt, improving factual accuracy and enabling knowledge updates without retraining.",
  },
  {
    source: "vector-db",
    text: "Qdrant is a high-performance vector similarity search engine and vector database. It stores points (vectors + payloads) in collections and supports fast approximate nearest-neighbour search using HNSW indexing. Qdrant supports Cosine, Dot, and Euclidean distance metrics.",
  },
  {
    source: "mcp-docs",
    text: "The Model Context Protocol (MCP) is an open protocol that standardizes how applications provide context to LLMs. MCP servers expose tools, resources, and prompts. MCP clients connect to one or more servers and make their capabilities available to the language model.",
  },
  {
    source: "nvidia-docs",
    text: "NVIDIA Isaac Sim is a robotics simulation platform built on NVIDIA Omniverse. It provides physically accurate virtual environments for developing and testing AI-based robots. Isaac Sim supports ROS2, synthetic data generation, and domain randomization for training perception models.",
  },
];

async function embed(inputs: string[]): Promise<number[][]> {
  const response = await embedder.embeddings.create({
    model: EMBEDDING_MODEL,
    input: inputs,
  });
  return response.data.map((d) => d.embedding);
}

function chunkText(text: string): string[] {
  const paragraphs = text.split(/\n\n+/).map((p) => p.trim()).filter(Boolean);
  const chunks: string[] = [];
  for (const para of paragraphs) {
    if (para.length <= 500) {
      chunks.push(para);
    } else {
      // Split long paragraphs at sentence boundaries
      const sentences = para.split(/(?<=\. )/);
      let current = "";
      for (const sentence of sentences) {
        if ((current + sentence).length > 500 && current) {
          chunks.push(current.trim());
          current = sentence;
        } else {
          current += sentence;
        }
      }
      if (current.trim()) chunks.push(current.trim());
    }
  }
  return chunks.length > 0 ? chunks : [text.slice(0, 500)];
}

export async function initRag(): Promise<void> {
  qdrant = new QdrantClient({ url: process.env.QDRANT_URL || "http://qdrant:6333" });

  embedder = new OpenAI({
    baseURL: process.env.EMBEDDING_URL || "http://embedding:80/v1",
    apiKey: "not-needed",
  });

  // Create collection if it doesn't exist
  const exists = await qdrant.collectionExists(COLLECTION);
  if (!exists.exists) {
    await qdrant.createCollection(COLLECTION, {
      vectors: { size: VECTOR_SIZE, distance: "Cosine" },
    });
    console.log(`Created Qdrant collection: ${COLLECTION}`);
  }

  // Seed documents if enabled and collection is empty
  if (process.env.SEED_DOCUMENTS === "true") {
    const countResult = await qdrant.count(COLLECTION);
    if (countResult.count === 0) {
      console.log("Seeding RAG with sample documents...");
      for (const doc of SEED_DOCUMENTS) {
        await ingestDocument(doc.text, doc.source);
      }
      console.log("RAG seeding complete");
    }
  }

  console.log("RAG initialized");
}

export async function ingestDocument(text: string, source = "unknown"): Promise<number> {
  const chunks = chunkText(text);
  const vectors = await embed(chunks);

  const points = chunks.map((chunk, i) => ({
    id: crypto.randomUUID(),
    vector: vectors[i],
    payload: {
      text: chunk,
      source,
      chunkIndex: i,
      ingestedAt: new Date().toISOString(),
    },
  }));

  await qdrant.upsert(COLLECTION, { wait: true, points });
  return chunks.length;
}

export async function retrieveContext(query: string, topK = 5): Promise<string[]> {
  const [queryVector] = await embed([query]);
  const results = await qdrant.search(COLLECTION, {
    vector: queryVector,
    limit: topK,
    with_payload: true,
  });

  return results
    .filter((r) => r.payload?.text)
    .map((r) => r.payload!.text as string);
}

export async function getDocumentCount(): Promise<number> {
  const result = await qdrant.count(COLLECTION);
  return result.count;
}
