import { readFile } from 'node:fs/promises'
import type { IdentityEvent } from '../../types/identity.types.js'

// WhatsApp exported chat text format examples:
// 12/31/20, 9:15 PM - Name: message
// 31/12/2020, 21:15 - Name: message

// WhatsApp Web extension JSON format
interface WhatsAppMessage {
  id: string | null
  from: string | null
  to: string | null
  fromMe: boolean
  text: string
  timestamp: number
  type: string
  hasMedia: boolean
  mediaType: string | null
  location: any
  isForwarded: boolean
  isStarred: boolean
  quotedMsgId: string | null
  mentionedJidList: string[]
}

interface WhatsAppChat {
  chatId: string
  chatName: string
  chatType: 'group' | 'individual'
  contactId: string | null
  timestamp: number
  messageCount: number
  messages: WhatsAppMessage[]
}

interface WhatsAppExport {
  totalChats: number
  totalMessages: number
  timestamp: number
  chats: WhatsAppChat[]
}

function parseDatePrefix(prefix: string): string | null {
  // We keep it simple: rely on Date parsing for ISO-like; otherwise null
  const d = new Date(prefix)
  return Number.isFinite(d.getTime()) ? d.toISOString() : null
}

function tryParseLine(line: string): {
  createdAt: string | null
  sender: string | null
  text: string
} | null {
  const idx = line.indexOf(' - ')
  if (idx === -1) return null

  const left = line.slice(0, idx).trim()
  const right = line.slice(idx + 3)

  // right can be: "Name: message" or system message without ':'
  const colon = right.indexOf(': ')
  if (colon === -1) {
    const msg = right.trim()
    if (!msg) return null
    return { createdAt: parseDatePrefix(left), sender: null, text: msg }
  }

  const sender = right.slice(0, colon).trim()
  const text = right.slice(colon + 2).trim()
  if (!text) return null

  return { createdAt: parseDatePrefix(left), sender: sender || null, text }
}

export async function importWhatsAppFromTxtFile(filePath: string): Promise<IdentityEvent[]> {
  const raw = await readFile(filePath, 'utf8')
  const lines = raw.split(/\r?\n/)

  const events: IdentityEvent[] = []
  for (const line of lines) {
    const parsed = tryParseLine(line)
    if (!parsed) continue

    const isUserMessage = parsed.sender?.toLowerCase() === 'you'

    events.push({
      source: 'whatsapp',
      kind: 'message',
      text: parsed.text.slice(0, 8000),
      createdAt: parsed.createdAt,
      participants: parsed.sender ? [parsed.sender] : undefined,
      channel: 'whatsapp',
      externalId: null,
      metadata: {
        isUserMessage,
        sender: parsed.sender,
      },
    })
  }

  const userOnly = events.filter((e) => (e.metadata as any)?.isUserMessage === true)
  return userOnly.length > 0 ? userOnly : events
}

/**
 * Import WhatsApp messages from JSON export (from Chrome extension)
 */
export async function importWhatsAppFromJson(filePath: string): Promise<IdentityEvent[]> {
  const raw = await readFile(filePath, 'utf8')
  const data: WhatsAppExport = JSON.parse(raw)
  
  const events: IdentityEvent[] = []
  
  for (const chat of data.chats) {
    for (const msg of chat.messages) {
      // Skip empty messages
      if (!msg.text || msg.text.trim().length === 0) continue
      
      // Skip system messages
      if (msg.type === 'e2e_notification' || msg.type === 'notification') continue
      
      const isUserMessage = msg.fromMe
      
      events.push({
        source: 'whatsapp',
        kind: 'message',
        text: msg.text.slice(0, 8000),
        createdAt: new Date(msg.timestamp).toISOString(),
        participants: chat.chatType === 'group' ? [chat.chatName] : undefined,
        channel: chat.chatType === 'group' ? `whatsapp_group:${chat.chatName}` : 'whatsapp',
        externalId: msg.id,
        metadata: {
          isUserMessage,
          chatName: chat.chatName,
          chatType: chat.chatType,
          from: msg.from,
          to: msg.to,
          hasMedia: msg.hasMedia,
          mediaType: msg.mediaType,
          isForwarded: msg.isForwarded,
          quotedMsgId: msg.quotedMsgId,
        },
      })
    }
  }
  
  // Return only user messages if available, otherwise all messages
  const userOnly = events.filter((e) => (e.metadata as any)?.isUserMessage === true)
  return userOnly.length > 0 ? userOnly : events
}
