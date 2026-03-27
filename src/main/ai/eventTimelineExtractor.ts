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

export type LifeEvent = {
  id: string
  eventType: 'job_change' | 'relationship' | 'move' | 'health' | 'achievement' | 'loss' | 'purchase' | 'other'
  title: string
  description: string
  date: string | null // ISO date or null if date unclear
  dateRange: { start: string | null; end: string | null } | null
  participants: string[] // people involved
  location: string | null
  relatedEntities: string[] // entity names from knowledge base
  sentiment: 'positive' | 'negative' | 'neutral' | 'mixed'
  importance: number // 0-1, how significant this event is
  sourceMessages: number // how many messages mention this event
  confidence: number // 0-1, how confident we are this is a real event
}

export type EventTimeline = {
  events: LifeEvent[]
  generatedAt: string
  messageCount: number
}

/**
 * Extract major life events from messages using Granite
 */
export async function extractLifeEvents(
  messages: IdentityEvent[],
  onProgress?: (current: number, total: number) => void
): Promise<EventTimeline> {
  console.log(`[EventTimelineExtractor] Extracting life events from ${messages.length} messages...`)
  
  // Sort messages by date
  const sorted = [...messages].sort((a, b) => 
    (a.createdAt ?? '') < (b.createdAt ?? '') ? -1 : 1
  )
  
  // Process in time-based chunks (e.g., 3-month periods)
  const chunks: IdentityEvent[][] = []
  const chunkSizeMonths = 3
  
  if (sorted.length > 0) {
    const firstDate = new Date(sorted[0].createdAt ?? Date.now())
    const lastDate = new Date(sorted[sorted.length - 1].createdAt ?? Date.now())
    
    let currentDate = new Date(firstDate)
    while (currentDate <= lastDate) {
      const chunkEnd = new Date(currentDate)
      chunkEnd.setMonth(chunkEnd.getMonth() + chunkSizeMonths)
      
      const chunkMessages = sorted.filter(m => {
        const msgDate = new Date(m.createdAt ?? 0)
        return msgDate >= currentDate && msgDate < chunkEnd
      })
      
      if (chunkMessages.length > 0) {
        chunks.push(chunkMessages)
      }
      
      currentDate = chunkEnd
    }
  }
  
  console.log(`[EventTimelineExtractor] Processing ${chunks.length} time periods`)
  
  const allEvents: LifeEvent[] = []
  
  for (let i = 0; i < chunks.length; i++) {
    const chunk = chunks[i]
    onProgress?.(i + 1, chunks.length)
    
    // Sample from chunk
    const sampleSize = Math.min(150, chunk.length)
    const step = Math.max(1, Math.floor(chunk.length / sampleSize))
    const sampled = chunk.filter((_, idx) => idx % step === 0).slice(0, sampleSize)
    
    const startDate = sampled[0]?.createdAt?.slice(0, 10) ?? 'unknown'
    const endDate = sampled[sampled.length - 1]?.createdAt?.slice(0, 10) ?? 'unknown'
    
    const messageLines = sampled.map(e => {
      const ts = e.createdAt?.slice(0, 10) ?? 'no-date'
      const text = (e.text ?? '').replace(/\s+/g, ' ').trim().slice(0, 300)
      return `[${ts}] ${text}`
    })
    
    const prompt = `You are extracting major life events from a user's messages.

TIME PERIOD: ${startDate} to ${endDate}
MESSAGES (${sampled.length} samples from ${chunk.length} total):
${messageLines.join('\n')}

Identify significant life events in this time period. Return JSON:

{
  "events": [
    {
      "eventType": "job_change|relationship|move|health|achievement|loss|purchase|other",
      "title": "brief title",
      "description": "detailed description of what happened",
      "date": "YYYY-MM-DD or null if unclear",
      "participants": ["person names involved"],
      "location": "place name or null",
      "relatedEntities": ["bus", "cat", "job", etc.],
      "sentiment": "positive|negative|neutral|mixed",
      "importance": 0.0-1.0
    },
    ...
  ]
}

Focus on:
- Job changes, career events
- Relationship changes (marriage, breakup, new friends)
- Moving/relocating
- Health events (illness, recovery, medical)
- Major purchases (car, house, etc.)
- Achievements (graduation, promotion)
- Losses (death, loss of possessions)
- Other significant events

Only include events that are clearly mentioned. Return ONLY valid JSON.`

    try {
      const response = await callGranite(prompt)
      const jsonMatch = response.match(/\{[\s\S]*\}/)
      if (!jsonMatch) {
        console.warn(`[EventTimelineExtractor] No JSON in period ${i + 1}, skipping`)
        continue
      }
      
      const parsed = JSON.parse(jsonMatch[0]) as {
        events?: Array<{
          eventType: string
          title: string
          description: string
          date?: string | null
          participants?: string[]
          location?: string | null
          relatedEntities?: string[]
          sentiment: string
          importance: number
        }>
      }
      
      for (const e of parsed.events ?? []) {
        allEvents.push({
          id: `event_${allEvents.length}`,
          eventType: e.eventType as LifeEvent['eventType'],
          title: e.title,
          description: e.description,
          date: e.date ?? null,
          dateRange: e.date ? null : { start: startDate, end: endDate },
          participants: e.participants ?? [],
          location: e.location ?? null,
          relatedEntities: e.relatedEntities ?? [],
          sentiment: e.sentiment as LifeEvent['sentiment'],
          importance: e.importance,
          sourceMessages: chunk.length,
          confidence: 0.8,
        })
      }
      
      console.log(`[EventTimelineExtractor] Period ${i + 1}/${chunks.length}: found ${parsed.events?.length ?? 0} events`)
      
    } catch (err) {
      console.error(`[EventTimelineExtractor] Error processing period ${i + 1}:`, err)
    }
  }
  
  // Sort events by date
  allEvents.sort((a, b) => {
    const dateA = a.date ?? a.dateRange?.start ?? ''
    const dateB = b.date ?? b.dateRange?.start ?? ''
    return dateA < dateB ? -1 : 1
  })
  
  console.log(`[EventTimelineExtractor] Extracted ${allEvents.length} life events`)
  
  return {
    events: allEvents,
    generatedAt: new Date().toISOString(),
    messageCount: messages.length,
  }
}

/**
 * Save event timeline to disk
 */
export async function saveEventTimeline(timeline: EventTimeline): Promise<void> {
  const timelinePath = path.join(process.cwd(), 'data', 'event-timeline.json')
  await fs.mkdir(path.dirname(timelinePath), { recursive: true })
  await fs.writeFile(timelinePath, JSON.stringify(timeline, null, 2), 'utf8')
  console.log(`[EventTimelineExtractor] Saved event timeline to ${timelinePath}`)
}

/**
 * Load event timeline from disk
 */
export async function loadEventTimeline(): Promise<EventTimeline | null> {
  const timelinePath = path.join(process.cwd(), 'data', 'event-timeline.json')
  try {
    const content = await fs.readFile(timelinePath, 'utf8')
    return JSON.parse(content) as EventTimeline
  } catch {
    return null
  }
}

/**
 * Query events by type, date range, or participants
 */
export function queryEvents(
  timeline: EventTimeline,
  query: {
    eventType?: LifeEvent['eventType']
    startDate?: string
    endDate?: string
    participant?: string
    relatedEntity?: string
  }
): LifeEvent[] {
  let results = timeline.events
  
  if (query.eventType) {
    results = results.filter(e => e.eventType === query.eventType)
  }
  
  if (query.startDate) {
    results = results.filter(e => {
      const eventDate = e.date ?? e.dateRange?.start ?? ''
      return eventDate >= query.startDate!
    })
  }
  
  if (query.endDate) {
    results = results.filter(e => {
      const eventDate = e.date ?? e.dateRange?.end ?? ''
      return eventDate <= query.endDate!
    })
  }
  
  if (query.participant) {
    const participantLower = query.participant.toLowerCase()
    results = results.filter(e =>
      e.participants.some(p => p.toLowerCase().includes(participantLower))
    )
  }
  
  if (query.relatedEntity) {
    const entityLower = query.relatedEntity.toLowerCase()
    results = results.filter(e =>
      e.relatedEntities.some(ent => ent.toLowerCase().includes(entityLower))
    )
  }
  
  return results
}

/**
 * Generate event timeline from all timeline messages
 */
export async function generateEventTimeline(
  onProgress?: (current: number, total: number) => void
): Promise<EventTimeline> {
  const timeline = await loadIdentityTimeline()
  const messages = timeline?.events ?? []
  
  console.log(`[EventTimelineExtractor] Generating event timeline from ${messages.length} messages`)
  
  return await extractLifeEvents(messages, onProgress)
}
