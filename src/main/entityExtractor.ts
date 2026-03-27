/**
 * Entity Extractor - Extract structured knowledge from timeline events
 * 
 * Uses pattern matching and heuristics to extract personal facts from messages.
 * Can optionally use LLM for more complex extraction.
 */

import type { IdentityEvent } from '../types/identity.types.js'
import type {
  KnowledgeEntity,
  KnowledgeRelation,
  ExtractedEntities,
  KnowledgeEntityCategory,
} from '../types/knowledge.types.js'
import { generateEntityId, generateRelationId } from './knowledgeStore.js'

/**
 * Pattern definitions for entity extraction
 */
const ENTITY_PATTERNS: Array<{
  category: KnowledgeEntityCategory
  patterns: Array<{
    regex: RegExp
    extractName: (match: RegExpMatchArray) => string
    extractValue?: (match: RegExpMatchArray) => string | undefined
    aliases?: (match: RegExpMatchArray) => string[]
    confidence: number
  }>
}> = [
  // Pet patterns
  {
    category: 'pet',
    patterns: [
      {
        regex: /\b(?:my|our)\s+(cat|kitten|kitty|dog|puppy|pup|pet)\s+(\w+)\b/i,
        extractName: (m) => m[2],
        extractValue: (m) => m[1],
        confidence: 0.85,
      },
      {
        regex: /\b(\w+)\s+(?:is|was)\s+(?:my|our)\s+(cat|kitten|kitty|dog|puppy|pup)\b/i,
        extractName: (m) => m[1],
        extractValue: (m) => m[2],
        confidence: 0.85,
      },
      {
        regex: /\b(?:my|our)\s+(cat|kitten|kitty|dog|puppy|pup)\s+(?:named|called)\s+(\w+)\b/i,
        extractName: (m) => m[2],
        extractValue: (m) => m[1],
        confidence: 0.9,
      },
      {
        regex: /\b(?:got|adopted|bought)\s+(?:a\s+)?(?:new\s+)?(cat|kitten|kitty|dog|puppy|pup)\s+(?:named|called)\s+(\w+)\b/i,
        extractName: (m) => m[2],
        extractValue: (m) => m[1],
        confidence: 0.9,
      },
      {
        regex: /\b(\w+)\s+(?:the\s+)?(cat|kitten|kitty|dog|puppy|pup)\b/i,
        extractName: (m) => m[1],
        extractValue: (m) => m[2],
        confidence: 0.7,
      },
    ],
  },
  // Person patterns (family, friends)
  {
    category: 'person',
    patterns: [
      {
        regex: /\b(?:my|our)\s+(mom|mother|dad|father|sister|brother|son|daughter|wife|husband|boyfriend|girlfriend|partner)\b/i,
        extractName: (m) => m[1],
        confidence: 0.9,
      },
      {
        regex: /\b(?:my|our)\s+(mom|mother|dad|father|sister|brother|son|daughter|wife|husband|boyfriend|girlfriend|partner)\s+(?:named|called)\s+(\w+)\b/i,
        extractName: (m) => m[2],
        extractValue: (m) => m[1],
        confidence: 0.9,
      },
    ],
  },
  // Possession patterns
  {
    category: 'possession',
    patterns: [
      {
        regex: /\b(?:my|our)\s+(car|phone|computer|laptop|truck|vehicle|bike|motorcycle)\s+(?:is|was|named|called)\s+(\w+)\b/i,
        extractName: (m) => m[2],
        extractValue: (m) => m[1],
        confidence: 0.85,
      },
      {
        regex: /\b(?:got|bought)\s+(?:a\s+)?(?:new\s+)?(car|phone|computer|laptop|truck|vehicle|bike|motorcycle)\b/i,
        extractName: (m) => m[1],
        confidence: 0.7,
      },
    ],
  },
  // Work patterns
  {
    category: 'work',
    patterns: [
      {
        regex: /\b(?:work|working)\s+(?:at|for)\s+([\w\s]+?)(?:\.|,|!|\?|$)/i,
        extractName: (m) => m[1].trim(),
        confidence: 0.8,
      },
      {
        regex: /\b(?:my)\s+(?:job|work|company)\s+(?:is|at)\s+([\w\s]+?)(?:\.|,|!|\?|$)/i,
        extractName: (m) => m[1].trim(),
        confidence: 0.8,
      },
    ],
  },
  // Preference patterns
  {
    category: 'preference',
    patterns: [
      {
        regex: /\b(?:my|the)\s+favorite\s+(food|color|movie|song|band|game|sport)\s+(?:is|was)\s+([\w\s]+?)(?:\.|,|!|\?|$)/i,
        extractName: (m) => m[1],
        extractValue: (m) => m[2].trim(),
        confidence: 0.85,
      },
      {
        regex: /\b(?:i\s+)?(?:really\s+)?(?:love|like|enjoy)\s+([\w\s]+?)(?:\.|,|!|\?|$)/i,
        extractName: (m) => m[1].trim(),
        confidence: 0.6,
      },
    ],
  },
]

/**
 * Extract entities from a single text using pattern matching
 */
export function extractEntitiesFromText(
  text: string,
  source: KnowledgeEntity['source']
): { entities: KnowledgeEntity[]; relations: KnowledgeRelation[] } {
  const entities: KnowledgeEntity[] = []
  const relations: KnowledgeRelation[] = []

  for (const { category, patterns } of ENTITY_PATTERNS) {
    for (const pattern of patterns) {
      const matches = text.matchAll(new RegExp(pattern.regex.source, pattern.regex.flags))

      for (const match of matches) {
        const name = pattern.extractName(match)
        if (!name || name.length < 2 || name.length > 50) continue

        // Skip common words that might be false positives
        const skipWords = ['the', 'a', 'an', 'is', 'was', 'are', 'were', 'been', 'being', 'have', 'has', 'had']
        if (skipWords.includes(name.toLowerCase())) continue

        const value = pattern.extractValue ? pattern.extractValue(match) : undefined
        const aliases = pattern.aliases ? pattern.aliases(match) : []

        const entity: KnowledgeEntity = {
          id: generateEntityId(),
          category,
          name,
          value,
          aliases: [name.toLowerCase(), ...aliases],
          source,
          confidence: pattern.confidence,
          lastUpdated: new Date().toISOString(),
          mentionCount: 1,
        }

        entities.push(entity)

        // Create relation if value exists
        if (value) {
          relations.push({
            id: generateRelationId(),
            subjectId: entity.id,
            predicate: 'is_a',
            value: value.toLowerCase(),
            confidence: pattern.confidence,
            source,
          })
        }
      }
    }
  }

  return { entities, relations }
}

/**
 * Extract entities from multiple timeline events
 */
export function extractEntitiesFromTimeline(
  events: IdentityEvent[],
  options?: { limit?: number; minConfidence?: number }
): { entities: KnowledgeEntity[]; relations: KnowledgeRelation[]; stats: { processed: number; extracted: number } } {
  const allEntities: KnowledgeEntity[] = []
  const allRelations: KnowledgeRelation[] = []
  const minConfidence = options?.minConfidence ?? 0.5
  const limit = options?.limit ?? 1000

  const eventsToProcess = events.slice(0, limit)

  for (const event of eventsToProcess) {
    const text = event.text
    if (!text || text.length < 10) continue

    const source: KnowledgeEntity['source'] = {
      type: event.kind === 'message' ? 'message' : event.kind === 'post' ? 'post' : 'message',
      sourceId: event.source,
      text: text.slice(0, 200),
      timestamp: event.createdAt,
    }

    const { entities, relations } = extractEntitiesFromText(text, source)

    // Filter by confidence
    const filteredEntities = entities.filter((e) => e.confidence >= minConfidence)
    const filteredRelations = relations.filter((r) => r.confidence >= minConfidence)

    allEntities.push(...filteredEntities)
    allRelations.push(...filteredRelations)
  }

  return {
    entities: allEntities,
    relations: allRelations,
    stats: {
      processed: eventsToProcess.length,
      extracted: allEntities.length,
    },
  }
}

/**
 * Merge extracted entities with existing ones
 * Deduplicates by name+category and updates confidence
 */
export function mergeEntities(
  existing: KnowledgeEntity[],
  extracted: KnowledgeEntity[]
): KnowledgeEntity[] {
  const merged = new Map<string, KnowledgeEntity>()

  // Add existing entities
  for (const entity of existing) {
    const key = `${entity.category}:${entity.name.toLowerCase()}`
    merged.set(key, entity)
  }

  // Merge extracted entities
  for (const entity of extracted) {
    const key = `${entity.category}:${entity.name.toLowerCase()}`
    const existingEntity = merged.get(key)

    if (existingEntity) {
      // Update existing entity
      existingEntity.mentionCount += 1
      existingEntity.confidence = Math.min(1, existingEntity.confidence + 0.1)
      existingEntity.lastUpdated = new Date().toISOString()

      // Merge aliases
      for (const alias of entity.aliases) {
        if (!existingEntity.aliases.includes(alias)) {
          existingEntity.aliases.push(alias)
        }
      }

      // Update source if new one is more recent
      if (entity.source.timestamp && existingEntity.source.timestamp) {
        if (new Date(entity.source.timestamp) > new Date(existingEntity.source.timestamp)) {
          existingEntity.source = entity.source
        }
      }
    } else {
      // Add new entity
      merged.set(key, entity)
    }
  }

  return Array.from(merged.values())
}

/**
 * Build an LLM prompt for entity extraction (for complex cases)
 */
export function buildExtractionPrompt(text: string): string {
  return `Extract personal facts and entities from this text. Focus on:
- Pet names and types (cat, dog, etc.)
- Family member names and relationships
- Possessions (car, phone, etc.)
- Work/company information
- Preferences and favorites

Text:
"${text}"

Output as JSON with this structure:
{
  "entities": [
    { "category": "pet|person|possession|work|preference|...", "name": "...", "value": "...", "confidence": 0.0-1.0 }
  ]
}

Only include entities you're confident about. Use confidence 0.9+ for explicit statements like "my cat Boons", 0.7 for implied references.`
}

/**
 * Parse LLM extraction response
 */
export function parseExtractionResponse(
  response: string,
  source: KnowledgeEntity['source']
): ExtractedEntities {
  try {
    // Try to extract JSON from response
    const jsonMatch = response.match(/\{[\s\S]*\}/)
    if (!jsonMatch) {
      return { entities: [], relations: [] }
    }

    const parsed = JSON.parse(jsonMatch[0]) as ExtractedEntities

    // Validate and clean entities
    const validEntities = (parsed.entities || [])
      .filter((e) => e.name && e.name.length >= 2 && e.confidence >= 0.5)
      .map((e) => ({
        ...e,
        category: e.category as KnowledgeEntityCategory,
        aliases: e.aliases || [e.name.toLowerCase()],
      }))

    return {
      entities: validEntities,
      relations: parsed.relations || [],
    }
  } catch {
    return { entities: [], relations: [] }
  }
}
