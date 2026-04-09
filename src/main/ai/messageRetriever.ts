import type { IdentityEvent } from '../../types/identity.types.js'
import { loadIdentityTimeline } from '../identityStore.js'
import { loadRelationshipProfile, type RelationshipProfile } from './relationshipProfiler.js'
import { loadKnowledgeBase, queryEntities, type Entity, type KnowledgeBase } from './knowledgeExtractor.js'

export type RetrievedMessage = {
  id: string
  text: string
  createdAt: string
  platform: string
  contactName: string | null
  isUserMessage: boolean
  score?: number
}

export type ContextPackage = {
  contactName: string
  topic: string
  
  // Raw message examples (MOST IMPORTANT)
  recentMessages: RetrievedMessage[]
  similarMessages: RetrievedMessage[]
  userMessageExamples: RetrievedMessage[]
  
  // Structured context (SUPPORTING)
  relationshipProfile: RelationshipProfile | null
  relevantFacts: Entity[]
  knowledgeBase: KnowledgeBase | null
}

/**
 * Load recent messages with a specific contact
 */
export async function getRecentMessagesByContact(
  contactName: string,
  limit = 20
): Promise<RetrievedMessage[]> {
  const timeline = await loadIdentityTimeline()
  if (!timeline) return []
  
  const messages: RetrievedMessage[] = []
  
  for (const event of timeline.events) {
    // Check if this message involves the contact
    const participants = event.participants ?? []
    const channel = event.channel ?? ''
    const metadata = event.metadata ?? {}
    
    const contactNameLower = contactName.toLowerCase()
    const isRelevant =
      participants.some(p => p.toLowerCase().includes(contactNameLower)) ||
      channel.toLowerCase().includes(contactNameLower) ||
      (metadata.contactName && String(metadata.contactName).toLowerCase().includes(contactNameLower)) ||
      (metadata.senderName && String(metadata.senderName).toLowerCase().includes(contactNameLower))
    
    if (!isRelevant) continue
    
    messages.push({
      id: event.externalId ?? `${event.source}_${event.createdAt}`,
      text: event.text ?? '',
      createdAt: event.createdAt ?? new Date().toISOString(),
      platform: event.source,
      contactName: metadata.contactName ? String(metadata.contactName) : participants[0] ?? null,
      isUserMessage: metadata.isUserMessage === true,
    })
    
    if (messages.length >= limit) break
  }
  
  return messages
}

/**
 * Load user's messages to a specific contact (for style examples)
 */
export async function getUserMessagesByContact(
  contactName: string,
  limit = 10
): Promise<RetrievedMessage[]> {
  const allMessages = await getRecentMessagesByContact(contactName, 100)
  return allMessages
    .filter(m => m.isUserMessage)
    .slice(0, limit)
}

/**
 * Search messages using semantic search (embeddings)
 * Falls back to keyword search if embeddings not available
 */
export async function searchMessagesByKeyword(
  query: string,
  options: { contactName?: string; limit?: number } = {}
): Promise<RetrievedMessage[]> {
  const limit = options.limit ?? 10
  
  // Try semantic search first
  try {
    const { semanticSearch, getEmbeddingCount } = await import('./embeddingStore.js')
    const embeddingCount = getEmbeddingCount()
    
    if (embeddingCount > 0) {
      console.log(`[MessageRetriever] Using semantic search (${embeddingCount} embeddings indexed)`)
      
      const results = await semanticSearch(query, {
        limit: limit * 2, // Get more results for filtering
        minSimilarity: 0.3,
      })
      
      // Filter by contact if specified
      let filteredResults = results
      if (options.contactName) {
        const timeline = await loadIdentityTimeline()
        if (timeline) {
          const contactNameLower = options.contactName.toLowerCase()
          filteredResults = results.filter(r => {
            const event = timeline.events.find(e => 
              (e.externalId ?? `${e.source}_${e.createdAt}`) === r.messageId
            )
            if (!event) return false
            
            const participants = event.participants ?? []
            const channel = event.channel ?? ''
            const metadata = event.metadata ?? {}
            
            return participants.some(p => p.toLowerCase().includes(contactNameLower)) ||
              channel.toLowerCase().includes(contactNameLower) ||
              (metadata.contactName && String(metadata.contactName).toLowerCase().includes(contactNameLower))
          })
        }
      }
      
      // Convert to RetrievedMessage format
      const timeline = await loadIdentityTimeline()
      if (!timeline) return []
      
      return filteredResults.slice(0, limit).map(r => {
        const event = timeline.events.find(e => 
          (e.externalId ?? `${e.source}_${e.createdAt}`) === r.messageId
        )
        
        return {
          id: r.messageId,
          text: r.text,
          createdAt: r.createdAt,
          platform: event?.source ?? 'unknown',
          contactName: (event?.metadata as any)?.contactName ?? event?.participants?.[0] ?? null,
          isUserMessage: (event?.metadata as any)?.isUserMessage === true,
          score: r.similarity,
        }
      })
    }
  } catch (error) {
    console.log('[MessageRetriever] Semantic search not available, falling back to keyword search')
  }
  
  // Fallback to keyword search
  const timeline = await loadIdentityTimeline()
  if (!timeline) return []
  
  const queryLower = query.toLowerCase()
  const messages: Array<RetrievedMessage & { score: number }> = []
  
  for (const event of timeline.events) {
    const text = (event.text ?? '').toLowerCase()
    
    if (!text.includes(queryLower)) continue
    
    // Filter by contact if specified
    if (options.contactName) {
      const participants = event.participants ?? []
      const channel = event.channel ?? ''
      const metadata = event.metadata ?? {}
      const contactNameLower = options.contactName.toLowerCase()
      
      const isRelevant =
        participants.some(p => p.toLowerCase().includes(contactNameLower)) ||
        channel.toLowerCase().includes(contactNameLower) ||
        (metadata.contactName && String(metadata.contactName).toLowerCase().includes(contactNameLower))
      
      if (!isRelevant) continue
    }
    
    const occurrences = (text.match(new RegExp(queryLower, 'g')) ?? []).length
    const score = occurrences / text.length
    
    messages.push({
      id: event.externalId ?? `${event.source}_${event.createdAt}`,
      text: event.text ?? '',
      createdAt: event.createdAt ?? new Date().toISOString(),
      platform: event.source,
      contactName: (event.metadata as any)?.contactName ?? event.participants?.[0] ?? null,
      isUserMessage: (event.metadata as any)?.isUserMessage === true,
      score,
    })
  }
  
  return messages
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
}

/**
 * Main context retrieval function
 * Retrieves all context needed for generation in priority order:
 * 1. Recent messages with contact (conversation history)
 * 2. User's message examples to this contact (style)
 * 3. Messages about the topic (semantic search - placeholder)
 * 4. Relationship profile (structured context)
 * 5. Knowledge base facts (entities related to topic)
 */
export async function retrieveContextForGeneration(
  contactName: string,
  topic: string
): Promise<ContextPackage> {
  console.log(`[MessageRetriever] Retrieving context for ${contactName} about "${topic}"`)
  
  // 1. Get recent conversation history
  const recentMessages = await getRecentMessagesByContact(contactName, 20)
  console.log(`[MessageRetriever] Found ${recentMessages.length} recent messages`)
  
  // 2. Get user's style examples with this contact
  const userMessageExamples = await getUserMessagesByContact(contactName, 10)
  console.log(`[MessageRetriever] Found ${userMessageExamples.length} user message examples`)
  
  // 3. Search for messages about the topic
  // TODO: Replace with semantic search using embeddings
  const similarMessages = await searchMessagesByKeyword(topic, { limit: 10 })
  console.log(`[MessageRetriever] Found ${similarMessages.length} messages about "${topic}"`)
  
  // 4. Load relationship profile
  const relationshipProfile = await loadRelationshipProfile(contactName)
  console.log(`[MessageRetriever] Relationship profile: ${relationshipProfile ? 'loaded' : 'not found'}`)
  
  // 5. Query knowledge base for relevant entities
  const knowledgeBase = await loadKnowledgeBase()
  const relevantFacts = knowledgeBase
    ? queryEntities(knowledgeBase, { name: topic })
    : []
  console.log(`[MessageRetriever] Found ${relevantFacts.length} relevant facts`)
  
  return {
    contactName,
    topic,
    recentMessages,
    similarMessages,
    userMessageExamples,
    relationshipProfile,
    relevantFacts,
    knowledgeBase,
  }
}

/**
 * Format context package into a structured prompt
 * Following Perplexity's recommendation:
 * - Examples = 50%
 * - Relationship context = 20%
 * - Knowledge = 20%
 * - Voice profile = 10%
 */
export function formatContextForPrompt(ctx: ContextPackage): string {
  const sections: string[] = []
  
  // Section 1: Contact context
  sections.push(`CONTACT: ${ctx.contactName}`)
  sections.push(`TOPIC: ${ctx.topic}`)
  sections.push('')
  
  // Section 2: Relationship profile (if available)
  if (ctx.relationshipProfile) {
    const profile = ctx.relationshipProfile
    sections.push('RELATIONSHIP CONTEXT:')
    sections.push(`- Type: ${profile.relationshipType}`)
    sections.push(`- Intimacy: ${Math.round(profile.intimacyScore * 100)}%`)
    sections.push(`- Frequency: ${profile.messageFrequency}`)
    sections.push(`- Tone: ${profile.userVoiceProfile.toneDescription}`)
    sections.push(`- Message length: ~${profile.userVoiceProfile.avgMessageLength} words`)
    sections.push(`- Emoji usage: ${profile.userVoiceProfile.emojiUsage}`)
    
    if (profile.userVoiceProfile.commonPhrases.length > 0) {
      sections.push(`- Common phrases: ${profile.userVoiceProfile.commonPhrases.slice(0, 5).join(', ')}`)
    }
    
    if (profile.topicsDiscussed.length > 0) {
      sections.push(`- Topics discussed: ${profile.topicsDiscussed.slice(0, 5).map(t => t.topic).join(', ')}`)
    }
    
    sections.push('')
  }
  
  // Section 3: Relevant facts from knowledge base
  if (ctx.relevantFacts.length > 0) {
    sections.push('RELEVANT FACTS:')
    for (const fact of ctx.relevantFacts.slice(0, 5)) {
      sections.push(`- ${fact.name} (${fact.type}): ${JSON.stringify(fact.attributes)}`)
    }
    sections.push('')
  }
  
  // Section 4: Recent conversation history
  if (ctx.recentMessages.length > 0) {
    sections.push('RECENT CONVERSATION:')
    for (const msg of ctx.recentMessages.slice(0, 10)) {
      const from = msg.isUserMessage ? 'You' : ctx.contactName
      const date = msg.createdAt.slice(0, 10)
      sections.push(`[${date}] ${from}: ${msg.text.slice(0, 150)}`)
    }
    sections.push('')
  }
  
  // Section 5: Messages about the topic
  if (ctx.similarMessages.length > 0) {
    sections.push(`PREVIOUS MESSAGES ABOUT "${ctx.topic}":`)
    for (const msg of ctx.similarMessages.slice(0, 5)) {
      const from = msg.isUserMessage ? 'You' : (msg.contactName ?? 'Someone')
      const date = msg.createdAt.slice(0, 10)
      sections.push(`[${date}] ${from}: ${msg.text.slice(0, 150)}`)
    }
    sections.push('')
  }
  
  // Section 6: User's style examples (MOST IMPORTANT)
  if (ctx.userMessageExamples.length > 0) {
    sections.push(`YOUR WRITING STYLE WITH ${ctx.contactName.toUpperCase()}:`)
    sections.push('(Match these examples exactly in tone, length, and phrasing)')
    for (const msg of ctx.userMessageExamples) {
      sections.push(`- ${msg.text}`)
    }
    sections.push('')
  }
  
  return sections.join('\n')
}
