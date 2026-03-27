import { readFile, readdir } from 'node:fs/promises'
import * as path from 'node:path'
import type { IdentityEvent } from '../../types/identity.types.js'

type JsonObj = Record<string, unknown>

type TelegramMessage = {
  id?: number
  type?: string
  date?: string
  date_unixtime?: string
  from?: string
  from_id?: string
  text?: unknown
}

type TelegramChat = {
  name?: string
  type?: string
  id?: number
  messages?: TelegramMessage[]
}

type TelegramExport = {
  about?: string
  profile_pictures?: unknown
  personal_information?: unknown
  contacts?: unknown
  chats?: {
    list?: TelegramChat[]
  }
}

function toIsoDate(val: unknown): string | null {
  if (typeof val === 'string') {
    const d = new Date(val)
    return Number.isFinite(d.getTime()) ? d.toISOString() : null
  }
  if (typeof val === 'number') {
    const d = new Date(val * 1000)
    return Number.isFinite(d.getTime()) ? d.toISOString() : null
  }
  return null
}

function extractText(textField: unknown): string {
  if (typeof textField === 'string') return textField
  if (Array.isArray(textField)) {
    // Telegram exports can store rich text as array of strings / objects
    return textField
      .map((p) => {
        if (typeof p === 'string') return p
        if (typeof p === 'object' && p !== null && typeof (p as JsonObj)['text'] === 'string') {
          return (p as JsonObj)['text'] as string
        }
        return ''
      })
      .filter(Boolean)
      .join('')
  }
  return ''
}

export async function importTelegramFromJsonFile(filePath: string): Promise<IdentityEvent[]> {
  const raw = await readFile(filePath, 'utf8')
  const parsed = JSON.parse(raw) as TelegramExport

  const events: IdentityEvent[] = []
  const chats = parsed?.chats?.list ?? []

  for (const chat of chats) {
    const chatName = chat.name ?? 'telegram'
    const messages = chat.messages ?? []

    for (const msg of messages) {
      if (msg.type !== 'message') continue
      const text = extractText(msg.text)
      if (!text || text.trim().length < 2) continue

      const createdAt = toIsoDate(msg.date) ?? toIsoDate(Number(msg.date_unixtime))

      // Telegram desktop exports usually mark your own messages with from="You"
      const from = typeof msg.from === 'string' ? msg.from : null
      const isUserMessage = from?.toLowerCase() === 'you'

      events.push({
        source: 'telegram',
        kind: 'message',
        text: text.slice(0, 8000),
        createdAt,
        participants: from ? [from] : undefined,
        channel: chatName,
        externalId: typeof msg.id === 'number' ? String(msg.id) : null,
        metadata: {
          isUserMessage,
          from,
          fromId: msg.from_id,
          chatType: chat.type,
        },
      })
    }
  }

  // Prefer only user messages if we can detect them
  const userOnly = events.filter((e) => (e.metadata as any)?.isUserMessage === true)
  return userOnly.length > 0 ? userOnly : events
}

// Convenience: many users export a folder containing result.json
export async function importTelegramFromFolder(folderPath: string): Promise<IdentityEvent[]> {
  const candidates = ['result.json', 'messages.json', 'export.json']
  for (const name of candidates) {
    const full = path.join(folderPath, name)
    try {
      await readFile(full, 'utf8')
      return importTelegramFromJsonFile(full)
    } catch {
      // continue
    }
  }

  // Fallback: scan top-level for a json with chats.list
  const entries = await readdir(folderPath, { withFileTypes: true })
  for (const e of entries) {
    if (!e.isFile() || !e.name.toLowerCase().endsWith('.json')) continue
    const full = path.join(folderPath, e.name)
    try {
      const raw = await readFile(full, 'utf8')
      const j = JSON.parse(raw) as TelegramExport
      if (j?.chats?.list) return importTelegramFromJsonFile(full)
    } catch {
      // continue
    }
  }

  return []
}
