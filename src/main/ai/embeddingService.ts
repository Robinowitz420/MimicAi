/**
 * Embedding Service - Generate embeddings for semantic search
 * Uses Ollama's nomic-embed-text model for high-quality embeddings
 */

import { getOllamaConfig } from '../settingsStore.js'

export type MessageEmbedding = {
  messageId: string
  embedding: number[]
  text: string
  createdAt: string
}

/**
 * Generate embedding for a single text using Ollama nomic-embed-text
 */
export async function generateEmbedding(text: string): Promise<number[]> {
  const config = await getOllamaConfig()
  const baseUrl = config.endpoint || 'http://localhost:11434'
  
  try {
    const response = await fetch(`${baseUrl}/api/embeddings`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: 'nomic-embed-text',
        prompt: text,
      }),
    })
    
    if (!response.ok) {
      throw new Error(`Ollama embedding API error: ${response.status} ${response.statusText}`)
    }
    
    const data = await response.json() as { embedding: number[] }
    return data.embedding
  } catch (error) {
    console.error('[EmbeddingService] Error generating embedding:', error)
    throw error
  }
}

/**
 * Generate embeddings for multiple texts in batch
 */
export async function generateEmbeddingsBatch(
  texts: string[],
  onProgress?: (current: number, total: number) => void
): Promise<number[][]> {
  const embeddings: number[][] = []
  
  for (let i = 0; i < texts.length; i++) {
    const embedding = await generateEmbedding(texts[i])
    embeddings.push(embedding)
    
    if (onProgress) {
      onProgress(i + 1, texts.length)
    }
    
    // Small delay to avoid overwhelming Ollama
    if (i < texts.length - 1) {
      await new Promise(resolve => setTimeout(resolve, 100))
    }
  }
  
  return embeddings
}

/**
 * Calculate cosine similarity between two embeddings
 */
export function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length !== b.length) {
    throw new Error('Embeddings must have the same length')
  }
  
  let dotProduct = 0
  let normA = 0
  let normB = 0
  
  for (let i = 0; i < a.length; i++) {
    dotProduct += a[i] * b[i]
    normA += a[i] * a[i]
    normB += b[i] * b[i]
  }
  
  return dotProduct / (Math.sqrt(normA) * Math.sqrt(normB))
}

/**
 * Find most similar embeddings using cosine similarity
 */
export function findMostSimilar(
  queryEmbedding: number[],
  embeddings: Array<{ embedding: number[]; data: any }>,
  topK = 10
): Array<{ similarity: number; data: any }> {
  const similarities = embeddings.map(item => ({
    similarity: cosineSimilarity(queryEmbedding, item.embedding),
    data: item.data,
  }))
  
  return similarities
    .sort((a, b) => b.similarity - a.similarity)
    .slice(0, topK)
}
