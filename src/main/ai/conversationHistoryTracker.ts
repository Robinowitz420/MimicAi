/**
 * Conversation History Tracker - Uses Granite to extract conversation threads
 * 
 * For each conversation thread with a contact, extracts:
 * - Date of conversation
 * - Topics discussed
 * - Key information shared (with "already told them" flag)
 * - Unresolved topics
 * - Emotional tone
 * - Important context
 */

import * as fs from 'node:fs'
import * as path from 'node:path'
import { app } from 'electron'
import { loadIdentityTimeline } from '../identityStore.js'

const CONVERSATION_HISTORY_DIR = 'mimicai-conversation-history'

export type ConversationThread = {
  id: string
  contactKey: string
  date: string
  dateRange: { start: string; end: string }
  messageCount: number
  topics: string[]
  keyInformationShared: Array<{
    topic: string
    summary: string
    alreadyToldThem: boolean
    date: string
  }>
  unresolvedTopics: Array<{
    topic: string
    promise: string
    date: string
  }>
  emotionalTone: string
  importantContext: string[]
  summary: string
}

export type ContactConversationLog = {
  contactKey: string
  threads: ConversationThread[]
  topicIndex: Map<string, string[]> // topic -> thread IDs
  lastUpdated: string
}

function getHistoryPath(): string {
  const userData = app.getPath('userData')
  const dir = path.join(userData, CONVERSATION_HISTORY_DIR)
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true })
  }
  return dir
}

function sanitizeContactKey(contactKey: string): string {
  return contactKey.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64)
}

/**
 * Group messages into conversation threads (based on time gaps)
 */
function groupIntoThreads(messages: Array<{
  text: string
  isUser: boolean
  timestamp: string
}>): Array<Array<{ text: string; isUser: boolean; timestamp: string }>> {
  if (messages.length === 0) return []
  
  // Sort by timestamp
  const sorted = [...messages].sort((a, b) => 
    new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime()
  )
  
  const threads: Array<Array<{ text: string; isUser: boolean; timestamp: string }>> = []
  let currentThread: Array<{ text: string; isUser: boolean; timestamp: string }> = [sorted[0]]
  
  const GAP_HOURS = 24 // New thread if gap > 24 hours
  
  for (let i = 1; i < sorted.length; i++) {
    const prev = sorted[i - 1]
    const curr = sorted[i]
    
    const prevTime = new Date(prev.timestamp).getTime()
    const currTime = new Date(curr.timestamp).getTime()
    const gapHours = (currTime - prevTime) / (1000 * 60 * 60)
    
    if (gapHours > GAP_HOURS) {
      threads.push(currentThread)
      currentThread = [curr]
    } else {
      currentThread.push(curr)
    }
  }
  
  if (currentThread.length > 0) {
    threads.push(currentThread)
  }
  
  return threads
}

/**
 * Build prompt for Granite to analyze a conversation thread
 */
function buildThreadAnalysisPrompt(
  contactKey: string,
  messages: Array<{ text: string; isUser: boolean; timestamp: string }>
): string {
  const messagesText = messages.map(m => {
    const sender = m.isUser ? 'USER' : 'CONTACT'
    const time = m.timestamp.slice(0, 16)
    return `[${time}] ${sender}: ${m.text}`
  }).join('\n')
  
  return `You are analyzing a conversation thread between the user and a contact named "${contactKey}".

CONVERSATION THREAD:
${messagesText}

Analyze this conversation and respond in EXACTLY this JSON format:
{
  "date": "<YYYY-MM-DD of conversation start>",
  "topics": ["<topic 1>", "<topic 2>", "<3-7 topics discussed>"],
  "keyInformationShared": [
    {
      "topic": "<what was discussed>",
      "summary": "<brief summary of what user shared>",
      "alreadyToldThem": <true if user mentioned this before in past conversations, false if new info>,
      "date": "<YYYY-MM-DD>"
    }
  ],
  "unresolvedTopics": [
    {
      "topic": "<topic that needs follow-up>",
      "promise": "<what user said they'd do, e.g., 'I'll let you know'>",
      "date": "<YYYY-MM-DD>"
    }
  ],
  "emotionalTone": "<one of: neutral, happy, stressed, excited, sad, frustrated, supportive, casual>",
  "importantContext": [
    "<context note 1, e.g., 'User mentioned being busy at work'>",
    "<context note 2, e.g., 'User was traveling that week'>"
  ],
  "summary": "<2-3 sentence summary of the conversation>"
}

RULES:
- Only extract information ACTUALLY present in the messages
- For alreadyToldThem: set to true ONLY if the user explicitly references having discussed this before
- For unresolvedTopics: look for phrases like "I'll let you know", "I'll check", "remind me to", etc.
- Keep topics concise (1-3 words each)
- If no key information was shared, use empty array
- If no unresolved topics, use empty array
- Important context should capture situational details that affect interpretation

Respond with ONLY the JSON object, no other text.`
}

/**
 * Analyze a single thread with Granite
 */
async function analyzeThreadWithGranite(
  contactKey: string,
  messages: Array<{ text: string; isUser: boolean; timestamp: string }>,
  endpoint: string = 'http://localhost:11434',
  model: string = 'granite3.2:8b'
): Promise<ConversationThread> {
  const prompt = buildThreadAnalysisPrompt(contactKey, messages)
  
  const threadId = `${contactKey}-${messages[0]?.timestamp?.slice(0, 10) || 'unknown'}-${Date.now()}`
  const dateRange = {
    start: messages[0]?.timestamp || new Date().toISOString(),
    end: messages[messages.length - 1]?.timestamp || new Date().toISOString(),
  }
  
  try {
    const res = await fetch(`${endpoint}/api/generate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model,
        prompt,
        stream: false,
        format: 'json',
        options: {
          temperature: 0.3,
          num_predict: 2048,
        },
      }),
    })
    
    if (!res.ok) {
      throw new Error(`Granite request failed: ${res.status}`)
    }
    
    const data = await res.json() as { response: string }
    const jsonStr = data.response?.trim() ?? '{}'
    const parsed = JSON.parse(jsonStr) as Partial<ConversationThread>
    
    return {
      id: threadId,
      contactKey,
      date: parsed.date ?? dateRange.start.slice(0, 10),
      dateRange,
      messageCount: messages.length,
      topics: parsed.topics ?? [],
      keyInformationShared: parsed.keyInformationShared ?? [],
      unresolvedTopics: parsed.unresolvedTopics ?? [],
      emotionalTone: parsed.emotionalTone ?? 'neutral',
      importantContext: parsed.importantContext ?? [],
      summary: parsed.summary ?? 'Unable to summarize',
    }
  } catch (error) {
    console.error('[ConversationHistoryTracker] Granite analysis failed:', error)
    // Return minimal thread on failure
    return {
      id: threadId,
      contactKey,
      date: dateRange.start.slice(0, 10),
      dateRange,
      messageCount: messages.length,
      topics: [],
      keyInformationShared: [],
      unresolvedTopics: [],
      emotionalTone: 'neutral',
      importantContext: [],
      summary: 'Analysis failed',
    }
  }
}

/**
 * Build conversation history for a contact
 */
export async function buildConversationHistory(
  contactKey: string,
  messages: Array<{ text: string; isUser: boolean; timestamp: string }>,
  opts?: {
    endpoint?: string
    model?: string
    onProgress?: (status: { thread: number; total: number }) => void
  }
): Promise<ContactConversationLog> {
  const threads = groupIntoThreads(messages)
  const analyzedThreads: ConversationThread[] = []
  
  for (let i = 0; i < threads.length; i++) {
    const thread = threads[i]
    if (thread.length < 3) continue // Skip very short threads
    
    const analyzed = await analyzeThreadWithGranite(
      contactKey,
      thread,
      opts?.endpoint,
      opts?.model
    )
    analyzedThreads.push(analyzed)
    
    opts?.onProgress?.({ thread: i + 1, total: threads.length })
  }
  
  // Build topic index
  const topicIndex = new Map<string, string[]>()
  for (const thread of analyzedThreads) {
    for (const topic of thread.topics) {
      const existing = topicIndex.get(topic) || []
      existing.push(thread.id)
      topicIndex.set(topic, existing)
    }
  }
  
  const log: ContactConversationLog = {
    contactKey,
    threads: analyzedThreads,
    topicIndex,
    lastUpdated: new Date().toISOString(),
  }
  
  // Save to file
  const filename = `${sanitizeContactKey(contactKey)}.json`
  const filepath = path.join(getHistoryPath(), filename)
  await fs.promises.writeFile(filepath, JSON.stringify(log, null, 2), 'utf8')
  
  return log
}

/**
 * Load conversation history for a contact
 */
export async function loadConversationHistory(contactKey: string): Promise<ContactConversationLog | null> {
  const filename = `${sanitizeContactKey(contactKey)}.json`
  const filepath = path.join(getHistoryPath(), filename)
  
  try {
    if (!fs.existsSync(filepath)) return null
    const raw = await fs.promises.readFile(filepath, 'utf8')
    const parsed = JSON.parse(raw) as ContactConversationLog
    // Reconstruct topicIndex from serialized form
    parsed.topicIndex = new Map(Object.entries(parsed.topicIndex as unknown as Record<string, string[]>))
    return parsed
  } catch {
    return null
  }
}

/**
 * Search conversation history for mentions of a topic
 */
export async function searchHistoryForTopic(
  contactKey: string,
  topic: string
): Promise<Array<{ thread: ConversationThread; relevance: string }>> {
  const log = await loadConversationHistory(contactKey)
  if (!log) return []
  
  const results: Array<{ thread: ConversationThread; relevance: string }> = []
  const topicLower = topic.toLowerCase()
  
  for (const thread of log.threads) {
    // Check if topic matches any thread topics
    const matchingTopic = thread.topics.find(t => 
      t.toLowerCase().includes(topicLower) || topicLower.includes(t.toLowerCase())
    )
    
    if (matchingTopic) {
      results.push({
        thread,
        relevance: `Topic "${matchingTopic}" discussed on ${thread.date}`,
      })
      continue
    }
    
    // Check key information shared
    for (const info of thread.keyInformationShared) {
      if (info.topic.toLowerCase().includes(topicLower) || 
          info.summary.toLowerCase().includes(topicLower)) {
        results.push({
          thread,
          relevance: `User shared about "${info.topic}" on ${info.date}`,
        })
        break
      }
    }
  }
  
  return results
}

/**
 * Get unresolved topics for a contact
 */
export async function getUnresolvedTopics(contactKey: string): Promise<Array<{
  topic: string
  promise: string
  date: string
  threadId: string
}>> {
  const log = await loadConversationHistory(contactKey)
  if (!log) return []
  
  const unresolved: Array<{ topic: string; promise: string; date: string; threadId: string }> = []
  
  for (const thread of log.threads) {
    for (const item of thread.unresolvedTopics) {
      unresolved.push({
        ...item,
        threadId: thread.id,
      })
    }
  }
  
  return unresolved
}

/**
 * Get recent conversation threads for a contact
 */
export async function getRecentThreads(
  contactKey: string,
  limit: number = 5
): Promise<ConversationThread[]> {
  const log = await loadConversationHistory(contactKey)
  if (!log) return []
  
  return log.threads
    .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
    .slice(0, limit)
}

/**
 * Build all conversation histories for all contacts
 */
export async function buildAllConversationHistories(opts?: {
  endpoint?: string
  model?: string
  onProgress?: (status: { contact: string; progress: number; total: number }) => void
}): Promise<number> {
  const timeline = await loadIdentityTimeline()
  if (!timeline || timeline.events.length === 0) {
    console.log('[ConversationHistoryTracker] No identity timeline found')
    return 0
  }
  
  // Group events by contact
  const byContact = new Map<string, Array<{ text: string; isUser: boolean; timestamp: string }>>()
  
  for (const event of timeline.events) {
    if (event.kind !== 'message' && event.source !== 'sms' && event.source !== 'instagram') continue
    
    const participants = event.participants ?? []
    const contactKey = participants.filter(p => p && p.length > 0).join(', ') || event.channel || 'Unknown'
    
    if (!byContact.has(contactKey)) {
      byContact.set(contactKey, [])
    }
    
    const entry = byContact.get(contactKey)!
    entry.push({
      text: event.text ?? '',
      isUser: (event.metadata as { isUserMessage?: unknown } | undefined)?.isUserMessage === true,
      timestamp: event.createdAt ?? new Date().toISOString(),
    })
  }
  
  // Filter contacts with enough messages
  const contacts = Array.from(byContact.keys()).filter(k => {
    const msgs = byContact.get(k)!
    return msgs.length >= 10
  })
  
  console.log(`[ConversationHistoryTracker] Building history for ${contacts.length} contacts`)
  
  let processed = 0
  for (const contactKey of contacts) {
    const messages = byContact.get(contactKey)!
    await buildConversationHistory(contactKey, messages, {
      endpoint: opts?.endpoint,
      model: opts?.model,
    })
    processed++
    opts?.onProgress?.({ contact: contactKey, progress: processed, total: contacts.length })
  }
  
  return processed
}
