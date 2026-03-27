/**
 * AI-Powered Content Recommendations Generator
 * 
 * Uses Granite (via Ollama) to analyze user's identity timeline
 * and generate personalized content recommendations.
 * 
 * Outputs categories with search links + canonical communities.
 */

import { loadIdentityTimeline } from '../identityStore.js'
import { getOllamaConfig } from '../settingsStore.js'

export type RecommendationCategory = {
  name: string
  description: string
  relevance: string // Why this is relevant to the user
  searchLinks: Array<{
    label: string
    url: string
  }>
  communities: Array<{
    name: string
    platform: string
    url?: string
    description: string
  }>
}

export type RecommendationsResult = {
  categories: RecommendationCategory[]
  generatedAt: string
  basedOn: {
    totalEvents: number
    dateRange: { start: string; end: string }
    topSources: string[]
  }
}

/**
 * Build prompt for Granite to generate recommendations
 */
function buildRecommendationPrompt(
  topTopics: string[],
  topSources: string[],
  sampleTexts: string[]
): string {
  return `You are a content recommendation engine. Based on the user's interests and activity, suggest content categories they should explore.

USER'S INTERESTS (from their data):
${topTopics.slice(0, 15).map((t, i) => `${i + 1}. ${t}`).join('\n')}

DATA SOURCES:
${topSources.join(', ')}

SAMPLE ACTIVITY:
${sampleTexts.slice(0, 10).map((t, i) => `[${i + 1}] ${t.slice(0, 200)}`).join('\n')}

Generate 5-8 content recommendation categories. For each category, provide:
1. Category name (concise, e.g., "AI & Machine Learning")
2. Description (1-2 sentences)
3. Relevance (why this fits the user's interests)
4. 2-3 search links (Google search URLs for finding content)
5. 1-2 communities (Discord servers, subreddits, forums they should join)

Respond in EXACTLY this JSON format:
{
  "categories": [
    {
      "name": "<category name>",
      "description": "<description>",
      "relevance": "<why relevant>",
      "searchLinks": [
        { "label": "<search query>", "url": "https://www.google.com/search?q=<encoded>" }
      ],
      "communities": [
        { "name": "<community name>", "platform": "<reddit/discord/other>", "url": "<optional url>", "description": "<brief description>" }
      ]
    }
  ]
}

RULES:
- Categories must be RELEVANT to the user's actual interests shown above
- Search URLs must be real Google search links (https://www.google.com/search?q=...)
- For communities, prefer well-known, real communities when possible
- If unsure about a community URL, omit it (don't invent URLs)
- Be specific: "r/MachineLearning" not "Reddit ML community"
- Include a mix of: learning resources, communities, content to consume
- Don't repeat categories

Respond with ONLY the JSON object, no other text.`
}

/**
 * Extract top topics from identity events
 */
function extractTopics(events: Array<{ text: string; source: string }>): string[] {
  const wordFreq = new Map<string, number>()
  const stopWords = new Set([
    'the', 'a', 'an', 'and', 'or', 'but', 'in', 'on', 'at', 'to', 'for',
    'of', 'with', 'by', 'from', 'is', 'are', 'was', 'were', 'be', 'been',
    'being', 'have', 'has', 'had', 'do', 'does', 'did', 'will', 'would',
    'could', 'should', 'may', 'might', 'must', 'shall', 'can', 'need',
    'it', 'its', 'this', 'that', 'these', 'those', 'i', 'you', 'he', 'she',
    'we', 'they', 'what', 'which', 'who', 'whom', 'when', 'where', 'why',
    'how', 'all', 'each', 'every', 'both', 'few', 'more', 'most', 'other',
    'some', 'such', 'no', 'not', 'only', 'own', 'same', 'so', 'than',
    'too', 'very', 'just', 'also', 'now', 'here', 'there', 'then', 'once',
  ])
  
  for (const event of events) {
    const words = event.text
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter(w => w.length >= 4 && !stopWords.has(w))
    
    for (const word of words) {
      wordFreq.set(word, (wordFreq.get(word) || 0) + 1)
    }
  }
  
  return Array.from(wordFreq.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 50)
    .map(([word]) => word)
}

/**
 * Generate AI-powered recommendations
 */
export async function generateRecommendations(): Promise<RecommendationsResult> {
  const timeline = await loadIdentityTimeline()
  
  if (!timeline || timeline.events.length === 0) {
    return {
      categories: [],
      generatedAt: new Date().toISOString(),
      basedOn: {
        totalEvents: 0,
        dateRange: { start: '', end: '' },
        topSources: [],
      },
    }
  }
  
  // Extract metadata
  const events = timeline.events
  const totalEvents = events.length
  const dates = events
    .map(e => e.createdAt)
    .filter((d): d is string => !!d)
    .sort()
  
  const dateRange = {
    start: dates[0]?.slice(0, 10) ?? '',
    end: dates[dates.length - 1]?.slice(0, 10) ?? '',
  }
  
  // Count sources
  const sourceCounts = new Map<string, number>()
  for (const e of events) {
    sourceCounts.set(e.source, (sourceCounts.get(e.source) || 0) + 1)
  }
  const topSources = Array.from(sourceCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([s]) => s)
  
  // Extract topics
  const topics = extractTopics(
    events.map(e => ({ text: e.text, source: e.source }))
  )
  
  // Sample texts for context
  const sampleTexts = events
    .filter(e => e.text && e.text.length >= 20)
    .slice(0, 20)
    .map(e => e.text)
  
  // Get Ollama config
  const { endpoint, model } = await getOllamaConfig()
  
  // Build prompt
  const prompt = buildRecommendationPrompt(topics, topSources, sampleTexts)
  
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
          temperature: 0.7,
          num_predict: 2048,
        },
      }),
    })
    
    if (!res.ok) {
      throw new Error(`Granite request failed: ${res.status}`)
    }
    
    const data = await res.json() as { response: string }
    const jsonStr = data.response?.trim() ?? '{}'
    const parsed = JSON.parse(jsonStr) as { categories?: RecommendationCategory[] }
    
    return {
      categories: parsed.categories ?? [],
      generatedAt: new Date().toISOString(),
      basedOn: {
        totalEvents,
        dateRange,
        topSources,
      },
    }
  } catch (error) {
    console.error('[RecommendationGenerator] Granite generation failed:', error)
    
    // Return fallback recommendations based on extracted topics
    const fallbackCategories: RecommendationCategory[] = topics.slice(0, 5).map(topic => ({
      name: topic.charAt(0).toUpperCase() + topic.slice(1),
      description: `Content related to "${topic}" based on your activity.`,
      relevance: `You frequently engage with "${topic}" in your messages.`,
      searchLinks: [
        {
          label: `Search "${topic}"`,
          url: `https://www.google.com/search?q=${encodeURIComponent(topic)}`,
        },
        {
          label: `"${topic}" tutorials`,
          url: `https://www.google.com/search?q=${encodeURIComponent(topic + ' tutorial')}`,
        },
      ],
      communities: [],
    }))
    
    return {
      categories: fallbackCategories,
      generatedAt: new Date().toISOString(),
      basedOn: {
        totalEvents,
        dateRange,
        topSources,
      },
    }
  }
}
