/**
 * Personal Knowledge Store - Storage and retrieval of structured facts
 * 
 * This module provides:
 * - Loading/saving the knowledge store to disk
 * - Querying for entities by name, category, or relation
 * - Merging new extractions with existing knowledge
 */

import * as fs from 'fs'
import * as path from 'path'
import type {
  PersonalKnowledgeStore,
  KnowledgeEntity,
  KnowledgeRelation,
  KnowledgeQueryResult,
  KnowledgeEntityCategory,
} from '../types/knowledge.types.js'
import { app } from 'electron'

let cachedStore: PersonalKnowledgeStore | null = null

/**
 * Get the path to the knowledge store file
 */
function getStorePath(): string {
  const userDataPath = app.getPath('userData')
  return path.join(userDataPath, 'knowledge_store.json')
}

/**
 * Create an empty knowledge store
 */
function createEmptyStore(): PersonalKnowledgeStore {
  return {
    version: 1,
    lastUpdated: new Date().toISOString(),
    entities: [],
    relations: [],
    nameIndex: {},
    categoryIndex: {
      pet: [],
      person: [],
      place: [],
      possession: [],
      event: [],
      preference: [],
      relationship: [],
      health: [],
      work: [],
      hobby: [],
      misc: [],
    },
  }
}

/**
 * Load the knowledge store from disk
 */
export async function loadKnowledgeStore(): Promise<PersonalKnowledgeStore> {
  if (cachedStore) return cachedStore

  const storePath = getStorePath()

  try {
    if (!fs.existsSync(storePath)) {
      cachedStore = createEmptyStore()
      return cachedStore
    }

    const raw = await fs.promises.readFile(storePath, 'utf8')
    const parsed = JSON.parse(raw) as PersonalKnowledgeStore

    // Validate version
    if (parsed.version !== 1) {
      console.warn('[KnowledgeStore] Unknown version, creating fresh store')
      cachedStore = createEmptyStore()
      return cachedStore
    }

    cachedStore = parsed
    return cachedStore
  } catch (error) {
    console.error('[KnowledgeStore] Failed to load, creating fresh:', error)
    cachedStore = createEmptyStore()
    return cachedStore
  }
}

/**
 * Save the knowledge store to disk
 */
export async function saveKnowledgeStore(store: PersonalKnowledgeStore): Promise<void> {
  store.lastUpdated = new Date().toISOString()
  const storePath = getStorePath()

  try {
    await fs.promises.writeFile(storePath, JSON.stringify(store, null, 2))
    cachedStore = store
  } catch (error) {
    console.error('[KnowledgeStore] Failed to save:', error)
    throw error
  }
}

/**
 * Rebuild indexes from entities
 */
export function rebuildIndexes(store: PersonalKnowledgeStore): void {
  store.nameIndex = {}
  store.categoryIndex = {
    pet: [],
    person: [],
    place: [],
    possession: [],
    event: [],
    preference: [],
    relationship: [],
    health: [],
    work: [],
    hobby: [],
    misc: [],
  }

  for (const entity of store.entities) {
    // Name index
    const names = [entity.name, ...entity.aliases]
    for (const name of names) {
      const key = name.toLowerCase()
      if (!store.nameIndex[key]) {
        store.nameIndex[key] = []
      }
      if (!store.nameIndex[key].includes(entity.id)) {
        store.nameIndex[key].push(entity.id)
      }
    }

    // Category index
    if (!store.categoryIndex[entity.category]) {
      store.categoryIndex[entity.category] = []
    }
    if (!store.categoryIndex[entity.category].includes(entity.id)) {
      store.categoryIndex[entity.category].push(entity.id)
    }
  }
}

/**
 * Generate a unique entity ID
 */
export function generateEntityId(): string {
  return `entity_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`
}

/**
 * Generate a unique relation ID
 */
export function generateRelationId(): string {
  return `relation_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`
}

/**
 * Add or update an entity in the store
 */
export function upsertEntity(
  store: PersonalKnowledgeStore,
  entity: Omit<KnowledgeEntity, 'id' | 'lastUpdated' | 'mentionCount'> & { id?: string }
): KnowledgeEntity {
  const existing = entity.id
    ? store.entities.find((e) => e.id === entity.id)
    : findEntityByName(store, entity.name, entity.category)

  if (existing) {
    // Update existing entity
    existing.lastUpdated = new Date().toISOString()
    existing.mentionCount += 1
    existing.confidence = Math.min(1, existing.confidence + 0.1)

    // Merge aliases
    for (const alias of entity.aliases) {
      if (!existing.aliases.includes(alias)) {
        existing.aliases.push(alias)
      }
    }

    // Update value if provided and different
    if (entity.value && entity.value !== existing.value) {
      // If values conflict, keep the more specific one
      if ((entity.value?.length ?? 0) > (existing.value?.length ?? 0)) {
        existing.value = entity.value
      }
    }

    return existing
  }

  // Create new entity
  const newEntity: KnowledgeEntity = {
    id: entity.id ?? generateEntityId(),
    category: entity.category,
    name: entity.name,
    value: entity.value,
    aliases: entity.aliases,
    source: entity.source,
    confidence: entity.confidence,
    lastUpdated: new Date().toISOString(),
    mentionCount: 1,
  }

  store.entities.push(newEntity)
  return newEntity
}

/**
 * Find an entity by name (or alias)
 */
export function findEntityByName(
  store: PersonalKnowledgeStore,
  name: string,
  category?: KnowledgeEntityCategory
): KnowledgeEntity | undefined {
  const key = name.toLowerCase()
  const ids = store.nameIndex[key]

  if (!ids || ids.length === 0) return undefined

  // If category specified, filter by it
  if (category) {
    const categoryIds = new Set(store.categoryIndex[category])
    const matchingId = ids.find((id) => categoryIds.has(id))
    return matchingId ? store.entities.find((e) => e.id === matchingId) : undefined
  }

  // Return the most confident match
  const entities = ids.map((id) => store.entities.find((e) => e.id === id)).filter(Boolean) as KnowledgeEntity[]
  return entities.sort((a, b) => b.confidence - a.confidence)[0]
}

/**
 * Find entities by category
 */
export function findEntitiesByCategory(
  store: PersonalKnowledgeStore,
  category: KnowledgeEntityCategory
): KnowledgeEntity[] {
  const ids = store.categoryIndex[category] || []
  return ids.map((id) => store.entities.find((e) => e.id === id)).filter(Boolean) as KnowledgeEntity[]
}

/**
 * Query the knowledge store for a natural language question
 * Returns structured result with confidence
 */
export function queryKnowledge(
  store: PersonalKnowledgeStore,
  query: string
): KnowledgeQueryResult {
  const q = query.toLowerCase()

  // Pattern: "What's my [category]'s name?" or "What is my [category]?"
  const categoryPatterns: Array<{
    pattern: RegExp
    category: KnowledgeEntityCategory
    extractValue: boolean
  }> = [
    { pattern: /what(?:'s| is) my (?:cat|kitten|kitty)'s name\??/i, category: 'pet', extractValue: true },
    { pattern: /what(?:'s| is) my (?:dog|puppy|pup)'s name\??/i, category: 'pet', extractValue: true },
    { pattern: /what(?:'s| is) my (pet|animal)'s name\??/i, category: 'pet', extractValue: true },
    { pattern: /what(?:'s| is) (?:my )?(cat|dog|pet|kitten|puppy)'s name\??/i, category: 'pet', extractValue: true },
    { pattern: /what(?:'s| is) (?:the name of )?my (cat|dog|pet|kitten|puppy)\??/i, category: 'pet', extractValue: true },
    { pattern: /who(?:'s| is) my (cat|dog|pet|kitten|puppy)\??/i, category: 'pet', extractValue: true },
    { pattern: /do i have (?:a )?(cat|dog|pet)\??/i, category: 'pet', extractValue: false },
    { pattern: /what(?:'s| is) my (car|phone|computer|laptop)\??/i, category: 'possession', extractValue: true },
    { pattern: /where do i (?:live|work)\??/i, category: 'place', extractValue: true },
    { pattern: /what(?:'s| is) my (job|work|company)\??/i, category: 'work', extractValue: true },
    { pattern: /what(?:'s| is) my (favorite|favourite) (\w+)\??/i, category: 'preference', extractValue: true },
  ]

  // Check each pattern
  for (const { pattern, category, extractValue } of categoryPatterns) {
    const match = q.match(pattern)
    if (match) {
      const entities = findEntitiesByCategory(store, category)

      if (entities.length === 0) {
        return {
          found: false,
          entities: [],
          relations: [],
          confidence: 0,
        }
      }

      // For pet name queries, find pets and return their names
      if (category === 'pet' && extractValue) {
        // Check if query specifies a type (cat, dog, etc.)
        const petTypeMatch = q.match(/(?:cat|kitten|kitty|dog|puppy|pup|pet)/i)
        const petType = petTypeMatch ? petTypeMatch[0].toLowerCase() : null

        // Filter by pet type if specified
        let relevantPets = entities
        if (petType && petType !== 'pet') {
          const typeMap: Record<string, string[]> = {
            cat: ['cat', 'kitten', 'kitty'],
            kitten: ['cat', 'kitten', 'kitty'],
            kitty: ['cat', 'kitten', 'kitty'],
            dog: ['dog', 'puppy', 'pup'],
            puppy: ['dog', 'puppy', 'pup'],
            pup: ['dog', 'puppy', 'pup'],
          }
          const types = typeMap[petType] || [petType]
          relevantPets = entities.filter((e) => {
            const value = (e.value || '').toLowerCase()
            return types.some((t) => value.includes(t))
          })
        }

        if (relevantPets.length === 0) {
          return {
            found: false,
            entities: [],
            relations: [],
            confidence: 0,
          }
        }

        // Return the most confident pet
        const pet = relevantPets.sort((a, b) => b.confidence - a.confidence)[0]
        return {
          found: true,
          entities: [pet],
          relations: [],
          answer: `Your ${pet.value || 'pet'}'s name is ${pet.name}.`,
          confidence: pet.confidence,
        }
      }

      // Generic category query
      const topEntity = entities.sort((a, b) => b.confidence - a.confidence)[0]
      return {
        found: true,
        entities: [topEntity],
        relations: [],
        answer: extractValue && topEntity.value
          ? `Your ${topEntity.name} is ${topEntity.value}.`
          : `You have ${entities.length} ${category}(s) recorded.`,
        confidence: topEntity.confidence,
      }
    }
  }

  // Direct name lookup: "Who is [name]?" or "What is [name]?"
  const nameLookupMatch = q.match(/who(?:'s| is) (\w+)\??$/i) || q.match(/what(?:'s| is) (\w+)\??$/i)
  if (nameLookupMatch) {
    const name = nameLookupMatch[1]
    const entity = findEntityByName(store, name)

    if (entity) {
      return {
        found: true,
        entities: [entity],
        relations: [],
        answer: entity.value
          ? `${entity.name} is your ${entity.value}.`
          : `${entity.name} is a ${entity.category} in your records.`,
        confidence: entity.confidence,
      }
    }
  }

  // No pattern matched
  return {
    found: false,
    entities: [],
    relations: [],
    confidence: 0,
  }
}

/**
 * Add a relation to the store
 */
export function addRelation(
  store: PersonalKnowledgeStore,
  relation: Omit<KnowledgeRelation, 'id'>
): KnowledgeRelation {
  const newRelation: KnowledgeRelation = {
    id: generateRelationId(),
    ...relation,
  }

  store.relations.push(newRelation)
  return newRelation
}

/**
 * Clear the in-memory cache (for testing)
 */
export function clearCache(): void {
  cachedStore = null
}
