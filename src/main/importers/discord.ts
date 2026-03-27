/**
 * Discord Official Data Package Importer
 * 
 * Parses Discord's "Request all of my data" ZIP export.
 * Structure varies, but typically includes:
 * - messages/
 *   - CHANNEL_ID/
 *     - messages.json (array of messages)
 * - account/user.json (user info)
 */

import * as path from 'node:path'
import * as fs from 'node:fs/promises'
import type { IdentityEvent } from '../../types/identity.types.js'

type DiscordMessage = {
  id: string
  type: number
  timestamp: string
  timestampEdited?: string
  content: string
  author?: {
    id: string
    name: string
    discriminator?: string
    nickname?: string
    isBot?: boolean
  }
  attachments?: Array<{
    id: string
    url: string
    filename: string
  }>
  reactions?: Array<{
    emoji: { id?: string; name?: string }
    count: number
  }>
}

type DiscordAltMessage = {
  ID: number | string
  Timestamp: string
  Contents?: string
  Attachments?: string
}

type DiscordChannel = {
  id: string
  type: number // 0 = text, 1 = DM, 3 = group DM, 4 = category, 5 = announcement, 13 = stage
  categoryId?: string
  name?: string
  topic?: string
  position?: number
  guildId?: string
  guildName?: string
  recipients?: Array<{ id: string; name: string }>
}

type DiscordMessagesFile = {
  channel?: DiscordChannel
  guild?: { id: string; name: string; iconUrl?: string }
  messages: DiscordMessage[]
}

/**
 * Recursively find all messages.json files in a directory
 */
async function findMessagesFiles(dir: string): Promise<string[]> {
  const out: string[] = []
  const stack = [dir]
  
  while (stack.length > 0) {
    const current = stack.pop()!
    let entries
    try {
      entries = await fs.readdir(current, { withFileTypes: true })
    } catch {
      continue
    }
    
    for (const e of entries) {
      const full = path.join(current, e.name)
      if (e.isDirectory()) {
        stack.push(full)
      } else if (e.name === 'messages.json' || e.name.endsWith('.json')) {
        // Check if it's a Discord messages file
        try {
          const content = await fs.readFile(full, 'utf8')
          const parsed = JSON.parse(content)
          if (Array.isArray(parsed) || (parsed.messages && Array.isArray(parsed.messages))) {
            out.push(full)
          }
        } catch {
          // Not valid JSON, skip
        }
      }
    }
  }
  
  return out
}

/**
 * Parse a Discord timestamp to ISO string
 */
function parseTimestamp(ts: string): string | null {
  const raw = (ts ?? '').trim()
  if (!raw) return null

  // Discord timestamps are usually ISO 8601
  const isoAttempt = new Date(raw)
  if (Number.isFinite(isoAttempt.getTime())) return isoAttempt.toISOString()

  // Some exports use: YYYY-MM-DD HH:mm:ss
  const m = raw.match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2}):(\d{2})$/)
  if (m) {
    const [_, yy, mm, dd, hh, mi, ss] = m
    const asIso = `${yy}-${mm}-${dd}T${hh}:${mi}:${ss}Z`
    const d = new Date(asIso)
    if (Number.isFinite(d.getTime())) return d.toISOString()
  }

  return null
}

/**
 * Determine channel name from channel info or file path
 */
function getChannelName(filePath: string, channel?: DiscordChannel): string {
  if (channel?.name) return channel.name
  if (channel?.id) return channel.id
  
  // Try to extract from path
  const parts = filePath.split(/[/\\]/)
  const messagesIdx = parts.findIndex(p => p === 'messages')
  if (messagesIdx >= 0 && messagesIdx + 1 < parts.length) {
    return parts[messagesIdx + 1]
  }
  
  return 'unknown-channel'
}

/**
 * Determine guild/server name
 */
function getGuildName(filePath: string, guild?: { id: string; name: string }): string | null {
  if (guild?.name) return guild.name
  
  // Try to extract from path
  const parts = filePath.split(/[/\\]/)
  const serversIdx = parts.findIndex(p => p === 'servers')
  if (serversIdx >= 0 && serversIdx + 1 < parts.length) {
    return parts[serversIdx + 1]
  }
  
  return null
}

/**
 * Parse a single Discord messages file
 */
async function parseMessagesFile(filePath: string, userId?: string): Promise<IdentityEvent[]> {
  const events: IdentityEvent[] = []
  
  let raw: string
  try {
    raw = await fs.readFile(filePath, 'utf8')
  } catch {
    return events
  }
  
  let data: DiscordMessagesFile | DiscordMessage[] | DiscordAltMessage[]
  try {
    data = JSON.parse(raw)
  } catch {
    return events
  }
  
  // Handle formats:
  // 1) { channel, messages }
  // 2) array of DiscordMessage
  // 3) array of DiscordAltMessage (ID/Timestamp/Contents/Attachments)
  let messages: DiscordMessage[] = []
  let altMessages: DiscordAltMessage[] = []
  let channel: DiscordChannel | undefined
  let guild: { id: string; name: string } | undefined
  
  if (Array.isArray(data)) {
    const first = data[0] as any
    if (first && typeof first === 'object' && ('ID' in first || 'Timestamp' in first || 'Contents' in first)) {
      altMessages = data as DiscordAltMessage[]
    } else {
      messages = data as DiscordMessage[]
    }
  } else {
    messages = data.messages || []
    channel = data.channel
    guild = data.guild
  }
  
  const channelName = getChannelName(filePath, channel)
  const guildName = getGuildName(filePath, guild)
  
  const pushEvent = (opts: {
    id: string
    timestamp: string
    text: string
    isUserMessage: boolean
  }) => {
    const createdAt = parseTimestamp(opts.timestamp)

    // Build participants list
    const participants: string[] = []
    if (channel?.recipients) {
      participants.push(...channel.recipients.map(r => r.name))
    }
    
    // Build channel display name
    let channelDisplay = channelName
    if (guildName) {
      channelDisplay = `${guildName}#${channelName}`
    }
    
    events.push({
      source: 'discord',
      kind: 'message',
      text: opts.text.slice(0, 8000),
      createdAt,
      participants: participants.length > 0 ? participants : undefined,
      channel: channelDisplay,
      externalId: opts.id,
      metadata: {
        isUserMessage: opts.isUserMessage,
        channelId: channel?.id,
        channelType: channel?.type,
        guildId: guild?.id,
        guildName: guildName,
        hasAttachments: false,
        hasReactions: false,
      },
    })
  }

  for (const msg of messages) {
    const text = (msg.content ?? '').trim()
    if (!text) continue

    // Determine if this is the user's message
    // Only mark as user message if we have a userId match
    // Default to false (other person's message) if we can't determine
    const isUserMessage = Boolean(userId && msg.author?.id && msg.author.id === userId)

    pushEvent({
      id: String(msg.id),
      timestamp: msg.timestamp,
      text,
      isUserMessage,
    })
  }

  for (const msg of altMessages) {
    const contents = (msg.Contents ?? '').trim()
    const attachments = (msg.Attachments ?? '').trim()
    const text = contents || attachments
    if (!text) continue

    // This export format often represents only the user's message history.
    pushEvent({
      id: String(msg.ID),
      timestamp: msg.Timestamp,
      text,
      isUserMessage: true,
    })
  }

  // Debug: log channel/guild breakdown for this file (first few only)
  if (events.length > 0) {
    const counts: Record<string, number> = {}
    for (const e of events) {
      const key = e.channel || 'unknown-channel'
      counts[key] = (counts[key] || 0) + 1
    }
    const top = Object.entries(counts)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
    console.log(`[DiscordImporter] Imported from ${path.basename(path.dirname(filePath))}: ${events.length} messages. Top channels:`, top)
  }
  
  return events
}

/**
 * Try to find the user's Discord ID from user.json
 */
async function findUserId(basePath: string): Promise<string | undefined> {
  const possiblePaths = [
    path.join(basePath, 'account', 'user.json'),
    path.join(basePath, 'account.json'),
    path.join(basePath, 'user.json'),
  ]
  
  for (const p of possiblePaths) {
    try {
      const raw = await fs.readFile(p, 'utf8')
      const data = JSON.parse(raw)
      if (data.id) return data.id
      if (data.user?.id) return data.user.id
    } catch {
      continue
    }
  }
  
  return undefined
}

/**
 * Import Discord data from an extracted folder
 */
export async function importDiscordFromFolder(folderPath: string): Promise<IdentityEvent[]> {
  console.log(`[DiscordImporter] Importing from ${folderPath}`)

  // Discord exports often have a top-level "Messages" folder.
  // If the user selected the parent folder, descend automatically.
  const effectiveBase = await (async () => {
    const entries = await fs.readdir(folderPath, { withFileTypes: true }).catch(() => [])
    const messagesDir = entries.find((e) => e.isDirectory() && e.name.toLowerCase() === 'messages')
    return messagesDir ? path.join(folderPath, messagesDir.name) : folderPath
  })()
  if (effectiveBase !== folderPath) {
    console.log(`[DiscordImporter] Using Messages folder: ${effectiveBase}`)
  }
  
  // Find user ID
  const userId = await findUserId(effectiveBase)
  if (userId) {
    console.log(`[DiscordImporter] Found user ID: ${userId}`)
  }
  
  // Find all messages files
  const messagesFiles = await findMessagesFiles(effectiveBase)
  console.log(`[DiscordImporter] Found ${messagesFiles.length} message files`)
  
  const allEvents: IdentityEvent[] = []
  
  for (const file of messagesFiles) {
    const events = await parseMessagesFile(file, userId)
    allEvents.push(...events)
  }
  
  console.log(`[DiscordImporter] Imported ${allEvents.length} messages`)
  
  return allEvents
}
