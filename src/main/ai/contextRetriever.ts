/**
 * Context Retriever - Pulls relevant history before generation
 * 
 * When user says "Write to Sarah about X":
 * 1. Load Sarah's relationship profile
 * 2. Search conversation history for mentions of X
 * 3. Get last 10 messages with Sarah
 * 4. Check if X was already discussed (if yes, flag it)
 * 5. Build context-aware prompt
 */

import { loadRelationshipProfile, type RelationshipProfile } from './relationshipProfileBuilder.js'
import {
  searchHistoryForTopic,
  getRecentThreads,
  getUnresolvedTopics,
  type ConversationThread,
} from './conversationHistoryTracker.js'
import { loadIdentityTimeline } from '../identityStore.js'

export type RetrievalContext = {
  contactKey: string
  topic?: string
  
  // Relationship info
  relationshipProfile: RelationshipProfile | null
  
  // Conversation history
  recentThreads: ConversationThread[]
  topicMatches: Array<{ thread: ConversationThread; relevance: string }>
  unresolvedTopics: Array<{ topic: string; promise: string; date: string; threadId: string }>
  
  // Flags
  topicAlreadyDiscussed: boolean
  topicDiscussedDate?: string
  topicDiscussedSummary?: string
  
  // Raw messages for context
  recentUserMessages: string[]
}

export type ContextAwarePromptParams = {
  contactKey: string
  userRequest: string
  topic?: string
  context: RetrievalContext
}

/**
 * Retrieve all context needed for writing to a contact
 */
export async function retrieveContext(
  contactKey: string,
  topic?: string
): Promise<RetrievalContext> {
  // 1. Load relationship profile
  const relationshipProfile = await loadRelationshipProfile(contactKey)
  
  // 2. Get recent threads
  const recentThreads = await getRecentThreads(contactKey, 5)
  
  // 3. Search for topic if provided
  let topicMatches: Array<{ thread: ConversationThread; relevance: string }> = []
  let topicAlreadyDiscussed = false
  let topicDiscussedDate: string | undefined
  let topicDiscussedSummary: string | undefined
  
  if (topic) {
    topicMatches = await searchHistoryForTopic(contactKey, topic)
    
    if (topicMatches.length > 0) {
      topicAlreadyDiscussed = true
      const firstMatch = topicMatches[0]
      topicDiscussedDate = firstMatch.thread.date
      topicDiscussedSummary = firstMatch.thread.summary
    }
  }
  
  // 4. Get unresolved topics
  const unresolvedTopics = await getUnresolvedTopics(contactKey)
  
  // 5. Get recent user messages from identity timeline
  const recentUserMessages = await getRecentUserMessages(contactKey, 15)
  
  return {
    contactKey,
    topic,
    relationshipProfile,
    recentThreads,
    topicMatches,
    unresolvedTopics,
    topicAlreadyDiscussed,
    topicDiscussedDate,
    topicDiscussedSummary,
    recentUserMessages,
  }
}

/**
 * Get recent user messages to a contact from identity timeline
 */
async function getRecentUserMessages(contactKey: string, limit: number): Promise<string[]> {
  const timeline = await loadIdentityTimeline()
  if (!timeline) return []
  
  const messages: Array<{ text: string; timestamp: string }> = []
  
  for (const event of timeline.events) {
    if (event.kind !== 'message' && event.source !== 'sms' && event.source !== 'instagram') continue
    
    const participants = event.participants ?? []
    const eventContactKey = participants.filter(p => p && p.length > 0).join(', ') || event.channel || 'Unknown'
    
    if (eventContactKey !== contactKey) continue
    
    const isUser = (event.metadata as { isUserMessage?: unknown } | undefined)?.isUserMessage === true
    if (!isUser) continue
    
    messages.push({
      text: event.text ?? '',
      timestamp: event.createdAt ?? new Date().toISOString(),
    })
  }
  
  // Sort by timestamp descending, take most recent
  return messages
    .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())
    .slice(0, limit)
    .map(m => m.text)
}

/**
 * Build context-aware prompt for Claude/Gemini
 */
export function buildContextAwarePrompt(params: ContextAwarePromptParams): string {
  const { contactKey, userRequest, topic, context } = params
  const { relationshipProfile, recentThreads, topicAlreadyDiscussed, recentUserMessages } = context
  
  // Build relationship context section
  const relationshipSection = relationshipProfile
    ? `<relationship_context>
CONTACT: ${contactKey}
RELATIONSHIP TYPE: ${relationshipProfile.relationshipType.replace('_', ' ')}
RELATIONSHIP STRENGTH: ${Math.round(relationshipProfile.relationshipStrength * 100)}%
COMMUNICATION STYLE:
  - Tone: ${relationshipProfile.communicationStyle.tone}
  - Formality: ${relationshipProfile.communicationStyle.formality}
  - Emoji Usage: ${relationshipProfile.communicationStyle.emojiUsage}
  - Avg Message Length: ${relationshipProfile.communicationStyle.averageMessageLength} words
  - Response Pattern: ${relationshipProfile.communicationStyle.responseTimePattern}

COMMON TOPICS: ${relationshipProfile.commonTopics.slice(0, 5).join(', ') || 'N/A'}
INSIDE JOKES: ${relationshipProfile.insideJokes.slice(0, 3).join('; ') || 'None identified'}
SHARED REFERENCES: ${relationshipProfile.sharedReferences.slice(0, 3).join(', ') || 'None identified'}

RELATIONSHIP TREND: ${relationshipProfile.evolution.trend.replace('_', ' ')}
</relationship_context>`
    : `<relationship_context>
CONTACT: ${contactKey}
No detailed relationship profile available. Use casual, friendly tone.
</relationship_context>`
  
  // Build recent conversation history section
  const historySection = recentThreads.length > 0
    ? `<recent_conversations>
${recentThreads.map((thread, i) => `CONVERSATION ${i + 1} (${thread.date}):
  Topics: ${thread.topics.slice(0, 5).join(', ')}
  Tone: ${thread.emotionalTone}
  Summary: ${thread.summary}
${thread.keyInformationShared.length > 0 ? `  Key info shared: ${thread.keyInformationShared.slice(0, 2).map(k => k.topic).join(', ')}` : ''}
`).join('\n')}
</recent_conversations>`
    : '<recent_conversations>\nNo recent conversation history available.\n</recent_conversations>'
  
  // Build topic already discussed section
  const topicSection = topic
    ? topicAlreadyDiscussed
      ? `<topic_history>
TOPIC: "${topic}"
STATUS: ALREADY DISCUSSED on ${context.topicDiscussedDate}
PREVIOUS SUMMARY: ${context.topicDiscussedSummary}

IMPORTANT: This topic was already discussed. Reference it naturally if relevant.
Example: "remember when I told you about..." or "following up on what I mentioned..."
</topic_history>`
      : `<topic_history>
TOPIC: "${topic}"
STATUS: NEW TOPIC (not previously discussed with this contact)
</topic_history>`
    : ''
  
  // Build user's voice section
  const voiceSection = relationshipProfile?.styleGuide
    ? `<user_voice_with_contact>
TONE: ${relationshipProfile.styleGuide.tone}
COMMON PHRASES: ${relationshipProfile.styleGuide.commonPhrases.slice(0, 5).join(', ') || 'N/A'}
SIGNATURE WORDS: ${relationshipProfile.styleGuide.signatureWords.slice(0, 5).join(', ') || 'N/A'}
AVOID PATTERNS: ${relationshipProfile.styleGuide.avoidPatterns.slice(0, 3).join('; ') || 'None'}

EXAMPLE MESSAGES TO THIS CONTACT:
${recentUserMessages.slice(0, 10).map((m, i) => `[${i + 1}] ${m}`).join('\n')}
</user_voice_with_contact>`
    : `<user_voice_with_contact>
EXAMPLE MESSAGES TO THIS CONTACT:
${recentUserMessages.slice(0, 10).map((m, i) => `[${i + 1}] ${m}`).join('\n')}
</user_voice_with_contact>`
  
  // Build unresolved topics section
  const unresolvedSection = context.unresolvedTopics.length > 0
    ? `<unresolved_topics>
${context.unresolvedTopics.slice(0, 3).map(u => `- ${u.topic} (promised: "${u.promise}" on ${u.date})`).join('\n')}
</unresolved_topics>`
    : ''
  
  // Build the full prompt
  return `You are writing as the user to ${contactKey}.

${relationshipSection}

${historySection}

${topicSection}

${voiceSection}

${unresolvedSection}

CURRENT REQUEST:
${userRequest}

CRITICAL INSTRUCTIONS:
1. ${topicAlreadyDiscussed ? `This topic was already discussed on ${context.topicDiscussedDate}. Reference it naturally: "remember I told you about..." or "following up on..."` : 'This is a new topic for this conversation.'}
2. Match the EXACT tone and style used with this specific contact
3. Use their common phrases naturally (don't overdo it)
4. Match typical message length for this relationship (${relationshipProfile?.communicationStyle.averageMessageLength || '15-30'} words)
5. Include relevant context from recent conversations if applicable
6. If there are unresolved topics that relate to this message, address them
7. Be authentic - write as the user would, not as a formal assistant

Write ONLY the message text. No commentary, no explanations.`
}

/**
 * Full retrieval + prompt building pipeline
 */
export async function prepareContextAwarePrompt(
  contactKey: string,
  userRequest: string,
  topic?: string
): Promise<string> {
  const context = await retrieveContext(contactKey, topic)
  return buildContextAwarePrompt({ contactKey, userRequest, topic, context })
}
