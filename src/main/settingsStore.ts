/**
 * Settings Store - Manages user API keys and configuration
 * Keys are stored locally in the app data directory, encrypted at rest
 */

import { app } from 'electron'
import * as fs from 'node:fs'
import * as path from 'node:path'
import * as crypto from 'node:crypto'

export type AppSettings = {
  anthropicApiKey?: string
  ollamaEndpoint?: string
  ollamaModel?: string
  preferredProvider?: 'claude' | 'gemini' | 'granite' // For writing only. Granite preferred for free usage.
}

const SETTINGS_FILE = 'mimicai-settings.json'
const ENCRYPTION_KEY_ENV = 'MIMICAI_ENCRYPTION_KEY'

let cachedSettings: AppSettings | null = null
let encryptionKey: Buffer | null = null

function getSettingsPath(): string {
  const userData = app.getPath('userData')
  return path.join(userData, SETTINGS_FILE)
}

function getEncryptionKey(): Buffer {
  if (encryptionKey) return encryptionKey
  
  // Try to get from env first (for advanced users)
  const envKey = process.env[ENCRYPTION_KEY_ENV]
  if (envKey) {
    encryptionKey = crypto.scryptSync(envKey, 'mimicai-salt', 32)
    return encryptionKey
  }
  
  // Generate a machine-specific key
  const machineId = app.getPath('userData') // Use userData path as machine identifier
  encryptionKey = crypto.scryptSync(machineId, 'mimicai-salt', 32)
  return encryptionKey
}

function encrypt(text: string): string {
  const key = getEncryptionKey()
  const iv = crypto.randomBytes(16)
  const cipher = crypto.createCipheriv('aes-256-cbc', key, iv)
  let encrypted = cipher.update(text, 'utf8', 'hex')
  encrypted += cipher.final('hex')
  return iv.toString('hex') + ':' + encrypted
}

function decrypt(encryptedText: string): string {
  try {
    const key = getEncryptionKey()
    const parts = encryptedText.split(':')
    if (parts.length !== 2) return '' // Not encrypted or corrupt
    const iv = Buffer.from(parts[0], 'hex')
    const encrypted = parts[1]
    const decipher = crypto.createDecipheriv('aes-256-cbc', key, iv)
    let decrypted = decipher.update(encrypted, 'hex', 'utf8')
    decrypted += decipher.final('utf8')
    return decrypted
  } catch {
    return '' // Decryption failed
  }
}

export async function loadSettings(): Promise<AppSettings> {
  if (cachedSettings) return cachedSettings
  
  const settingsPath = getSettingsPath()
  
  try {
    if (!fs.existsSync(settingsPath)) {
      cachedSettings = {
        ollamaEndpoint: 'http://localhost:11434',
        ollamaModel: 'granite3.2:8b',
        preferredProvider: 'granite', // Default to Granite for free usage (Ollama always used for analysis)
      }
      return cachedSettings
    }
    
    const raw = await fs.promises.readFile(settingsPath, 'utf8')
    const parsed = JSON.parse(raw) as AppSettings
    
    // Decrypt sensitive fields
    cachedSettings = {
      ...parsed,
      anthropicApiKey: parsed.anthropicApiKey ? decrypt(parsed.anthropicApiKey) : undefined,
    }
    
    return cachedSettings
  } catch (error) {
    console.error('[SettingsStore] Failed to load settings:', error)
    cachedSettings = {
      ollamaEndpoint: 'http://localhost:11434',
      ollamaModel: 'granite3.2:8b',
      preferredProvider: 'granite',
    }
    return cachedSettings
  }
}

export async function saveSettings(settings: AppSettings): Promise<void> {
  const settingsPath = getSettingsPath()
  
  // Encrypt sensitive fields before saving
  const toSave: AppSettings = {
    ...settings,
    anthropicApiKey: settings.anthropicApiKey ? encrypt(settings.anthropicApiKey) : undefined,
  }
  
  try {
    await fs.promises.writeFile(settingsPath, JSON.stringify(toSave, null, 2), 'utf8')
    cachedSettings = settings // Update cache with unencrypted version
  } catch (error) {
    console.error('[SettingsStore] Failed to save settings:', error)
    throw error
  }
}

export async function getAnthropicApiKey(): Promise<string | undefined> {
  const settings = await loadSettings()
  return settings.anthropicApiKey
}

export async function getOllamaConfig(): Promise<{ endpoint: string; model: string }> {
  const settings = await loadSettings()
  return {
    endpoint: settings.ollamaEndpoint || 'http://localhost:11434',
    model: settings.ollamaModel || 'granite3.2:8b',
  }
}

export async function getPreferredProvider(): Promise<'claude' | 'gemini' | 'granite'> {
  const settings = await loadSettings()
  return settings.preferredProvider || 'granite'
}
