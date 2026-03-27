/**
 * Style Guide Builder - Uses Granite (via Ollama) to extract per-contact writing styles
 * 
 * This module analyzes conversation history and produces structured JSON style guides
 * that Claude can use to write in the user's voice for specific contacts.
 */

import * as fs from 'node:fs'
import * as path from 'node:path'
import { app } from 'electron'
import type { IdentityEvent } from '../../types/identity.types.js'
import { loadIdentityTimeline } from '../identityStore.js'
import type { StyleGuide } from './claudeClient.js'

const STYLE_GUIDES_DIR = 'mimicai-style-guides'

type ContactMessages = {
  contactKey: string
  messages: Array<{
    text: string
    isUser: boolean
    timestamp: string
  }>
}

/**
 * Get the directory where style guides are stored
 */
function getStyleGuidesPath(): string {
  const userData = app.getPath('userData')
  const dir = path.join(userData, STYLE_GUIDES_DIR)
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true })
  }
  return dir
}

/**
 * Sanitize contact name for filename
 */
function sanitizeContactKey(contactKey: string): string {
  return contactKey.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64)
}

/**
 * Group identity events by contact
 */
function groupMessagesByContact(events: IdentityEvent[]): Map<string, ContactMessages> {
  const byContact = new Map<string, ContactMessages>()
  
  for (const event of events) {
    // Only process message-type events
    if (event.kind !== 'message' && event.source !== 'sms' && event.source !== 'instagram') continue
    
    // Get contact key from participants or channel
    const participants = event.participants ?? []
    const contactKey = participants.filter(p => p && p.length > 0).join(', ') || event.channel || 'Unknown'
    
    if (!byContact.has(contactKey)) {
      byContact.set(contactKey, {
        contactKey,
        messages: [],
      })
    }
    
    const entry = byContact.get(contactKey)!
    entry.messages.push({
      text: event.text ?? '',
      isUser: (event.metadata as { isUserMessage?: unknown } | undefined)?.isUserMessage === true,
      timestamp: event.createdAt ?? new Date().toISOString(),
    })
  }
  
  return byContact
}

/**
 * Call Ollama to extract style from messages
 */
async function extractStyleWithOllama(
  contactKey: string,
  userMessages: string[],
  endpoint: string = 'http://localhost:11434',
  model: string = 'granite3.2:8b'
): Promise<StyleGuide> {
  
  // Sample messages if too many
  const sampledMessages = userMessages.length > 50
    ? [...userMessages.slice(0, 25), ...userMessages.slice(-25)]
    : userMessages
  
  const messagesText = sampledMessages.slice(0, 30).map((m, i) => `[${i + 1}] ${m}`).join('\n')
  
  const prompt = `You are analyzing a user's writing style in messages to a specific contact.

CONTACT: ${contactKey}

SAMPLE MESSAGES (user's side only):
${messagesText}

Analyze the user's writing style and respond in EXACTLY this JSON format:
{
  "tone": "<one of: casual, friendly, professional, warm, direct, humorous, serious>",
  "formality": "<one of: casual, semi-formal, formal>",
  "commonPhrases": ["<phrase 1>", "<phrase 2>", "<phrase 3-5 common phrases>"],
  "signatureWords": ["<word 1>", "<word 2>", "<word 3-8 signature words>"],
  "avoidPatterns": ["<pattern to avoid 1>", "<pattern to avoid 2>"],
  "examples": ["<best example of their voice 1>", "<example 2>", "<example 3>"]
}

RULES:
- Only include patterns ACTUALLY present in the messages
- If uncertain, use empty arrays
- Be specific about tone and formality
- Common phrases should be 2-5 words they use often
- Signature words are distinctive vocabulary choices
- Avoid patterns are things they NEVER do (e.g., "uses emojis rarely", "avoids exclamation points")
- Examples should be short (1-3 sentences) showing their voice

Respond with ONLY the JSON object, no other text.`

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
          num_predict: 1024,
        },
      }),
    })
    
    if (!res.ok) {
      throw new Error(`Ollama request failed: ${res.status}`)
    }
    
    const data = await res.json() as { response: string }
    const jsonStr = data.response?.trim() ?? '{}'
    
    // Parse JSON response
    const parsed = JSON.parse(jsonStr) as Partial<StyleGuide>
    
    return {
      contactName: contactKey,
      tone: parsed.tone ?? 'casual',
      formality: parsed.formality ?? 'casual',
      commonPhrases: parsed.commonPhrases ?? [],
      signatureWords: parsed.signatureWords ?? [],
      avoidPatterns: parsed.avoidPatterns ?? [],
      examples: parsed.examples ?? [],
      metadata: {
        messageCount: userMessages.length,
        dateRange: { start: '', end: '' },
        confidence: sampledMessages.length >= 10 ? 0.8 : sampledMessages.length >= 5 ? 0.6 : 0.4,
      },
    }
  } catch (error) {
    console.error('[StyleGuideBuilder] Ollama extraction failed:', error)
    // Return minimal style guide on failure
    return {
      contactName: contactKey,
      tone: 'casual',
      formality: 'casual',
      commonPhrases: [],
      signatureWords: [],
      avoidPatterns: [],
      examples: sampledMessages.slice(0, 3),
      metadata: {
        messageCount: userMessages.length,
        dateRange: { start: '', end: '' },
        confidence: 0.3,
      },
    }
  }
}

/**
 * Build style guides for all contacts
 */
export async function buildAllStyleGuides(opts?: {
  endpoint?: string
  model?: string
  onProgress?: (status: { contact: string; progress: number; total: number }) => void
}): Promise<number> {
  const timeline = await loadIdentityTimeline()
  if (!timeline || timeline.events.length === 0) {
    console.log('[StyleGuideBuilder] No identity timeline found')
    return 0
  }
  
  const byContact = groupMessagesByContact(timeline.events)
  const contacts = Array.from(byContact.keys()).filter(k => {
    const entry = byContact.get(k)!
    // Only include contacts with at least 5 user messages
    const userMsgCount = entry.messages.filter(m => m.isUser).length
    return userMsgCount >= 5
  })
  
  console.log(`[StyleGuideBuilder] Found ${contacts.length} contacts with sufficient messages`)
  
  let processed = 0
  const guidesPath = getStyleGuidesPath()
  
  for (const contactKey of contacts) {
    const entry = byContact.get(contactKey)!
    const userMessages = entry.messages
      .filter(m => m.isUser && m.text.length >= 10)
      .map(m => m.text)
    
    if (userMessages.length < 5) continue
    
    const styleGuide = await extractStyleWithOllama(
      contactKey,
      userMessages,
      opts?.endpoint,
      opts?.model
    )
    
    // Save to file
    const filename = `${sanitizeContactKey(contactKey)}.json`
    const filepath = path.join(guidesPath, filename)
    await fs.promises.writeFile(filepath, JSON.stringify(styleGuide, null, 2), 'utf8')
    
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
 * Load a style guide for a specific contact
 */
export async function loadStyleGuide(contactKey: string): Promise<StyleGuide | null> {
  const filename = `${sanitizeContactKey(contactKey)}.json`
  const filepath = path.join(getStyleGuidesPath(), filename)
  
  try {
    if (!fs.existsSync(filepath)) return null
    const raw = await fs.promises.readFile(filepath, 'utf8')
    return JSON.parse(raw) as StyleGuide
  } catch {
    return null
  }
}

/**
 * List all available style guides
 */
export async function listStyleGuides(): Promise<Array<{ contactKey: string; guide: StyleGuide }>> {
  const guidesPath = getStyleGuidesPath()
  const files = await fs.promises.readdir(guidesPath)
  const guides: Array<{ contactKey: string; guide: StyleGuide }> = []
  
  for (const file of files) {
    if (!file.endsWith('.json')) continue
    try {
      const raw = await fs.promises.readFile(path.join(guidesPath, file), 'utf8')
      const guide = JSON.parse(raw) as StyleGuide
      guides.push({
        contactKey: guide.contactName ?? file.replace('.json', ''),
        guide,
      })
    } catch {
      // Skip invalid files
    }
  }
  
  return guides
}

/**
 * Delete a style guide
 */
export async function deleteStyleGuide(contactKey: string): Promise<boolean> {
  const filename = `${sanitizeContactKey(contactKey)}.json`
  const filepath = path.join(getStyleGuidesPath(), filename)
  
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
