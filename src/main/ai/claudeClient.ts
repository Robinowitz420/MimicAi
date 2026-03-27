/**
 * Claude Client - Anthropic API for high-fidelity writing in user's voice
 */

import Anthropic from '@anthropic-ai/sdk'
import { getAnthropicApiKey, getPreferredProvider } from '../settingsStore.js'
import { prepareContextAwarePrompt } from './contextRetriever.js'

/**
 * Check if Claude is available (user has provided API key)
 */
export async function isClaudeAvailable(): Promise<boolean> {
  const apiKey = await getAnthropicApiKey()
  return !!apiKey
}

/**
 * Generate text in user's voice using Claude
 */
export async function generateWithClaude(params: {
  systemPrompt: string
  userMessage: string
  maxTokens?: number
  temperature?: number
}): Promise<{ text: string; model: string }> {
  const apiKey = await getAnthropicApiKey()
  
  if (!apiKey) {
    throw new Error('Anthropic API key not configured. Add it in Settings.')
  }
  
  const client = new Anthropic({ apiKey })
  
  const response = await client.messages.create({
    model: 'claude-sonnet-4-20250514',
    max_tokens: params.maxTokens ?? 1024,
    temperature: params.temperature ?? 0.7,
    system: params.systemPrompt,
    messages: [
      { role: 'user', content: params.userMessage }
    ],
  })
  
  const text = (response.content as Anthropic.ContentBlock[])
    .filter((block: Anthropic.ContentBlock): block is Anthropic.TextBlock => block.type === 'text')
    .map((block: Anthropic.TextBlock) => block.text)
    .join('')
  
  return {
    text: text.trim(),
    model: response.model,
  }
}

/**
 * Stream text in user's voice using Claude
 */
export async function* streamWithClaude(params: {
  systemPrompt: string
  userMessage: string
  maxTokens?: number
  temperature?: number
}): AsyncGenerator<string> {
  const apiKey = await getAnthropicApiKey()
  
  if (!apiKey) {
    throw new Error('Anthropic API key not configured. Add it in Settings.')
  }
  
  const client = new Anthropic({ apiKey })
  
  const stream = client.messages.stream({
    model: 'claude-sonnet-4-20250514',
    max_tokens: params.maxTokens ?? 1024,
    temperature: params.temperature ?? 0.7,
    system: params.systemPrompt,
    messages: [
      { role: 'user', content: params.userMessage }
    ],
  })
  
  for await (const event of stream) {
    if (event.type === 'content_block_delta' && event.delta.type === 'text_delta') {
      yield event.delta.text
    }
  }
}

/**
 * Build a style-mirroring prompt for Claude
 */
export function buildStylePrompt(params: {
  styleGuide: StyleGuide
  context?: string
  task: string
}): string {
  const { styleGuide, context, task } = params
  
  const examplesSection = styleGuide.examples.length > 0
    ? `\nEXAMPLES OF YOUR WRITING:\n${styleGuide.examples.map((ex, i) => `[${i + 1}] ${ex}`).join('\n')}`
    : ''
  
  return `You are an AI writing assistant that mimics the user's unique writing voice.

<style_guide>
CONTACT CONTEXT: ${styleGuide.contactName || 'General'}
TONE: ${styleGuide.tone}
FORMALITY: ${styleGuide.formality}
COMMON PHRASES: ${styleGuide.commonPhrases.join(', ')}
SIGNATURE WORDS: ${styleGuide.signatureWords.join(', ')}
AVOID: ${styleGuide.avoidPatterns.join(', ')}
</style_guide>

${examplesSection}

${context ? `<context>\n${context}\n</context>\n` : ''}
TASK: ${task}

RULES:
- Write exactly as the user would, matching their tone and style
- Use their common phrases and signature words naturally
- Avoid patterns they don't use
- Be authentic, not robotic
- Output ONLY the requested content, no meta-commentary`
}

export type StyleGuide = {
  contactName?: string
  tone: string
  formality: 'casual' | 'semi-formal' | 'formal'
  commonPhrases: string[]
  signatureWords: string[]
  avoidPatterns: string[]
  examples: string[]
  metadata?: {
    messageCount: number
    dateRange: { start: string; end: string }
    confidence: number
  }
}

/**
 * Decide whether to use Claude or fall back to Gemini
 */
export async function shouldUseClaude(): Promise<boolean> {
  const preferred = await getPreferredProvider()
  if (preferred === 'claude') {
    const available = await isClaudeAvailable()
    return available
  }
  return false
}

/**
 * Generate context-aware message to a contact
 * Uses full retrieval pipeline: relationship profile, conversation history, topic matching
 */
export async function generateContextAwareMessage(params: {
  contactKey: string
  userRequest: string
  topic?: string
  maxTokens?: number
  temperature?: number
}): Promise<{ text: string; model: string; contextUsed: boolean }> {
  const apiKey = await getAnthropicApiKey()
  
  if (!apiKey) {
    throw new Error('Anthropic API key not configured. Add it in Settings.')
  }
  
  // Build context-aware prompt using retrieval system
  const systemPrompt = await prepareContextAwarePrompt(
    params.contactKey,
    params.userRequest,
    params.topic
  )
  
  const client = new Anthropic({ apiKey })
  
  const response = await client.messages.create({
    model: 'claude-sonnet-4-20250514',
    max_tokens: params.maxTokens ?? 1024,
    temperature: params.temperature ?? 0.7,
    system: systemPrompt,
    messages: [
      { role: 'user', content: params.userRequest }
    ],
  })
  
  const text = (response.content as Anthropic.ContentBlock[])
    .filter((block: Anthropic.ContentBlock): block is Anthropic.TextBlock => block.type === 'text')
    .map((block: Anthropic.TextBlock) => block.text)
    .join('')
  
  return {
    text: text.trim(),
    model: response.model,
    contextUsed: true,
  }
}

/**
 * Stream context-aware message to a contact
 */
export async function* streamContextAwareMessage(params: {
  contactKey: string
  userRequest: string
  topic?: string
  maxTokens?: number
  temperature?: number
}): AsyncGenerator<string> {
  const apiKey = await getAnthropicApiKey()
  
  if (!apiKey) {
    throw new Error('Anthropic API key not configured. Add it in Settings.')
  }
  
  // Build context-aware prompt using retrieval system
  const systemPrompt = await prepareContextAwarePrompt(
    params.contactKey,
    params.userRequest,
    params.topic
  )
  
  const client = new Anthropic({ apiKey })
  
  const stream = client.messages.stream({
    model: 'claude-sonnet-4-20250514',
    max_tokens: params.maxTokens ?? 1024,
    temperature: params.temperature ?? 0.7,
    system: systemPrompt,
    messages: [
      { role: 'user', content: params.userRequest }
    ],
  })
  
  for await (const event of stream) {
    if (event.type === 'content_block_delta' && event.delta.type === 'text_delta') {
      yield event.delta.text
    }
  }
}
