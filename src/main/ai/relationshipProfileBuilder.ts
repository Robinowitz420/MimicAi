/**
 * Relationship Profile Builder - Uses Granite to build comprehensive relationship profiles
 * 
 * Analyzes ALL messages with a contact and creates:
 * - Communication style (tone, formality, emoji usage, message length)
 * - Relationship type (best friend, family, coworker, acquaintance)
 * - Common topics discussed
 * - Inside jokes/references
 * - Evolution over time (getting closer? distant?)
 */

import * as fs from 'node:fs'
import * as path from 'node:path'
import { app } from 'electron'
import { loadIdentityTimeline } from '../identityStore.js'
import type { StyleGuide } from './claudeClient.js'

const PROFILES_DIR = 'mimicai-relationship-profiles'

export type RelationshipProfile = {
  contactKey: string
  contactName?: string
  
  // Communication style
  communicationStyle: {
    tone: string
    formality: 'casual' | 'semi-formal' | 'formal'
    emojiUsage: 'heavy' | 'moderate' | 'minimal' | 'none'
    averageMessageLength: number // words
    responseTimePattern: 'instant' | 'quick' | 'moderate' | 'slow' | 'varied'
    punctuationStyle: string
  }
  
  // Relationship classification
  relationshipType: 'best_friend' | 'close_friend' | 'friend' | 'family' | 'coworker' | 'acquaintance' | 'romantic' | 'professional'
  relationshipStrength: number // 0-1, how close/strong
  
  // Content patterns
  commonTopics: string[]
  insideJokes: string[]
  sharedReferences: string[] // movies, shows, places, people they both know
  
  // Evolution
  evolution: {
    trend: 'getting_closer' | 'stable' | 'drifting_apart' | 'new_relationship'
    evidence: string
    dateRange: { start: string; end: string }
  }
  
  // Style guide (for writing)
  styleGuide: StyleGuide
  
  // Metadata
  metadata: {
    totalMessages: number
    userMessages: number
    dateRange: { start: string; end: string }
    lastAnalyzed: string
    confidence: number
  }
}

function getProfilesPath(): string {
  const userData = app.getPath('userData')
  const dir = path.join(userData, PROFILES_DIR)
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true })
  }
  return dir
}

function sanitizeContactKey(contactKey: string): string {
  return contactKey.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64)
}

/**
 * Build comprehensive relationship profile prompt for Granite
 */
function buildRelationshipProfilePrompt(
  contactKey: string,
  userMessages: string[],
  allMessagesText: string
): string {
  // Sample user messages for style analysis
  const sampledUserMessages = userMessages.length > 40
    ? [...userMessages.slice(0, 20), ...userMessages.slice(-20)]
    : userMessages
  
  const userMessagesText = sampledUserMessages.slice(0, 30).map((m, i) => `[${i + 1}] ${m}`).join('\n')
  
  return `You are analyzing the relationship between the user and a contact named "${contactKey}".

ALL MESSAGES (both sides, chronological):
${allMessagesText}

USER'S MESSAGES ONLY (for style analysis):
${userMessagesText}

Analyze this relationship comprehensively and respond in EXACTLY this JSON format:
{
  "communicationStyle": {
    "tone": "<one of: casual, friendly, professional, warm, direct, humorous, serious, supportive>",
    "formality": "<one of: casual, semi-formal, formal>",
    "emojiUsage": "<one of: heavy, moderate, minimal, none>",
    "averageMessageLength": <number in words, estimate>,
    "responseTimePattern": "<one of: instant, quick, moderate, slow, varied>",
    "punctuationStyle": "<description: lots of exclamation points, uses ellipses, minimal punctuation, etc.>"
  },
  "relationshipType": "<one of: best_friend, close_friend, friend, family, coworker, acquaintance, romantic, professional>",
  "relationshipStrength": <number 0-1, how close/strong the bond is>,
  "commonTopics": ["<topic 1>", "<topic 2>", "<5-10 topics they frequently discuss>"],
  "insideJokes": ["<joke/reference 1>", "<joke/reference 2>", "<any recurring jokes or callbacks>"],
  "sharedReferences": ["<shared interest 1>", "<shared interest 2>", "<movies, shows, places, people they both know>"],
  "evolution": {
    "trend": "<one of: getting_closer, stable, drifting_apart, new_relationship>",
    "evidence": "<brief explanation of why you assessed this trend>",
    "dateRange": { "start": "<YYYY-MM-DD>", "end": "<YYYY-MM-DD>" }
  },
  "styleGuide": {
    "tone": "<same as communicationStyle.tone>",
    "formality": "<same as communicationStyle.formality>",
    "commonPhrases": ["<phrase 1>", "<phrase 2>", "<3-5 phrases user often uses with this contact>"],
    "signatureWords": ["<word 1>", "<word 2>", "<5-8 distinctive vocabulary choices>"],
    "avoidPatterns": ["<pattern to avoid 1>", "<pattern to avoid 2>"],
    "examples": ["<best example of user's voice with this contact 1>", "<example 2>", "<example 3>"]
  },
  "summary": "<2-3 sentences describing this relationship and communication dynamic>"
}

RULES:
- Base ALL analysis on ACTUAL message content
- For emojiUsage: count emojis in user messages (heavy = many, moderate = some, minimal = few, none = zero)
- For averageMessageLength: count words in user messages, calculate average
- For relationshipType: consider formality, topics, emotional content, response patterns
- For relationshipStrength: consider message frequency, emotional depth, personal topics
- For insideJokes: look for recurring phrases, callbacks, shared humor
- For evolution: compare early vs recent messages (more personal? more distant? same?)
- For styleGuide.commonPhrases: phrases user SPECIFICALLY uses with THIS contact
- For styleGuide.examples: actual user messages that show their voice with this contact
- If uncertain about any field, use reasonable defaults

Respond with ONLY the JSON object, no other text.`
}

/**
 * Extract relationship profile using Granite
 */
async function extractRelationshipProfile(
  contactKey: string,
  userMessages: string[],
  allMessagesText: string,
  endpoint: string = 'http://localhost:11434',
  model: string = 'granite3.2:8b'
): Promise<RelationshipProfile> {
  const prompt = buildRelationshipProfilePrompt(contactKey, userMessages, allMessagesText)
  
  // Calculate average message length from user messages
  const avgLength = userMessages.length > 0
    ? Math.round(userMessages.reduce((sum, m) => sum + m.split(/\s+/).length, 0) / userMessages.length)
    : 20
  
  const dateRange = {
    start: new Date().toISOString(),
    end: new Date().toISOString(),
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
    const parsed = JSON.parse(jsonStr) as Partial<RelationshipProfile>
    
    return {
      contactKey,
      contactName: contactKey,
      communicationStyle: parsed.communicationStyle ?? {
        tone: 'casual',
        formality: 'casual',
        emojiUsage: 'moderate',
        averageMessageLength: avgLength,
        responseTimePattern: 'varied',
        punctuationStyle: 'minimal',
      },
      relationshipType: parsed.relationshipType ?? 'friend',
      relationshipStrength: parsed.relationshipStrength ?? 0.5,
      commonTopics: parsed.commonTopics ?? [],
      insideJokes: parsed.insideJokes ?? [],
      sharedReferences: parsed.sharedReferences ?? [],
      evolution: parsed.evolution ?? {
        trend: 'stable',
        evidence: 'Insufficient data to determine trend',
        dateRange,
      },
      styleGuide: parsed.styleGuide ?? {
        tone: 'casual',
        formality: 'casual',
        commonPhrases: [],
        signatureWords: [],
        avoidPatterns: [],
        examples: userMessages.slice(0, 3),
      },
      metadata: {
        totalMessages: allMessagesText.split('\n').length,
        userMessages: userMessages.length,
        dateRange,
        lastAnalyzed: new Date().toISOString(),
        confidence: userMessages.length >= 20 ? 0.8 : userMessages.length >= 10 ? 0.6 : 0.4,
      },
    }
  } catch (error) {
    console.error('[RelationshipProfileBuilder] Granite extraction failed:', error)
    // Return minimal profile on failure
    return {
      contactKey,
      contactName: contactKey,
      communicationStyle: {
        tone: 'casual',
        formality: 'casual',
        emojiUsage: 'moderate',
        averageMessageLength: avgLength,
        responseTimePattern: 'varied',
        punctuationStyle: 'minimal',
      },
      relationshipType: 'friend',
      relationshipStrength: 0.5,
      commonTopics: [],
      insideJokes: [],
      sharedReferences: [],
      evolution: {
        trend: 'stable',
        evidence: 'Analysis failed',
        dateRange,
      },
      styleGuide: {
        tone: 'casual',
        formality: 'casual',
        commonPhrases: [],
        signatureWords: [],
        avoidPatterns: [],
        examples: userMessages.slice(0, 3),
      },
      metadata: {
        totalMessages: allMessagesText.split('\n').length,
        userMessages: userMessages.length,
        dateRange,
        lastAnalyzed: new Date().toISOString(),
        confidence: 0.3,
      },
    }
  }
}

/**
 * Build relationship profiles for all contacts
 */
export async function buildAllRelationshipProfiles(opts?: {
  endpoint?: string
  model?: string
  onProgress?: (status: { contact: string; progress: number; total: number }) => void
}): Promise<number> {
  const timeline = await loadIdentityTimeline()
  if (!timeline || timeline.events.length === 0) {
    console.log('[RelationshipProfileBuilder] No identity timeline found')
    return 0
  }
  
  // Group events by contact
  const byContact = new Map<string, Array<{
    text: string
    isUser: boolean
    timestamp: string
  }>>()
  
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
    const entry = byContact.get(k)!
    const userMsgCount = entry.filter(m => m.isUser).length
    return userMsgCount >= 5
  })
  
  console.log(`[RelationshipProfileBuilder] Found ${contacts.length} contacts with sufficient messages`)
  
  let processed = 0
  
  for (const contactKey of contacts) {
    const entry = byContact.get(contactKey)!
    const userMessages = entry
      .filter((m: { text: string; isUser: boolean; timestamp: string }) => m.isUser && m.text.length >= 10)
      .map((m: { text: string; isUser: boolean; timestamp: string }) => m.text)
    
    if (userMessages.length < 5) continue
    
    // Build all messages text (both sides)
    const allMessagesText = entry
      .sort((a: { text: string; isUser: boolean; timestamp: string }, b: { text: string; isUser: boolean; timestamp: string }) => 
        new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime())
      .map((m: { text: string; isUser: boolean; timestamp: string }) => {
        const sender = m.isUser ? 'USER' : 'CONTACT'
        const time = m.timestamp.slice(0, 10)
        return `[${time}] ${sender}: ${m.text}`
      })
      .join('\n')
    
    const profile = await extractRelationshipProfile(
      contactKey,
      userMessages,
      allMessagesText,
      opts?.endpoint,
      opts?.model
    )
    
    // Save to file
    const filename = `${sanitizeContactKey(contactKey)}.json`
    const filepath = path.join(getProfilesPath(), filename)
    await fs.promises.writeFile(filepath, JSON.stringify(profile, null, 2), 'utf8')
    
    processed++
    opts?.onProgress?.({
      contact: contactKey,
      progress: processed,
      total: contacts.length,
    })
  }
  
  return processed
}

/**
 * Load a relationship profile for a contact
 */
export async function loadRelationshipProfile(contactKey: string): Promise<RelationshipProfile | null> {
  const filename = `${sanitizeContactKey(contactKey)}.json`
  const filepath = path.join(getProfilesPath(), filename)
  
  try {
    if (!fs.existsSync(filepath)) return null
    const raw = await fs.promises.readFile(filepath, 'utf8')
    return JSON.parse(raw) as RelationshipProfile
  } catch {
    return null
  }
}

/**
 * List all relationship profiles
 */
export async function listRelationshipProfiles(): Promise<Array<{
  contactKey: string
  relationshipType: string
  relationshipStrength: number
  commonTopics: string[]
}>> {
  const profilesPath = getProfilesPath()
  const files = await fs.promises.readdir(profilesPath)
  const results: Array<{
    contactKey: string
    relationshipType: string
    relationshipStrength: number
    commonTopics: string[]
  }> = []
  
  for (const file of files) {
    if (!file.endsWith('.json')) continue
    try {
      const raw = await fs.promises.readFile(path.join(profilesPath, file), 'utf8')
      const profile = JSON.parse(raw) as RelationshipProfile
      results.push({
        contactKey: profile.contactKey,
        relationshipType: profile.relationshipType,
        relationshipStrength: profile.relationshipStrength,
        commonTopics: profile.commonTopics,
      })
    } catch {
      // Skip invalid files
    }
  }
  
  return results
}

/**
 * Delete a relationship profile
 */
export async function deleteRelationshipProfile(contactKey: string): Promise<boolean> {
  const filename = `${sanitizeContactKey(contactKey)}.json`
  const filepath = path.join(getProfilesPath(), filename)
  
  try {
    if (fs.existsSync(filepath)) {
      await fs.promises.unlink(filepath)
      return true
    }
    return false
  } catch {
    return false
  }
}
