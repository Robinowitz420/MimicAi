import * as path from 'node:path'
import { readdir, readFile } from 'node:fs/promises'
import type { IdentityEvent } from '../../types/identity.types.js'

type Tweet = {
  id_str?: string
  full_text?: string
  created_at?: string
}

type TweetWrapper = {
  tweet?: Tweet
}

async function findFiles(dir: string, predicate: (name: string) => boolean): Promise<string[]> {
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
      else if (predicate(e.name)) out.push(full)
    }
  }
  return out
}

function stripJsAssignment(raw: string): string {
  // Twitter archive uses: window.YTD.tweets.part0 = [ ... ]
  const eq = raw.indexOf('=')
  if (eq === -1) return raw.trim()
  const json = raw.slice(eq + 1).trim()
  return json.endsWith(';') ? json.slice(0, -1) : json
}

function toIsoDate(val: unknown): string | null {
  if (typeof val !== 'string') return null
  const d = new Date(val)
  return Number.isFinite(d.getTime()) ? d.toISOString() : null
}

export async function importTwitterFromFolder(folderPath: string): Promise<IdentityEvent[]> {
  const dataDir = path.join(folderPath, 'data')
  const candidates = await findFiles(dataDir, (name) => name.toLowerCase().startsWith('tweets') && name.toLowerCase().endsWith('.js'))
  const files = candidates.length > 0 ? candidates : await findFiles(folderPath, (name) => name.toLowerCase().includes('tweets') && name.toLowerCase().endsWith('.js'))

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
      parsed = JSON.parse(stripJsAssignment(raw))
    } catch {
      continue
    }

    if (!Array.isArray(parsed)) continue

    for (const item of parsed as TweetWrapper[]) {
      const tweet = item?.tweet
      const text = tweet?.full_text
      if (!text || text.trim().length < 2) continue
      events.push({
        source: 'twitter',
        kind: 'post',
        text: text.slice(0, 8000),
        createdAt: toIsoDate(tweet.created_at),
        participants: ['You'],
        channel: 'twitter',
        externalId: tweet.id_str ?? null,
        metadata: {
          isUserMessage: true,
          file: path.basename(file),
        },
      })
    }
  }

  return events
}
