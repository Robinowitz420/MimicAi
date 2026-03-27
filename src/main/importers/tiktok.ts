import * as path from 'node:path'
import { readdir, readFile } from 'node:fs/promises'
import type { IdentityEvent } from '../../types/identity.types.js'

type JsonObj = Record<string, unknown>

async function findJsonFiles(dir: string): Promise<string[]> {
  const out: string[] = []
  const stack = [dir]
  while (stack.length > 0) {
    const cur = stack.pop()!
    let entries
    try {
      entries = await readdir(cur, { withFileTypes: true })
    } catch {
      continue
    }
    for (const e of entries) {
      const full = path.join(cur, e.name)
      if (e.isDirectory()) stack.push(full)
      else if (e.name.toLowerCase().endsWith('.json')) out.push(full)
    }
  }
  return out
}

function toIsoDate(val: unknown): string | null {
  if (typeof val === 'string') {
    const d = new Date(val)
    return Number.isFinite(d.getTime()) ? d.toISOString() : null
  }
  if (typeof val === 'number') {
    const ms = val > 1e12 ? val : val * 1000
    const d = new Date(ms)
    return Number.isFinite(d.getTime()) ? d.toISOString() : null
  }
  return null
}

function pickString(obj: JsonObj, keys: string[]): string | null {
  for (const k of keys) {
    const v = obj[k]
    if (typeof v === 'string' && v.trim()) return v.trim()
  }
  return null
}

function flattenObjects(val: unknown, out: JsonObj[] = []): JsonObj[] {
  if (Array.isArray(val)) {
    for (const item of val) flattenObjects(item, out)
  } else if (typeof val === 'object' && val !== null) {
    out.push(val as JsonObj)
    for (const v of Object.values(val as JsonObj)) flattenObjects(v, out)
  }
  return out
}

export async function importTikTokFromFolder(folderPath: string): Promise<IdentityEvent[]> {
  const files = await findJsonFiles(folderPath)
  const events: IdentityEvent[] = []

  for (const file of files) {
    let raw: string
    try {
      raw = await readFile(file, 'utf8')
    } catch {
      continue
    }

    let parsed: unknown
    try {
      parsed = JSON.parse(raw)
    } catch {
      continue
    }

    const objs = flattenObjects(parsed)
    for (const obj of objs) {
      const text = pickString(obj, ['Comment', 'comment', 'text', 'Text', 'desc', 'Description', 'caption', 'Caption', 'title', 'Title'])
      if (!text || text.length < 3) continue

      // Avoid importing obvious URLs-only records
      if (/^https?:\/\//i.test(text.trim())) continue

      const createdAt =
        toIsoDate(obj['Date']) ??
        toIsoDate(obj['date']) ??
        toIsoDate(obj['Time']) ??
        toIsoDate(obj['time']) ??
        toIsoDate(obj['timestamp']) ??
        toIsoDate(obj['Timestamp'])

      events.push({
        source: 'tiktok',
        kind: 'comment',
        text: text.slice(0, 8000),
        createdAt,
        participants: ['You'],
        channel: 'tiktok',
        externalId: pickString(obj, ['id', 'Id', 'ID']) ?? null,
        metadata: {
          isUserMessage: true,
          file: path.basename(file),
        },
      })
    }
  }

  return events
}
