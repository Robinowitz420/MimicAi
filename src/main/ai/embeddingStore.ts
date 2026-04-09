/**
 * Embedding Store - SQLite storage for message embeddings
 * Stores embeddings for semantic search across all messages
 */

import Database from 'better-sqlite3'
import * as path from 'node:path'
import { app } from 'electron'
import type { MessageEmbedding } from './embeddingService.js'
import { generateEmbedding, cosineSimilarity } from './embeddingService.js'

let db: Database.Database | null = null

function getDb(): Database.Database {
  if (db) return db
  
  const dbPath = path.join(app.getPath('userData'), 'embeddings.db')
  db = new Database(dbPath)
  
  // Create embeddings table
  db.exec(`
    CREATE TABLE IF NOT EXISTS message_embeddings (
      message_id TEXT PRIMARY KEY,
      embedding BLOB NOT NULL,
      text TEXT NOT NULL,
      created_at TEXT NOT NULL,
      indexed_at TEXT NOT NULL
    );
    
    CREATE INDEX IF NOT EXISTS idx_created_at ON message_embeddings(created_at);
  `)
  
  return db
}

/**
 * Store a message embedding
 */
export function storeEmbedding(messageId: string, embedding: number[], text: string, createdAt: string): void {
  const database = getDb()
  
  // Convert embedding array to Buffer for storage
  const embeddingBuffer = Buffer.from(new Float32Array(embedding).buffer)
  
  const stmt = database.prepare(`
    INSERT OR REPLACE INTO message_embeddings (message_id, embedding, text, created_at, indexed_at)
    VALUES (?, ?, ?, ?, ?)
  `)
  
  stmt.run(messageId, embeddingBuffer, text, createdAt, new Date().toISOString())
}

/**
 * Store multiple embeddings in batch
 */
export function storeEmbeddingsBatch(embeddings: MessageEmbedding[]): void {
  const database = getDb()
  
  const stmt = database.prepare(`
    INSERT OR REPLACE INTO message_embeddings (message_id, embedding, text, created_at, indexed_at)
    VALUES (?, ?, ?, ?, ?)
  `)
  
  const insertMany = database.transaction((items: MessageEmbedding[]) => {
    const indexedAt = new Date().toISOString()
    for (const item of items) {
      const embeddingBuffer = Buffer.from(new Float32Array(item.embedding).buffer)
      stmt.run(item.messageId, embeddingBuffer, item.text, item.createdAt, indexedAt)
    }
  })
  
  insertMany(embeddings)
}

/**
 * Get embedding for a message
 */
export function getEmbedding(messageId: string): MessageEmbedding | null {
  const database = getDb()
  
  const stmt = database.prepare(`
    SELECT message_id, embedding, text, created_at
    FROM message_embeddings
    WHERE message_id = ?
  `)
  
  const row = stmt.get(messageId) as { message_id: string; embedding: Buffer; text: string; created_at: string } | undefined
  
  if (!row) return null
  
  // Convert Buffer back to number array
  const embedding = Array.from(new Float32Array(row.embedding.buffer))
  
  return {
    messageId: row.message_id,
    embedding,
    text: row.text,
    createdAt: row.created_at,
  }
}

/**
 * Get all embeddings (for semantic search)
 */
export function getAllEmbeddings(): MessageEmbedding[] {
  const database = getDb()
  
  const stmt = database.prepare(`
    SELECT message_id, embedding, text, created_at
    FROM message_embeddings
    ORDER BY created_at DESC
  `)
  
  const rows = stmt.all() as Array<{ message_id: string; embedding: Buffer; text: string; created_at: string }>
  
  return rows.map(row => ({
    messageId: row.message_id,
    embedding: Array.from(new Float32Array(row.embedding.buffer)),
    text: row.text,
    createdAt: row.created_at,
  }))
}

/**
 * Semantic search: find messages similar to query
 */
export async function semanticSearch(
  query: string,
  options: {
    limit?: number
    minSimilarity?: number
    contactFilter?: string
  } = {}
): Promise<Array<{ messageId: string; text: string; createdAt: string; similarity: number }>> {
  const { limit = 10, minSimilarity = 0.5 } = options
  
  // Generate embedding for query
  const queryEmbedding = await generateEmbedding(query)
  
  // Get all embeddings
  const allEmbeddings = getAllEmbeddings()
  
  // Calculate similarities
  const results = allEmbeddings.map(item => ({
    messageId: item.messageId,
    text: item.text,
    createdAt: item.createdAt,
    similarity: cosineSimilarity(queryEmbedding, item.embedding),
  }))
  
  // Filter and sort
  return results
    .filter(r => r.similarity >= minSimilarity)
    .sort((a, b) => b.similarity - a.similarity)
    .slice(0, limit)
}

/**
 * Get count of indexed messages
 */
export function getEmbeddingCount(): number {
  const database = getDb()
  const stmt = database.prepare('SELECT COUNT(*) as count FROM message_embeddings')
  const result = stmt.get() as { count: number }
  return result.count
}

/**
 * Check if a message has an embedding
 */
export function hasEmbedding(messageId: string): boolean {
  const database = getDb()
  const stmt = database.prepare('SELECT 1 FROM message_embeddings WHERE message_id = ?')
  return stmt.get(messageId) !== undefined
}

/**
 * Delete all embeddings (for rebuild)
 */
export function clearAllEmbeddings(): void {
  const database = getDb()
  database.exec('DELETE FROM message_embeddings')
}

/**
 * Close database connection
 */
export function closeDb(): void {
  if (db) {
    db.close()
    db = null
  }
}
