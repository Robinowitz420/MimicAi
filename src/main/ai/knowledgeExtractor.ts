import type { IdentityEvent } from '../../types/identity.types.js'
import { loadIdentityTimeline } from '../identityStore.js'
import { getOllamaConfig } from '../settingsStore.js'
import * as fs from 'node:fs/promises'
import * as path from 'node:path'

async function callGranite(prompt: string): Promise<string> {
  const { endpoint, model } = await getOllamaConfig()
  const res = await fetch(`${endpoint}/api/generate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ model, prompt, stream: false }),
  })
  if (!res.ok) {
    throw new Error(`Ollama request failed: ${res.status} ${res.statusText}`)
  }
  const json = (await res.json()) as { response?: string }
  return json.response ?? ''
}

export type Entity = {
  id: string // unique identifier
  type: 'person' | 'place' | 'object' | 'event' | 'organization' | 'concept'
  name: string
  aliases: string[] // other names/references
  attributes: Record<string, string> // key facts about this entity
  firstMentioned: string | null // ISO date
  lastMentioned: string | null // ISO date
  mentionCount: number
  confidence: number // 0-1, how confident we are this entity is correctly identified
}

export type Relationship = {
  id: string
  fromEntityId: string
  toEntityId: string
  relationshipType: string // "spouse_of", "friend_of", "works_at", "located_at", etc.
  attributes: Record<string, string> // additional context
  confidence: number
}

export type KnowledgeBase = {
  entities: Entity[]
  relationships: Relationship[]
  generatedAt: string
  messageCount: number // how many messages were analyzed
}

/**
 * Extract entities and relationships from messages using Granite
 */
export async function extractKnowledge(
  messages: IdentityEvent[],
  onProgress?: (current: number, total: number) => void
): Promise<KnowledgeBase> {
  console.log(`[KnowledgeExtractor] Extracting knowledge from ${messages.length} messages...`)
  
  // Process messages in batches to avoid overwhelming Granite
  const batchSize = 1000
  const batches: IdentityEvent[][] = []
  
  for (let i = 0; i < messages.length; i += batchSize) {
    batches.push(messages.slice(i, i + batchSize))
  }
  
  const allEntities: Entity[] = []
  const allRelationships: Relationship[] = []
  
  for (let i = 0; i < batches.length; i++) {
    const batch = batches[i]
    onProgress?.(i + 1, batches.length)
    
    // Sample from batch (take every Nth message to get representative sample)
    const sampleSize = Math.min(200, batch.length)
    const step = Math.max(1, Math.floor(batch.length / sampleSize))
    const sampled = batch.filter((_, idx) => idx % step === 0).slice(0, sampleSize)
    
    const messageLines = sampled.map(e => {
      const ts = e.createdAt?.slice(0, 10) ?? 'no-date'
      const text = (e.text ?? '').replace(/\s+/g, ' ').trim().slice(0, 300)
      return `[${ts}] ${text}`
    })
    
    const prompt = `You are extracting structured knowledge from a user's messages.

MESSAGES (batch ${i + 1}/${batches.length}):
${messageLines.join('\n')}

Extract entities and relationships in JSON format:

{
  "entities": [
    {
      "type": "person|place|object|event|organization|concept",
      "name": "entity name",
      "aliases": ["other names"],
      "attributes": {"key": "value", "relationship": "spouse", "occupation": "teacher", etc.}
    },
    ...
  ],
  "relationships": [
    {
      "from": "entity name",
      "to": "entity name",
      "type": "spouse_of|friend_of|works_at|located_at|owns|etc",
      "attributes": {"since": "2020", etc.}
    },
    ...
  ]
}

Focus on:
- People (names, relationships, roles)
- Places (home, work, locations mentioned)
- Objects (possessions, vehicles, pets)
- Events (major life events)
- Organizations (employers, schools)

Return ONLY valid JSON. Be specific and factual.`

    try {
      const response = await callGranite(prompt)
      const jsonMatch = response.match(/\{[\s\S]*\}/)
      if (!jsonMatch) {
        console.warn(`[KnowledgeExtractor] No JSON in batch ${i + 1}, skipping`)
        continue
      }
      
      const parsed = JSON.parse(jsonMatch[0]) as {
        entities?: Array<{
          type: string
          name: string
          aliases?: string[]
          attributes?: Record<string, string>
        }>
        relationships?: Array<{
          from: string
          to: string
          type: string
          attributes?: Record<string, string>
        }>
      }
      
      // Process entities
      for (const e of parsed.entities ?? []) {
        const existing = allEntities.find(x => 
          x.name.toLowerCase() === e.name.toLowerCase() ||
          x.aliases.some(a => a.toLowerCase() === e.name.toLowerCase())
        )
        
        if (existing) {
          // Merge with existing
          existing.mentionCount++
          existing.lastMentioned = sampled[sampled.length - 1]?.createdAt ?? existing.lastMentioned
          existing.aliases = [...new Set([...existing.aliases, ...(e.aliases ?? [])])]
          existing.attributes = { ...existing.attributes, ...(e.attributes ?? {}) }
        } else {
          // Add new entity
          allEntities.push({
            id: `entity_${allEntities.length}`,
            type: e.type as Entity['type'],
            name: e.name,
            aliases: e.aliases ?? [],
            attributes: e.attributes ?? {},
            firstMentioned: sampled[0]?.createdAt ?? null,
            lastMentioned: sampled[sampled.length - 1]?.createdAt ?? null,
            mentionCount: 1,
            confidence: 0.8,
          })
        }
      }
      
      // Process relationships
      for (const r of parsed.relationships ?? []) {
        const fromEntity = allEntities.find(e => 
          e.name.toLowerCase() === r.from.toLowerCase() ||
          e.aliases.some(a => a.toLowerCase() === r.from.toLowerCase())
        )
        const toEntity = allEntities.find(e => 
          e.name.toLowerCase() === r.to.toLowerCase() ||
          e.aliases.some(a => a.toLowerCase() === r.to.toLowerCase())
        )
        
        if (fromEntity && toEntity) {
          const existing = allRelationships.find(rel =>
            rel.fromEntityId === fromEntity.id &&
            rel.toEntityId === toEntity.id &&
            rel.relationshipType === r.type
          )
          
          if (!existing) {
            allRelationships.push({
              id: `rel_${allRelationships.length}`,
              fromEntityId: fromEntity.id,
              toEntityId: toEntity.id,
              relationshipType: r.type,
              attributes: r.attributes ?? {},
              confidence: 0.8,
            })
          }
        }
      }
      
      console.log(`[KnowledgeExtractor] Batch ${i + 1}/${batches.length}: ${allEntities.length} entities, ${allRelationships.length} relationships`)
      
    } catch (err) {
      console.error(`[KnowledgeExtractor] Error processing batch ${i + 1}:`, err)
    }
  }
  
  console.log(`[KnowledgeExtractor] Extracted ${allEntities.length} entities and ${allRelationships.length} relationships`)
  
  return {
    entities: allEntities,
    relationships: allRelationships,
    generatedAt: new Date().toISOString(),
    messageCount: messages.length,
  }
}

/**
 * Save knowledge base to disk
 */
export async function saveKnowledgeBase(kb: KnowledgeBase): Promise<void> {
  const kbPath = path.join(process.cwd(), 'data', 'knowledge-base.json')
  await fs.mkdir(path.dirname(kbPath), { recursive: true })
  await fs.writeFile(kbPath, JSON.stringify(kb, null, 2), 'utf8')
  console.log(`[KnowledgeExtractor] Saved knowledge base to ${kbPath}`)
}

/**
 * Load knowledge base from disk
 */
export async function loadKnowledgeBase(): Promise<KnowledgeBase | null> {
  const kbPath = path.join(process.cwd(), 'data', 'knowledge-base.json')
  try {
    const content = await fs.readFile(kbPath, 'utf8')
    return JSON.parse(content) as KnowledgeBase
  } catch {
    return null
  }
}

/**
 * Query knowledge base for entities by name or type
 */
export function queryEntities(
  kb: KnowledgeBase,
  query: { name?: string; type?: Entity['type'] }
): Entity[] {
  let results = kb.entities
  
  if (query.name) {
    const nameLower = query.name.toLowerCase()
    results = results.filter(e =>
      e.name.toLowerCase().includes(nameLower) ||
      e.aliases.some(a => a.toLowerCase().includes(nameLower))
    )
  }
  
  if (query.type) {
    results = results.filter(e => e.type === query.type)
  }
  
  return results
}

/**
 * Get relationships for an entity
 */
export function getEntityRelationships(
  kb: KnowledgeBase,
  entityId: string
): Array<{ relationship: Relationship; relatedEntity: Entity }> {
  const results: Array<{ relationship: Relationship; relatedEntity: Entity }> = []
  
  for (const rel of kb.relationships) {
    if (rel.fromEntityId === entityId) {
      const entity = kb.entities.find(e => e.id === rel.toEntityId)
      if (entity) {
        results.push({ relationship: rel, relatedEntity: entity })
      }
    } else if (rel.toEntityId === entityId) {
      const entity = kb.entities.find(e => e.id === rel.fromEntityId)
      if (entity) {
        results.push({ relationship: rel, relatedEntity: entity })
      }
    }
  }
  
  return results
}

/**
 * Generate knowledge base from all timeline messages
 */
export async function generateKnowledgeBase(
  onProgress?: (current: number, total: number) => void
): Promise<KnowledgeBase> {
  const timeline = await loadIdentityTimeline()
  const messages = timeline?.events ?? []
  
  console.log(`[KnowledgeExtractor] Generating knowledge base from ${messages.length} messages`)
  
  return await extractKnowledge(messages, onProgress)
}
