import * as path from 'node:path'
import { readdir, readFile } from 'node:fs/promises'
import type { IdentityEvent } from '../../types/identity.types.js'

type JsonObj = Record<string, unknown>

const INSTAGRAM_DEBUG = process.env.INSTAGRAM_DEBUG === '1'

async function listFilesRecursive(dir: string): Promise<string[]> {
  const out: string[] = []
  const stack = [dir]
  while (stack.length > 0) {
    const current = stack.pop()!
    let entries
    try {
      entries = await readdir(current, { withFileTypes: true })
    } catch {
      continue
    }
    for (const e of entries) {
      const full = path.join(current, String(e.name))
      if (e.isDirectory()) stack.push(full)
      else out.push(full)
    }
  }
  return out
}

async function readJsonMaybe(filePath: string): Promise<unknown | null> {
  try {
    const raw = await readFile(filePath, 'utf8')
    return JSON.parse(raw)
  } catch {
    return null
  }
}

function toIsoFromMs(ms: number): string | null {
  if (!Number.isFinite(ms)) return null
  const d = new Date(ms)
  return Number.isFinite(d.getTime()) ? d.toISOString() : null
}

function decodeHtmlEntities(s: string) {
  return s
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#039;/g, "'")
    .replace(/&#39;/g, "'")
    .replace(/&#x27;/g, "'")
    .replace(/&#8239;/g, ' ')
}

function findDivOpenIndexByClassToken(rawHtml: string, classToken: string): number {
  const divTagRe = /<div\b[^>]*>/gi
  let match: RegExpExecArray | null
  while ((match = divTagRe.exec(rawHtml))) {
    const tag = match[0]
    const classMatch = tag.match(/\bclass\s*=\s*"([^"]*)"/i)
    if (!classMatch) continue
    const classValue = classMatch[1]
    const classes = classValue.split(/\s+/g).map((c) => c.trim()).filter(Boolean)
    if (classes.includes(classToken)) return match.index
  }
  return -1
}

function extractDivBlockByClass(rawHtml: string, classToken: string): string | null {
  const openStart = findDivOpenIndexByClassToken(rawHtml, classToken)
  if (openStart === -1) return null

  const tagRe = /<\/?div\b[^>]*>/gi
  tagRe.lastIndex = openStart

  let depth = 0
  let match: RegExpExecArray | null
  while ((match = tagRe.exec(rawHtml))) {
    const tag = match[0]
    if (tag.startsWith('</')) depth -= 1
    else depth += 1

    if (depth === 0) {
      const closeEnd = tagRe.lastIndex
      return rawHtml.slice(openStart, closeEnd)
    }
  }

  return null
}

function htmlToText(html: string): string {
  const withoutScripts = html.replace(/<script[\s\S]*?<\/script>/gi, ' ')
  const withoutStyles = withoutScripts.replace(/<style[\s\S]*?<\/style>/gi, ' ')
  const withNewlines = withoutStyles
    .replace(/<\s*br\s*\/?\s*>/gi, '\n')
    .replace(/<\s*\/\s*(div|p|section|footer)\s*>/gi, '\n')
  const stripped = withNewlines.replace(/<[^>]+>/g, ' ')
  return decodeHtmlEntities(stripped).replace(/\r/g, '').replace(/\n\s*\n+/g, '\n').replace(/\s+/g, ' ').trim()
}

function parseInstagramMessageHtml(rawHtml: string, conversationName: string): IdentityEvent[] {
  const events: IdentityEvent[] = []
  const titleMatch = rawHtml.match(/<title>([^<]+)<\/title>/i)
  const pageTitle = titleMatch ? decodeHtmlEntities(titleMatch[1].trim()) : null
  
  // Parse section blocks with class _a6-g (same format as Facebook)
  const sectionRe = /<section[^>]*class="[^"]*_a6-g[^"]*"[^>]*>([\s\S]*?)<\/section>/gi
  const sections = Array.from(rawHtml.matchAll(sectionRe))
  console.log('[Instagram] Found', sections.length, 'sections in HTML')
  
  for (let i = 0; i < sections.length; i++) {
    const sectionHtml = sections[i][1]
    
    // Extract sender from h2
    const h2Match = sectionHtml.match(/<h2[^>]*>([^<]*)<\/h2>/i)
    const sender = h2Match ? decodeHtmlEntities(h2Match[1].trim()) : null
    
    const messageBlock = extractDivBlockByClass(sectionHtml, '_a6-p')
    const text = messageBlock ? htmlToText(messageBlock) : ''

    if (INSTAGRAM_DEBUG && i < 3) {
      console.log('[Instagram][debug] section', i, 'sender=', sender, 'hasMessageBlock=', Boolean(messageBlock))
      if (!messageBlock) {
        const tokenIdx = sectionHtml.indexOf('_a6-p')
        if (tokenIdx !== -1) {
          console.log(
            '[Instagram][debug] section',
            i,
            'tokenContext=',
            sectionHtml.slice(Math.max(0, tokenIdx - 80), Math.min(sectionHtml.length, tokenIdx + 160)),
          )
        }
      } else {
        console.log('[Instagram][debug] section', i, 'messageBlockPreview=', messageBlock.slice(0, 220))
        console.log('[Instagram][debug] section', i, 'textPreview=', text.slice(0, 120))
      }
    }
    
    // Extract timestamp from footer div._a72d
    const timeMatch = sectionHtml.match(/<div[^>]*class="[^"]*_a72d[^"]*"[^>]*>([^<]*)<\/div>/i)
    let timestamp: string | null = null
    if (timeMatch) {
      const timeStr = decodeHtmlEntities(timeMatch[1].trim())
      // Parse date like "Oct 19, 2024 4:52:10 pm"
      const parsed = new Date(timeStr)
      if (!isNaN(parsed.getTime())) {
        timestamp = parsed.toISOString()
      }
    }
    
    console.log('[Instagram] Section: sender=', sender, 'text=', text?.slice(0, 50), 'timestamp=', timestamp)
    
    if (text && text.trim()) {
      const isUserMessage = Boolean(sender && pageTitle && sender.toLowerCase() === pageTitle.toLowerCase())
      
      events.push({
        source: 'instagram',
        kind: 'message',
        text: text.slice(0, 8000),
        createdAt: timestamp,
        participants: sender ? [sender] : undefined,
        channel: 'dm',
        externalId: null,
        metadata: {
          senderName: sender,
          conversationName,
          isUserMessage: isUserMessage ?? false,
        },
      })
    }
  }
  
  return events
}

/**
 * Parse Instagram message JSON format.
 * Example structure from message_1.json:
 * {
 *   "participants": [{ "name": "Meta AI" }, { "name": "Robin French" }],
 *   "messages": [
 *     {
 *       "sender_name": "Robin French",
 *       "timestamp_ms": 1719548909265,
 *       "content": "I have so much emotional upset..."
 *     }
 *   ]
 * }
 */
function parseInstagramMessages(
  json: JsonObj,
  conversationName: string,
): IdentityEvent[] {
  const events: IdentityEvent[] = []
  const messages = Array.isArray(json['messages']) ? json['messages'] : []
  const participants = Array.isArray(json['participants'])
    ? (json['participants'] as Array<{ name?: string }>).map((p) => p.name).filter((n): n is string => typeof n === 'string')
    : []

  // The user's name is typically the first participant or the one that appears most consistently
  // We'll identify the user by looking for the participant that appears in the folder name
  // or by excluding known system accounts
  const systemAccounts = ['meta ai', 'instagram', 'facebook', 'meta']
  const possibleUserNames = participants.filter(p => 
    !systemAccounts.some(sys => p.toLowerCase().includes(sys))
  )
  
  // The user is likely the first non-system participant, or we'll use heuristics during message parsing
  const likelyUserName = possibleUserNames[0] ?? null

  for (const msg of messages) {
    if (typeof msg !== 'object' || msg === null) continue

    const senderName = typeof msg['sender_name'] === 'string' ? msg['sender_name'] : null
    const timestampMs = typeof msg['timestamp_ms'] === 'number' ? msg['timestamp_ms'] : null
    const content = typeof msg['content'] === 'string' ? msg['content'] : ''

    // Skip empty content (e.g., shared posts, images without captions)
    if (!content.trim()) continue

    const createdAt = timestampMs ? toIsoFromMs(timestampMs) : null
    
    // Determine if this is the user's message:
    // 1. Sender matches the likely user name (from participants)
    // 2. Sender is NOT a system account
    // 3. If we can't determine, check if sender appears in conversation name (user's own chat)
    const isSystemAccount = senderName && systemAccounts.some(sys => senderName.toLowerCase().includes(sys))
    const senderIsUser = senderName && likelyUserName && senderName.toLowerCase() === likelyUserName.toLowerCase()
    const senderInConversationName = senderName && conversationName.toLowerCase().includes(senderName.toLowerCase())
    
    // User message if sender matches likely user name, or if sender is in conversation name (user's solo chat)
    // and it's not a system account
    const isUserMessage = Boolean(
      !isSystemAccount && (senderIsUser || (senderInConversationName && participants.length <= 2))
    )

    events.push({
      source: 'instagram',
      kind: 'message',
      text: content.slice(0, 6000),
      createdAt,
      participants: participants.length > 0 ? participants.filter((p): p is string => Boolean(p)) : undefined,
      channel: 'dm',
      externalId: null,
      metadata: {
        senderName,
        conversationName,
        isUserMessage,
      },
    })
  }

  return events
}

/**
 * Parse Instagram comments JSON format.
 * Instagram comments are typically in:
 * - your_instagram_activity/comments.json
 * - your_instagram_activity/comments_1.json
 * 
 * Structure:
 * {
 *   "comments_media_comments": [
 *     {
 *       "string_map_data": {
 *         "Comment": { "href": "...", "value": "Great photo!", "timestamp": 1234567890 },
 *         "Title": { "href": "...", "value": "Post by username" }
 *       }
 *     }
 *   ]
 * }
 */
function parseInstagramComments(json: JsonObj): IdentityEvent[] {
  const events: IdentityEvent[] = []

  // Try different possible keys for comments
  const commentKeys = [
    'comments_media_comments',
    'comments',
    'media_comments',
  ]

  for (const key of commentKeys) {
    const comments = Array.isArray(json[key]) ? json[key] : []
    for (const item of comments) {
      if (typeof item !== 'object' || item === null) continue

      const stringData = item['string_map_data'] as Record<string, { value?: string; timestamp?: number; href?: string }> | undefined
      if (!stringData) continue

      const commentData = stringData['Comment'] || stringData['comment']
      const titleData = stringData['Title'] || stringData['title']

      const text = typeof commentData?.value === 'string' ? commentData.value : ''
      if (!text.trim()) continue

      const timestamp = typeof commentData?.timestamp === 'number' ? commentData.timestamp : null
      const createdAt = timestamp ? toIsoFromMs(timestamp * 1000) : null
      const href = typeof commentData?.href === 'string' ? commentData.href : null
      const postTitle = typeof titleData?.value === 'string' ? titleData.value : null

      events.push({
        source: 'instagram',
        kind: 'comment',
        text: text.slice(0, 2000),
        createdAt,
        channel: 'comment',
        externalId: null,
        metadata: {
          postTitle,
          url: href,
          isUserMessage: true, // These are user's own comments
        },
      })
    }
  }

  return events
}

/**
 * Import Instagram messages from a folder.
 * Expected folder structure: your_instagram_activity/messages/inbox/
 * Each subfolder contains message_1.json, message_2.json, etc.
 */
export async function importInstagramMessagesFromFolder(folderPath: string): Promise<IdentityEvent[]> {
  const allEvents: IdentityEvent[] = []
  const files = await listFilesRecursive(folderPath)
  console.log('[Instagram] Found', files.length, 'files in', folderPath)

  // Find all message JSON files
  const messageJsonFiles = files.filter((f) => {
    const basename = path.basename(f).toLowerCase()
    return basename.startsWith('message_') && basename.endsWith('.json')
  })
  console.log('[Instagram] Found', messageJsonFiles.length, 'JSON message files')

  for (const filePath of messageJsonFiles) {
    const json = await readJsonMaybe(filePath)
    if (!json || typeof json !== 'object') continue

    // Extract conversation name from parent folder
    const parentDir = path.basename(path.dirname(filePath))
    const conversationName = parentDir.replace(/_/g, ' ')

    const events = parseInstagramMessages(json as JsonObj, conversationName)
    allEvents.push(...events)
  }

  // Find all message HTML files (Meta/Facebook export format)
  // Note: Instagram data is now bundled with Facebook exports
  // All message_*.html files in messages/inbox should be imported
  const messageHtmlFiles = files.filter((f) => {
    const basename = path.basename(f).toLowerCase()
    const lower = f.toLowerCase()
    // Match message_*.html files that are in messages/inbox structure
    const isInInbox = lower.includes('messages\\inbox') || lower.includes('messages/inbox')
    const matches = isInInbox && basename.startsWith('message_') && basename.endsWith('.html')
    if (matches) console.log('[Instagram] HTML match:', f)
    return matches
  })
  console.log('[Instagram] Found', messageHtmlFiles.length, 'HTML message files')

  for (const filePath of messageHtmlFiles) {
    try {
      const rawHtml = await readFile(filePath, 'utf8')
      const parentDir = path.basename(path.dirname(filePath))
      const conversationName = parentDir.replace(/_/g, ' ')
      
      const events = parseInstagramMessageHtml(rawHtml, conversationName)
      console.log('[Instagram] Parsed', events.length, 'events from', filePath)
      allEvents.push(...events)
    } catch (err) {
      console.error('[Instagram] Error parsing', filePath, err)
    }
  }

  console.log('[Instagram] Total events:', allEvents.length)

  // Sort by createdAt descending
  allEvents.sort((a, b) => {
    if (!a.createdAt) return 1
    if (!b.createdAt) return -1
    return a.createdAt < b.createdAt ? 1 : -1
  })

  return allEvents
}

/**
 * Import Instagram comments from a folder.
 * Expected: your_instagram_activity/comments folder or comments.json file
 */
export async function importInstagramCommentsFromFolder(folderPath: string): Promise<IdentityEvent[]> {
  const allEvents: IdentityEvent[] = []
  const files = await listFilesRecursive(folderPath)

  // Find comment JSON files
  const commentFiles = files.filter((f) => {
    const basename = path.basename(f).toLowerCase()
    return basename.includes('comment') && basename.endsWith('.json')
  })

  for (const filePath of commentFiles) {
    const json = await readJsonMaybe(filePath)
    if (!json || typeof json !== 'object') continue

    const events = parseInstagramComments(json as JsonObj)
    allEvents.push(...events)
  }

  // Sort by createdAt descending
  allEvents.sort((a, b) => {
    if (!a.createdAt) return 1
    if (!b.createdAt) return -1
    return a.createdAt < b.createdAt ? 1 : -1
  })

  return allEvents
}

/**
 * Import both Instagram messages and comments from a root folder.
 * Expected structure:
 * - your_instagram_activity/messages/inbox/... (messages)
 * - your_instagram_activity/comments/... (comments)
 */
export async function importInstagramAllFromFolder(rootPath: string): Promise<{
  messages: IdentityEvent[]
  comments: IdentityEvent[]
  total: number
}> {
  const messages = await importInstagramMessagesFromFolder(rootPath)
  const comments = await importInstagramCommentsFromFolder(rootPath)

  return {
    messages,
    comments,
    total: messages.length + comments.length,
  }
}
