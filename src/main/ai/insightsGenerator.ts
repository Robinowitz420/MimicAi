import { getOllamaConfig } from '../settingsStore.js'
import { loadIdentityTimeline } from '../identityStore.js'
import type { IdentityEvent } from '../../types/identity.types.js'

export type InsightEvidence = {
  label: string
  examples: string[]
}

export type InsightCard = {
  id: string
  title: string
  finding: string
  evidence: InsightEvidence[]
  context: string
}

export type InsightSection = {
  id: string
  title: string
  cards: InsightCard[]
}

export type InsightsDashboard = {
  generatedAt: string
  coverage: {
    totalEvents: number
    messageEvents: number
    dateRange: { start: string | null; end: string | null }
  }
  sections: InsightSection[]
}

function safeIso(iso: string | null | undefined): string | null {
  if (!iso) return null
  const ms = Date.parse(iso)
  return Number.isFinite(ms) ? new Date(ms).toISOString() : null
}

function normalizeParticipant(p: string): string {
  return p.trim()
}

function formatSmsLine(e: IdentityEvent): string {
  const ts = e.createdAt?.slice(0, 19) ?? 'no date'
  const fromMe = e.metadata?.isUserMessage ? 'Me' : 'Them'
  const participants = (e.participants ?? []).filter((x) => typeof x === 'string' && x.trim()).map((x) => x.trim()).join(', ')
  const text = (e.text ?? '').replace(/\s+/g, ' ').trim().slice(0, 200)
  return `[${ts}] ${fromMe} (${participants || 'unknown'}): ${text}`
}

function hourKeyFromIso(iso: string | null | undefined): string | null {
  if (!iso) return null
  const d = new Date(iso)
  if (!Number.isFinite(d.getTime())) return null
  const h = d.getHours()
  return `${String(h).padStart(2, '0')}:00`
}

function dayKeyFromIso(iso: string | null | undefined): string | null {
  if (!iso) return null
  const d = new Date(iso)
  if (!Number.isFinite(d.getTime())) return null
  return d.toISOString().slice(0, 10)
}

function extractOtherParticipant(e: IdentityEvent): string {
  const ps = (e.participants ?? []).filter((x): x is string => typeof x === 'string')
  const cleaned = ps.map(normalizeParticipant).filter(Boolean)
  const other = cleaned.find((p) => p.toLowerCase() !== 'me')
  return other ?? (cleaned[0] ?? 'unknown')
}

function countRegex(text: string, rx: RegExp): number {
  rx.lastIndex = 0
  const m = text.match(rx)
  return m ? m.length : 0
}

function messageGapMinutes(a: IdentityEvent, b: IdentityEvent): number | null {
  const ams = a.createdAt ? Date.parse(a.createdAt) : NaN
  const bms = b.createdAt ? Date.parse(b.createdAt) : NaN
  if (!Number.isFinite(ams) || !Number.isFinite(bms)) return null
  return Math.max(0, (bms - ams) / 60000)
}

function median(nums: number[]): number {
  if (nums.length === 0) return 0
  const sorted = [...nums].sort((a, b) => a - b)
  const mid = Math.floor(sorted.length / 2)
  if (sorted.length % 2 === 0) return (sorted[mid - 1] + sorted[mid]) / 2
  return sorted[mid]
}

function topN<T>(pairs: Array<[T, number]>, n: number): Array<[T, number]> {
  return pairs.sort((a, b) => b[1] - a[1]).slice(0, n)
}

function buildEvidenceMap(events: IdentityEvent[], predicate: (e: IdentityEvent) => boolean, take = 6): string[] {
  const hits = events.filter(predicate)
  return hits.slice(-take).map(formatSmsLine)
}

async function callGranite(prompt: string): Promise<string> {
  const { endpoint, model } = await getOllamaConfig()
  const res = await fetch(`${endpoint}/api/generate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model,
      prompt,
      stream: false,
      format: 'json',
      options: {
        temperature: 0.2,
        num_predict: 4096,
      },
    }),
  })
  if (!res.ok) throw new Error(`Granite request failed: ${res.status}`)
  const data = (await res.json()) as { response?: string }
  return data.response?.trim() ?? ''
}

export async function generatePersonalContextSummary(): Promise<string> {
  const timeline = await loadIdentityTimeline()
  const eventsAll = timeline?.events ?? []
  // Include all message sources for comprehensive context
  const messages = eventsAll.filter((e) =>
    e.source === 'sms' ||
    e.source === 'instagram' ||
    e.source === 'facebook' ||
    e.source === 'gmail' ||
    e.source === 'discord' ||
    e.source === 'telegram' ||
    e.source === 'whatsapp' ||
    e.source === 'twitter' ||
    e.source === 'google_voice' ||
    e.source === 'llm_chat'
  )

  if (messages.length === 0) {
    return 'No personal messages available for context.'
  }

  // Sort by date and take a representative sample across time
  const msgSorted = [...messages].sort((a, b) => (a.createdAt ?? '') < (b.createdAt ?? '') ? -1 : 1)
  const total = msgSorted.length
  const sampleSize = Math.min(2000, total) // Larger sample for better context
  const step = Math.max(1, Math.floor(total / sampleSize))
  const sampled = msgSorted.filter((_, i) => i % step === 0).slice(0, sampleSize)

  // Build a rich textual summary for Granite to process
  const lines: string[] = []
  lines.push(`=== PERSONAL CONTEXT SUMMARY ===`)
  lines.push(`Total messages: ${total}`)
  lines.push(`Time span: ${msgSorted[0]?.createdAt?.slice(0, 10)} to ${msgSorted[total - 1]?.createdAt?.slice(0, 10)}`)
  lines.push(`Sources: ${[...new Set(messages.map(e => e.source))].join(', ')}`)
  lines.push(``)
  lines.push(`Sample messages across time (showing style, names, topics, patterns):`)
  lines.push(``)

  for (const e of sampled) {
    const ts = e.createdAt?.slice(0, 16) ?? 'no-date'
    const src = e.source
    const chan = e.channel ? ` [${e.channel}]` : ''
    const me = e.metadata?.isUserMessage ? 'Me' : 'Them'
    const txt = (e.text ?? '').replace(/\s+/g, ' ').trim().slice(0, 300)
    lines.push(`[${ts}] ${src}${chan} ${me}: ${txt}`)
  }

  const prompt = `You are synthesizing a user's personal context from their entire digital message history.

Read the following sample of their messages and produce a concise, structured summary that includes:
1) Key people in their life (names, relationships if inferable)
2) Major topics and recurring themes (work, hobbies, family, health, etc.)
3) Writing style and tone (casual, formal, humorous, emotional, etc.)
4) Notable patterns (phrases they use, questions they ask, how they sign off)
5) Any pets, family members, or important facts that appear frequently

DO NOT make up facts. Only include what is directly supported by the messages.
If uncertain, use "appears to be" or "likely" rather than definitive statements.

Messages:
${lines.join('\n')}

Return a dense, factual summary (400-600 words) that will be used as grounding context for an AI writing assistant.`

  try {
    const summary = await callGranite(prompt)
    return summary || 'Failed to generate personal context summary.'
  } catch (err) {
    console.error('[PersonalContext] Granite error:', err)
    return 'Failed to generate personal context summary due to an AI error.'
  }
}

export async function generateInsightsDashboard(): Promise<InsightsDashboard> {
  const timeline = await loadIdentityTimeline()
  const eventsAll = timeline?.events ?? []
  // Include all message sources, not just SMS
  const messages = eventsAll.filter((e) =>
    e.source === 'sms' ||
    e.source === 'instagram' ||
    e.source === 'facebook' ||
    e.source === 'gmail' ||
    e.source === 'discord' ||
    e.source === 'telegram' ||
    e.source === 'whatsapp' ||
    e.source === 'twitter' ||
    e.source === 'google_voice'
  )

  const dates = messages.map((e) => safeIso(e.createdAt)).filter((x): x is string => !!x)
  const start = dates.length ? new Date(Math.min(...dates.map((d) => Date.parse(d)))).toISOString() : null
  const end = dates.length ? new Date(Math.max(...dates.map((d) => Date.parse(d)))).toISOString() : null

  const msgSorted = [...messages].sort((a, b) => (a.createdAt ?? '') < (b.createdAt ?? '') ? -1 : 1)

  const byPersonCount: Record<string, number> = {}
  const byHour: Record<string, number> = {}
  const byDay: Record<string, number> = {}

  const responseMinsByPerson: Record<string, number[]> = {}
  const initByPerson: Record<string, { me: number; them: number }> = {}

  const apologyMeByPerson: Record<string, number> = {}
  const apologyThemByPerson: Record<string, number> = {}

  const ventMeByPerson: Record<string, number> = {}
  const ventThemByPerson: Record<string, number> = {}

  const emojiByPerson: Record<string, number> = {}
  const emojiTotalByPerson: Record<string, number> = {}

  const meMsgsByPerson: Record<string, number> = {}
  const themMsgsByPerson: Record<string, number> = {}

  const gapThresholdMin = 12 * 60

  for (const e of msgSorted) {
    const person = extractOtherParticipant(e)
    byPersonCount[person] = (byPersonCount[person] ?? 0) + 1

    const hk = hourKeyFromIso(e.createdAt)
    if (hk) byHour[hk] = (byHour[hk] ?? 0) + 1

    const dk = dayKeyFromIso(e.createdAt)
    if (dk) byDay[dk] = (byDay[dk] ?? 0) + 1

    const txt = (e.text ?? '')
    const lower = txt.toLowerCase()

    const isMe = e.metadata?.isUserMessage === true
    if (isMe) meMsgsByPerson[person] = (meMsgsByPerson[person] ?? 0) + 1
    else themMsgsByPerson[person] = (themMsgsByPerson[person] ?? 0) + 1

    const apologyCount = countRegex(lower, /\b(sorry|my bad|i apologize|apologies)\b/g)
    if (apologyCount > 0) {
      if (isMe) apologyMeByPerson[person] = (apologyMeByPerson[person] ?? 0) + apologyCount
      else apologyThemByPerson[person] = (apologyThemByPerson[person] ?? 0) + apologyCount
    }

    const ventCount = countRegex(lower, /\b(i can\u2019t|i cant|i hate|i\u2019m stressed|im stressed|i\u2019m overwhelmed|im overwhelmed|i\u2019m so tired|im so tired)\b/g)
    if (ventCount > 0) {
      if (isMe) ventMeByPerson[person] = (ventMeByPerson[person] ?? 0) + ventCount
      else ventThemByPerson[person] = (ventThemByPerson[person] ?? 0) + ventCount
    }

    const emojiCount = (txt.match(/\p{Extended_Pictographic}/gu) ?? []).length
    emojiTotalByPerson[person] = (emojiTotalByPerson[person] ?? 0) + 1
    emojiByPerson[person] = (emojiByPerson[person] ?? 0) + emojiCount
  }

  for (let i = 1; i < msgSorted.length; i++) {
    const prev = msgSorted[i - 1]
    const cur = msgSorted[i]
    const person = extractOtherParticipant(cur)

    const gap = messageGapMinutes(prev, cur)
    if (gap != null && gap >= gapThresholdMin) {
      const who = cur.metadata?.isUserMessage === true ? 'me' : 'them'
      initByPerson[person] = initByPerson[person] ?? { me: 0, them: 0 }
      initByPerson[person][who] += 1
    }

    const prevIsMe = prev.metadata?.isUserMessage === true
    const curIsMe = cur.metadata?.isUserMessage === true
    if (gap != null && gap <= 24 * 60 && prevIsMe !== curIsMe) {
      responseMinsByPerson[person] = responseMinsByPerson[person] ?? []
      responseMinsByPerson[person].push(gap)
    }
  }

  const topContacts = topN(Object.entries(byPersonCount), 12)

  const initiators = topContacts.map(([p]) => {
    const i = initByPerson[p] ?? { me: 0, them: 0 }
    return { person: p, me: i.me, them: i.them }
  })

  const responseStats = topContacts.map(([p]) => {
    const arr = responseMinsByPerson[p] ?? []
    return {
      person: p,
      medianMins: Math.round(median(arr)),
      samples: Math.min(arr.length, 9999),
    }
  })

  const peakHours = topN(Object.entries(byHour), 6).map(([h, c]) => ({ hour: h, count: c }))
  const peakDays = topN(Object.entries(byDay), 6).map(([d, c]) => ({ day: d, count: c }))

  const apologyPairs = topN(Object.entries(apologyMeByPerson), 8).map(([p, c]) => ({ person: p, me: c, them: apologyThemByPerson[p] ?? 0 }))
  const emojiRate = topContacts.map(([p]) => {
    const n = emojiTotalByPerson[p] ?? 0
    const e = emojiByPerson[p] ?? 0
    return { person: p, emojiPerMsg: n > 0 ? Number((e / n).toFixed(2)) : 0 }
  })

  const ghosted = (() => {
    const byPersonLast: Record<string, IdentityEvent> = {}
    for (const e of msgSorted) {
      const p = extractOtherParticipant(e)
      byPersonLast[p] = e
    }
    const now = Date.now()
    const rows = Object.entries(byPersonLast)
      .map(([p, e]) => {
        const ms = e.createdAt ? Date.parse(e.createdAt) : NaN
        const daysAgo = Number.isFinite(ms) ? Math.round((now - ms) / (24 * 60 * 60 * 1000)) : null
        return { person: p, lastFromMe: e.metadata?.isUserMessage === true, daysAgo }
      })
      .filter((r) => r.daysAgo != null)
      .sort((a, b) => (b.daysAgo ?? 0) - (a.daysAgo ?? 0))
      .slice(0, 8)
    return rows
  })()

  const facts = {
    coverage: {
      totalEvents: eventsAll.length,
      messageEvents: messages.length,
      dateRange: { start, end },
    },
    topContacts,
    initiators,
    responseStats,
    peakHours,
    peakDays,
    apologyPairs,
    ventMeByPerson,
    ventThemByPerson,
    emojiRate,
    meMsgsByPerson,
    themMsgsByPerson,
    ghosted,
    evidence: {
      apologyExamples: buildEvidenceMap(msgSorted, (e) => /\b(sorry|my bad|i apologize|apologies)\b/i.test(e.text ?? ''), 8),
      ventExamples: buildEvidenceMap(msgSorted, (e) => /\b(im stressed|i'm stressed|overwhelmed|i cant|i can't)\b/i.test(e.text ?? ''), 8),
      shortDropExamples: buildEvidenceMap(msgSorted, (e) => (e.text ?? '').trim().length > 0 && (e.text ?? '').trim().length < 12, 8),
    },
  }

  const prompt = `You are generating a user insights dashboard from deterministic stats derived from private SMS logs.

Return ONLY valid JSON in this exact shape:
{
  "sections": [
    {
      "id": "communication_patterns",
      "title": "COMMUNICATION PATTERNS",
      "cards": [
        {"id":"...","title":"...","finding":"...","evidence":[{"label":"...","examples":["..."]}],"context":"..."}
      ]
    }
  ]
}

Rules:
- Every finding must reference the provided stats or evidence.
- Use clear, data-driven language.
- Evidence examples must be short and directly relevant.
- Avoid moralizing; keep it neutral and actionable.
- Include all 6 categories: COMMUNICATION PATTERNS, RELATIONSHIP DYNAMICS, EMOTIONAL PATTERNS, PERSONALITY INSIGHTS, HIDDEN INTERESTS, VOICE EVOLUTION.

DETERMINISTIC INPUT (JSON):
${JSON.stringify(facts).slice(0, 180000)}
`

  const resp = await callGranite(prompt)
  const jsonMatch = resp.match(/\{[\s\S]*\}/)
  let sections: InsightSection[] = []
  if (jsonMatch) {
    try {
      const parsed = JSON.parse(jsonMatch[0]) as { sections?: InsightSection[] }
      sections = parsed.sections ?? []
    } catch (parseErr) {
      throw new Error(`Insights JSON parse failed: ${parseErr instanceof Error ? parseErr.message : String(parseErr)}`)
    }
  } else {
    throw new Error('Ollama returned no valid JSON. Make sure your Granite/Ollama model is running and configured in Settings.')
  }

  return {
    generatedAt: new Date().toISOString(),
    coverage: {
      totalEvents: eventsAll.length,
      messageEvents: messages.length,
      dateRange: { start, end },
    },
    sections,
  }
}
