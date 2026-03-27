import { readFile, readdir } from 'node:fs/promises'
import * as path from 'node:path'
import type { IdentityEvent } from '../../types/identity.types.js'

/**
 * Decode HTML entities in text
 */
function decodeHtmlEntities(text: string): string {
  return text
    .replace(/&#039;/g, "'")
    .replace(/&#39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&#8239;/g, ' ')
    .replace(/&#8203;/g, '')
    .replace(/&nbsp;/g, ' ')
}

/**
 * Parse a Facebook date string like "Aug 30, 2018 3:48:48 pm"
 */
function parseFacebookDate(dateStr: string | null): string | null {
  if (!dateStr) return null
  const d = new Date(dateStr)
  return Number.isFinite(d.getTime()) ? d.toISOString() : null
}

/**
 * Extract text content from a message section, removing HTML tags
 */
function extractText(html: string): string {
  // Remove HTML tags but preserve structure
  let text = html.replace(/<br\s*\/?>/gi, '\n')
  text = text.replace(/<[^>]+>/g, ' ')
  text = decodeHtmlEntities(text)
  text = text.replace(/\s+/g, ' ').trim()
  return text
}

/**
 * Parse a single Facebook message HTML file (from inbox folder)
 * Each message is in a <section class="_a6-g"> with:
 * - <h2> sender name
 * - <div class="_a6-p"> message content
 * - <footer> with timestamp in <div class="_a72d">
 */
function parseFacebookMessageHtml(rawHtml: string, contactName: string | null): IdentityEvent[] {
  const events: IdentityEvent[] = []
  
  // Match each message section
  const sectionRegex = /<section[^>]*class="_a6-g"[^>]*>([\s\S]*?)<\/section>/gi
  let match
  
  while ((match = sectionRegex.exec(rawHtml)) !== null) {
    const sectionHtml = match[1]
    
    // Extract sender from <h2>
    const h2Match = sectionHtml.match(/<h2[^>]*>([\s\S]*?)<\/h2>/i)
    const sender = h2Match ? extractText(h2Match[1]).trim() : null
    
    // Extract message content from <div class="_a6-p">
    const contentMatch = sectionHtml.match(/<div[^>]*class="_a6-p"[^>]*>([\s\S]*?)<\/div>\s*<\/div>\s*<footer/i)
    const contentHtml = contentMatch ? contentMatch[1] : ''
    const text = extractText(contentHtml)
    
    // Extract timestamp from <div class="_a72d">
    const timeMatch = sectionHtml.match(/<div[^>]*class="_a72d"[^>]*>([\s\S]*?)<\/div>/i)
    const timestamp = parseFacebookDate(timeMatch ? extractText(timeMatch[1]) : null)
    
    if (text && text.length > 0) {
      // Determine if this is the user's message (sender matches the contact name in title)
      const titleMatch = rawHtml.match(/<title>([^<]+)<\/title>/i)
      const pageTitle = titleMatch ? decodeHtmlEntities(titleMatch[1].trim()) : null
      
      // If sender is "Robin French" and page title is "Robin French", it's the user's message
      const isUserMessage = sender && pageTitle && sender.toLowerCase() === pageTitle.toLowerCase()
      
      // Import BOTH sides of the conversation so search can find terms the other person said.
      // Voice training can still filter down to user's outbound messages later.
      events.push({
        source: 'facebook',
        kind: 'message',
        text: text.slice(0, 8000),
        createdAt: timestamp,
        participants: contactName ? [contactName] : undefined,
        channel: 'facebook_messenger',
        externalId: null,
        metadata: {
          sender,
          isUserMessage,
          contactName,
        },
      })
    }
  }
  
  return events
}

/**
 * Parse Facebook posts HTML file
 * Each post is in a <section class="_a6-g"> with:
 * - <h2> post type/description
 * - <div class="_a6-p"> post content
 * - <footer> with timestamp
 */
function parseFacebookPostsHtml(rawHtml: string): IdentityEvent[] {
  const events: IdentityEvent[] = []
  
  // Match each post section
  const sectionRegex = /<section[^>]*class="_a6-g"[^>]*>([\s\S]*?)<\/section>/gi
  let match
  
  while ((match = sectionRegex.exec(rawHtml)) !== null) {
    const sectionHtml = match[1]
    
    // Extract post type from <h2>
    const h2Match = sectionHtml.match(/<h2[^>]*>([\s\S]*?)<\/h2>/i)
    const postType = h2Match ? extractText(h2Match[1]).trim() : ''
    
    // Extract post content from <div class="_a6-p">
    const contentMatch = sectionHtml.match(/<div[^>]*class="_a6-p"[^>]*>([\s\S]*?)<\/div>\s*<\/div>\s*<\/div>\s*<footer/i)
    const contentHtml = contentMatch ? contentMatch[1] : ''
    const text = extractText(contentHtml)
    
    // Extract timestamp from <div class="_a72d">
    const timeMatch = sectionHtml.match(/<div[^>]*class="_a72d"[^>]*>([\s\S]*?)<\/div>/i)
    const timestamp = parseFacebookDate(timeMatch ? extractText(timeMatch[1]) : null)
    
    // Combine post type and content
    const fullText = postType ? `${postType}\n\n${text}` : text
    
    if (fullText && fullText.length > 0) {
      events.push({
        source: 'facebook',
        kind: 'post',
        text: fullText.slice(0, 8000),
        createdAt: timestamp,
        channel: 'facebook',
        externalId: null,
        metadata: {
          postType,
        },
      })
    }
  }
  
  return events
}

/**
 * Recursively list all files in a directory
 */
async function listFilesRecursive(dirPath: string): Promise<string[]> {
  const files: string[] = []
  
  async function walk(currentPath: string): Promise<void> {
    const entries = await readdir(currentPath, { withFileTypes: true })
    for (const entry of entries) {
      const fullPath = path.join(currentPath, entry.name)
      if (entry.isDirectory()) {
        await walk(fullPath)
      } else {
        files.push(fullPath)
      }
    }
  }
  
  await walk(dirPath)
  return files
}

/**
 * Import Facebook messages from the messages/inbox folder
 */
async function importFacebookMessages(inboxPath: string): Promise<IdentityEvent[]> {
  const events: IdentityEvent[] = []
  
  try {
    const contactFolders = await readdir(inboxPath)
    
    for (const folder of contactFolders) {
      const folderPath = path.join(inboxPath, folder)
      const stats = await readdir(folderPath)
      
      // Find message HTML files
      const messageFiles = stats.filter(f => f.match(/message_\d+\.html$/i))
      
      for (const msgFile of messageFiles) {
        const filePath = path.join(folderPath, msgFile)
        const rawHtml = await readFile(filePath, 'utf8')
        
        // Extract contact name from folder name (format: name_id or just id)
        const contactName = folder.split('_')[0]?.replace(/\d/g, '').trim() || null
        
        const parsed = parseFacebookMessageHtml(rawHtml, contactName)
        events.push(...parsed)
      }
    }
  } catch {
    // Folder doesn't exist or can't be read
  }
  
  return events
}

/**
 * Import Facebook posts from the posts folder
 */
async function importFacebookPosts(postsPath: string): Promise<IdentityEvent[]> {
  const events: IdentityEvent[] = []
  
  try {
    const files = await listFilesRecursive(postsPath)
    
    for (const file of files) {
      if (file.endsWith('.html')) {
        const rawHtml = await readFile(file, 'utf8')
        const parsed = parseFacebookPostsHtml(rawHtml)
        events.push(...parsed)
      }
    }
  } catch {
    // Folder doesn't exist or can't be read
  }
  
  return events
}

/**
 * Import all Facebook data from the export folder
 */
export async function importFacebookFromFolder(folderPath: string): Promise<IdentityEvent[]> {
  const events: IdentityEvent[] = []
  
  // Import messages
  const inboxPath = path.join(folderPath, 'messages', 'inbox')
  const messages = await importFacebookMessages(inboxPath)
  events.push(...messages)
  
  // Import posts
  const postsPath = path.join(folderPath, 'posts')
  const posts = await importFacebookPosts(postsPath)
  events.push(...posts)
  
  return events
}
