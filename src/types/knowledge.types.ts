/**
 * Personal Knowledge Store - Structured facts extracted from user data
 * 
 * This enables queries like "What's my cat's name?" to be answered directly
 * from structured data, rather than relying on the LLM to infer from raw text.
 */

/**
 * Entity categories for personal knowledge
 */
export type KnowledgeEntityCategory =
  | 'pet' // Cats, dogs, etc.
  | 'person' // Family, friends, coworkers
  | 'place' // Home, work, favorite spots
  | 'possession' // Car, phone, computer
  | 'event' // Birthday, vacation, wedding
  | 'preference' // Favorite food, color, etc.
  | 'relationship' // Dating, marriage, friendship
  | 'health' // Medical conditions, medications
  | 'work' // Job, company, projects
  | 'hobby' // Gaming, music, sports
  | 'misc' // Catch-all for other facts

/**
 * A single extracted entity/fact about the user
 */
export type KnowledgeEntity = {
  id: string // Unique identifier
  category: KnowledgeEntityCategory
  name: string // e.g., "Boons" (pet name), "Mom" (person)
  value?: string // e.g., "cat" (for pet), "Sarah" (for person's actual name)
  aliases: string[] // Alternative names/references
  
  // Source tracking
  source: {
    type: 'message' | 'post' | 'profile'
    sourceId: string // e.g., 'instagram', 'sms', 'reddit'
    text: string // Original text snippet
    timestamp: string | null
  }
  
  // Confidence and metadata
  confidence: number // 0-1
  lastUpdated: string
  mentionCount: number // How many times this fact was reinforced
}

/**
 * A relationship between entities
 * e.g., "Boons" (pet) -> "is my" -> "cat" (type)
 */
export type KnowledgeRelation = {
  id: string
  subjectId: string // Entity ID
  predicate: string // Relationship type
  objectId?: string // Another entity ID (optional for simple facts)
  value?: string // Direct value for simple relations
  confidence: number
  source: KnowledgeEntity['source']
}

/**
 * The full knowledge store
 */
export type PersonalKnowledgeStore = {
  version: 1
  lastUpdated: string
  entities: KnowledgeEntity[]
  relations: KnowledgeRelation[]
  
  // Index for fast lookup
  nameIndex: Record<string, string[]> // name/alias -> entity IDs
  categoryIndex: Record<KnowledgeEntityCategory, string[]> // category -> entity IDs
}

/**
 * Query result from knowledge store
 */
export type KnowledgeQueryResult = {
  found: boolean
  entities: KnowledgeEntity[]
  relations: KnowledgeRelation[]
  answer?: string // Pre-formatted answer if confident
  confidence: number
}

/**
 * Entity extraction request
 */
export type EntityExtractionRequest = {
  text: string
  source: KnowledgeEntity['source']
  existingEntities?: KnowledgeEntity[] // For context/merging
}

/**
 * Entity extraction result from LLM
 */
export type ExtractedEntities = {
  entities: Array<{
    category: KnowledgeEntityCategory
    name: string
    value?: string
    aliases?: string[]
    confidence: number
  }>
  relations: Array<{
    subjectName: string
    predicate: string
    objectName?: string
    value?: string
    confidence: number
  }>
}
