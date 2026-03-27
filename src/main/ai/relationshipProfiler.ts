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

export type RelationshipProfile = {
  contactName: string
  contactIdentifiers: string[] // phone numbers, usernames, email addresses
  
  // Relationship metadata
  relationshipType: 'spouse' | 'family' | 'close_friend' | 'friend' | 'acquaintance' | 'professional' | 'unknown'
  intimacyScore: number // 0-1
  
  // Communication patterns
  totalMessages: number
  userMessages: number
  contactMessages: number
  firstMessageDate: string | null
  lastMessageDate: string | null
  messageFrequency: 'daily' | 'weekly' | 'monthly' | 'sporadic' | 'rare'
  
  // User's voice when talking to this contact
  userVoiceProfile: {
    avgMessageLength: number
    toneDescription: string // casual, formal, playful, serious, etc.
    commonPhrases: string[] // phrases user uses with this contact
    emojiUsage: 'heavy' | 'moderate' | 'light' | 'none'
    typicalStarters: string[] // how user starts messages to them
    typicalClosers: string[] // how user ends messages to them
  }
  
  // Topics discussed
  topicsDiscussed: Array<{
    topic: string
    frequency: 'very_frequent' | 'frequent' | 'occasional' | 'rare'
    lastMentioned: string | null
  }>
  
  // Conversation history summary
  conversationSummary: string // Granite-generated summary of relationship and conversations
  
  // Key facts shared with this contact
  factsSharedWithContact: string[] // What user has told them
  
  // Representative message samples
  userMessageExamples: string[] // Sample messages user sent to this contact
  
  // Metadata
  generatedAt: string
  messageSourceBreakdown: Record<string, number> // sms: 50, instagram: 30, etc.
}

/**
 * Generate a relationship profile for a specific contact using Granite analysis
 */
export async function generateRelationshipProfile(
  contactName: string,
  messages: IdentityEvent[]
): Promise<RelationshipProfile> {
  // Filter messages for this contact
  const contactMessages = messages.filter(e => {
    const participants = e.participants ?? []
    const channel = e.channel ?? ''
    const metadata = e.metadata ?? {}
    
    // Check if contact name appears in participants, channel, or metadata
    return (
      participants.some(p => p.toLowerCase().includes(contactName.toLowerCase())) ||
      channel.toLowerCase().includes(contactName.toLowerCase()) ||
      (metadata.contactName && String(metadata.contactName).toLowerCase().includes(contactName.toLowerCase())) ||
      (metadata.senderName && String(metadata.senderName).toLowerCase().includes(contactName.toLowerCase()))
    )
  })
  
  if (contactMessages.length === 0) {
    throw new Error(`No messages found for contact: ${contactName}`)
  }
  
  // Sort by date
  const sorted = [...contactMessages].sort((a, b) => 
    (a.createdAt ?? '') < (b.createdAt ?? '') ? -1 : 1
  )
  
  // Separate user messages from contact messages
  const userMessages = sorted.filter(e => e.metadata?.isUserMessage === true)
  const theirMessages = sorted.filter(e => e.metadata?.isUserMessage === false)
  
  // Calculate basic stats
  const firstDate = sorted[0]?.createdAt ?? null
  const lastDate = sorted[sorted.length - 1]?.createdAt ?? null
  
  // Source breakdown
  const sourceBreakdown: Record<string, number> = {}
  for (const msg of contactMessages) {
    sourceBreakdown[msg.source] = (sourceBreakdown[msg.source] || 0) + 1
  }
  
  // Sample messages for Granite analysis (up to 500 messages, sampled across time)
  const sampleSize = Math.min(500, contactMessages.length)
  const step = Math.max(1, Math.floor(contactMessages.length / sampleSize))
  const sampledMessages = sorted.filter((_, i) => i % step === 0).slice(0, sampleSize)
  
  // Build prompt for Granite
  const messageLines = sampledMessages.map(e => {
    const ts = e.createdAt?.slice(0, 16) ?? 'no-date'
    const from = e.metadata?.isUserMessage ? 'User' : contactName
    const text = (e.text ?? '').replace(/\s+/g, ' ').trim().slice(0, 300)
    return `[${ts}] ${from}: ${text}`
  })
  
  const prompt = `You are analyzing a conversation history between a user and their contact "${contactName}".

CONVERSATION HISTORY (${contactMessages.length} total messages, showing ${sampledMessages.length} samples):
${messageLines.join('\n')}

Analyze this relationship and provide a structured profile in JSON format:

{
  "relationshipType": "spouse|family|close_friend|friend|acquaintance|professional|unknown",
  "intimacyScore": 0.0-1.0,
  "messageFrequency": "daily|weekly|monthly|sporadic|rare",
  "userVoiceProfile": {
    "avgMessageLength": number (estimated avg words),
    "toneDescription": "casual|formal|playful|serious|supportive|etc",
    "commonPhrases": ["phrase1", "phrase2", ...] (phrases user uses with this contact),
    "emojiUsage": "heavy|moderate|light|none",
    "typicalStarters": ["hey", "hi", ...] (how user starts messages),
    "typicalClosers": ["love you", "ttyl", ...] (how user ends messages)
  },
  "topicsDiscussed": [
    {"topic": "topic name", "frequency": "very_frequent|frequent|occasional|rare", "lastMentioned": "YYYY-MM-DD or null"},
    ...
  ],
  "conversationSummary": "A 200-300 word summary of the relationship, communication patterns, and key themes",
  "factsSharedWithContact": ["fact1", "fact2", ...] (important things user has told this contact)
}

Return ONLY valid JSON. Be specific and factual based on the messages.`

  console.log(`[RelationshipProfiler] Analyzing ${contactMessages.length} messages with ${contactName}...`)
  
  let graniteResponse: string
  try {
    graniteResponse = await callGranite(prompt)
  } catch (err) {
    console.error(`[RelationshipProfiler] Granite error for ${contactName}:`, err)
    throw new Error(`Failed to generate relationship profile for ${contactName}`)
  }
  
  // Parse Granite response
  let parsed: any
  try {
    // Try to extract JSON from response
    const jsonMatch = graniteResponse.match(/\{[\s\S]*\}/)
    if (!jsonMatch) {
      throw new Error('No JSON found in Granite response')
    }
    parsed = JSON.parse(jsonMatch[0])
  } catch (err) {
    console.error(`[RelationshipProfiler] Failed to parse Granite JSON for ${contactName}:`, err)
    console.error('Raw response:', graniteResponse.slice(0, 500))
    throw new Error(`Failed to parse relationship profile for ${contactName}`)
  }
  
  // Extract user message examples
  const userMessageExamples = userMessages
    .slice(0, 10)
    .map(e => (e.text ?? '').trim().slice(0, 200))
    .filter(Boolean)
  
  // Build final profile
  const profile: RelationshipProfile = {
    contactName,
    contactIdentifiers: extractContactIdentifiers(contactMessages),
    relationshipType: parsed.relationshipType || 'unknown',
    intimacyScore: typeof parsed.intimacyScore === 'number' ? parsed.intimacyScore : 0.5,
    totalMessages: contactMessages.length,
    userMessages: userMessages.length,
    contactMessages: theirMessages.length,
    firstMessageDate: firstDate,
    lastMessageDate: lastDate,
    messageFrequency: parsed.messageFrequency || 'sporadic',
    userVoiceProfile: {
      avgMessageLength: parsed.userVoiceProfile?.avgMessageLength || 0,
      toneDescription: parsed.userVoiceProfile?.toneDescription || 'casual',
      commonPhrases: parsed.userVoiceProfile?.commonPhrases || [],
      emojiUsage: parsed.userVoiceProfile?.emojiUsage || 'moderate',
      typicalStarters: parsed.userVoiceProfile?.typicalStarters || [],
      typicalClosers: parsed.userVoiceProfile?.typicalClosers || [],
    },
    topicsDiscussed: parsed.topicsDiscussed || [],
    conversationSummary: parsed.conversationSummary || '',
    factsSharedWithContact: parsed.factsSharedWithContact || [],
    userMessageExamples,
    generatedAt: new Date().toISOString(),
    messageSourceBreakdown: sourceBreakdown,
  }
  
  return profile
}

/**
 * Extract contact identifiers (phone, email, username) from messages
 */
function extractContactIdentifiers(messages: IdentityEvent[]): string[] {
  const identifiers = new Set<string>()
  
  for (const msg of messages) {
    const metadata = msg.metadata ?? {}
    
    // Phone numbers
    if (metadata.senderPhone) identifiers.add(String(metadata.senderPhone))
    if (metadata.contactPhone) identifiers.add(String(metadata.contactPhone))
    
    // Usernames/names
    if (metadata.senderName) identifiers.add(String(metadata.senderName))
    if (metadata.contactName) identifiers.add(String(metadata.contactName))
    
    // Email addresses from participants
    const participants = msg.participants ?? []
    for (const p of participants) {
      if (p.includes('@')) identifiers.add(p)
    }
  }
  
  return Array.from(identifiers)
}

/**
 * Generate relationship profiles for all contacts in the timeline
 */
export async function generateAllRelationshipProfiles(
  onProgress?: (current: number, total: number, contactName: string) => void
): Promise<RelationshipProfile[]> {
  const timeline = await loadIdentityTimeline()
  const messages = timeline?.events ?? []
  
  // Group messages by contact
  const contactMap = new Map<string, IdentityEvent[]>()
  
  for (const msg of messages) {
    const participants = msg.participants ?? []
    const metadata = msg.metadata ?? {}
    
    // Determine contact name
    let contactName: string | null = null
    
    if (metadata.contactName) {
      contactName = String(metadata.contactName)
    } else if (metadata.senderName && !metadata.isUserMessage) {
      contactName = String(metadata.senderName)
    } else if (participants.length > 0) {
      // Use first participant that's not the user
      contactName = participants[0]
    }
    
    if (!contactName) continue
    
    // Normalize contact name
    contactName = contactName.trim()
    if (!contactName || contactName.toLowerCase() === 'me') continue
    
    const existing = contactMap.get(contactName) ?? []
    existing.push(msg)
    contactMap.set(contactName, existing)
  }
  
  console.log(`[RelationshipProfiler] Found ${contactMap.size} unique contacts`)
  
  // Filter to contacts with at least 5 messages
  const significantContacts = Array.from(contactMap.entries())
    .filter(([_, msgs]) => msgs.length >= 5)
    .sort((a, b) => b[1].length - a[1].length) // Sort by message count
  
  console.log(`[RelationshipProfiler] Generating profiles for ${significantContacts.length} contacts with 5+ messages`)
  
  const profiles: RelationshipProfile[] = []
  
  for (let i = 0; i < significantContacts.length; i++) {
    const [contactName, msgs] = significantContacts[i]
    
    onProgress?.(i + 1, significantContacts.length, contactName)
    
    try {
      const profile = await generateRelationshipProfile(contactName, msgs)
      profiles.push(profile)
      console.log(`[RelationshipProfiler] ✓ Generated profile for ${contactName} (${msgs.length} messages)`)
    } catch (err) {
      console.error(`[RelationshipProfiler] ✗ Failed to generate profile for ${contactName}:`, err)
    }
  }
  
  return profiles
}

/**
 * Save relationship profiles to disk
 */
export async function saveRelationshipProfiles(profiles: RelationshipProfile[]): Promise<void> {
  const profilesDir = path.join(process.cwd(), 'data', 'relationship-profiles')
  await fs.mkdir(profilesDir, { recursive: true })
  
  for (const profile of profiles) {
    const filename = `${profile.contactName.replace(/[^a-z0-9]/gi, '_')}.json`
    const filepath = path.join(profilesDir, filename)
    await fs.writeFile(filepath, JSON.stringify(profile, null, 2), 'utf8')
  }
  
  console.log(`[RelationshipProfiler] Saved ${profiles.length} profiles to ${profilesDir}`)
}

/**
 * Load a relationship profile from disk
 */
export async function loadRelationshipProfile(contactName: string): Promise<RelationshipProfile | null> {
  const profilesDir = path.join(process.cwd(), 'data', 'relationship-profiles')
  const filename = `${contactName.replace(/[^a-z0-9]/gi, '_')}.json`
  const filepath = path.join(profilesDir, filename)
  
  try {
    const content = await fs.readFile(filepath, 'utf8')
    return JSON.parse(content) as RelationshipProfile
  } catch {
    return null
  }
}

/**
 * Load all relationship profiles from disk
 */
export async function loadAllRelationshipProfiles(): Promise<RelationshipProfile[]> {
  const profilesDir = path.join(process.cwd(), 'data', 'relationship-profiles')
  
  try {
    const files = await fs.readdir(profilesDir)
    const profiles: RelationshipProfile[] = []
    
    for (const file of files) {
      if (!file.endsWith('.json')) continue
      const filepath = path.join(profilesDir, file)
      const content = await fs.readFile(filepath, 'utf8')
      profiles.push(JSON.parse(content) as RelationshipProfile)
    }
    
    return profiles
  } catch {
    return []
  }
}
