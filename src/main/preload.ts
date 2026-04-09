import { contextBridge, ipcRenderer } from 'electron'
import type { RedditDataset, RedditImportProgress, RedditSearchResult } from '../types/reddit.types.js'
import type { WriteAgentRequest, WriteAgentResult } from '../types/writeAgent.types.js'
import type {
  GoogleTakeoutImportResult,
  IdentityImportResult,
  IdentitySourceCount,
  IdentityTimeline,
  SocialCsvMapping,
  SocialCsvPreview,
} from '../types/identity.types.js'

export type DigitalTwinApi = {
  selectRedditExportFolder: () => Promise<string | null>
  selectGmailExportFile: () => Promise<string | null>
  selectSocialCsvFile: () => Promise<string | null>
  selectChromeTakeoutFolder: () => Promise<string | null>
  selectDiscoverTakeoutFolder: () => Promise<string | null>
  selectGoogleVoiceTakeoutFolder: () => Promise<string | null>
  selectYouTubeTakeoutFolder: () => Promise<string | null>
  selectGoogleTakeoutFolder: () => Promise<string | null>
  selectInstagramMessagesFolder: () => Promise<string | null>
  selectInstagramCommentsFolder: () => Promise<string | null>
  selectInstagramFolder: () => Promise<string | null>
  selectLLMChatFolder: () => Promise<string | null>
  selectDiscordFolder: () => Promise<string | null>
  selectTikTokFolder: () => Promise<string | null>
  selectTwitterFolder: () => Promise<string | null>
  selectTelegramFile: () => Promise<string | null>
  selectWhatsAppFile: () => Promise<string | null>
  selectFacebookFolder: () => Promise<string | null>
  importRedditExportFromFolder: (folderPath: string) => Promise<RedditDataset>
  importGmailExportFromFile: (filePath: string) => Promise<IdentityImportResult>
  importSocialCsvFromFile: (filePath: string) => Promise<IdentityImportResult>
  importChromeTakeoutFromFolder: (folderPath: string) => Promise<IdentityImportResult>
  importDiscoverTakeoutFromFolder: (folderPath: string) => Promise<IdentityImportResult>
  importGoogleVoiceTakeoutFromFolder: (folderPath: string) => Promise<IdentityImportResult>
  importYouTubeTakeoutFromFolder: (folderPath: string) => Promise<IdentityImportResult>
  importGoogleTakeoutFromFolder: (folderPath: string) => Promise<GoogleTakeoutImportResult>
  importInstagramMessagesFromFolder: (folderPath: string) => Promise<IdentityImportResult>
  importInstagramCommentsFromFolder: (folderPath: string) => Promise<IdentityImportResult>
  importInstagramAllFromFolder: (folderPath: string) => Promise<IdentityImportResult>
  importLLMChatFolder: (folderPath: string) => Promise<IdentityImportResult>
  importDiscordFolder: (folderPath: string) => Promise<IdentityImportResult>
  importTikTokFolder: (folderPath: string) => Promise<IdentityImportResult>
  importTwitterFolder: (folderPath: string) => Promise<IdentityImportResult>
  importTelegramFile: (filePath: string) => Promise<IdentityImportResult>
  importWhatsAppFile: (filePath: string) => Promise<IdentityImportResult>
  importWhatsAppJson: (filePath: string) => Promise<IdentityImportResult>
  importFacebookFolder: (folderPath: string) => Promise<IdentityImportResult>
  previewSocialCsvFile: (filePath: string) => Promise<SocialCsvPreview>
  importSocialCsvWithMapping: (filePath: string, mapping: SocialCsvMapping) => Promise<IdentityImportResult>
  loadLatestRedditDataset: () => Promise<RedditDataset | null>
  clearLatestRedditDataset: () => Promise<boolean>
  loadIdentityTimeline: () => Promise<IdentityTimeline | null>
  loadIdentitySourceCounts: () => Promise<IdentitySourceCount[]>
  debugMemoryInspector: () => Promise<unknown>
  loadVoiceProfile: () => Promise<unknown | null>
  loadIdentityProfile: () => Promise<unknown | null>
  clearVoiceProfile: () => Promise<boolean>
  trainVoiceProfile: (resumeFromCheckpoint?: boolean) => Promise<unknown>
  pauseVoiceTraining: () => Promise<boolean>
  resumeVoiceTraining: () => Promise<boolean>
  abortVoiceTraining: () => Promise<boolean>
  hasVoiceTrainingCheckpoint: () => Promise<boolean>
  learnIdentityProfile: () => Promise<unknown>
  onVoiceTrainProgress: (cb: (progress: RedditImportProgress) => void) => () => void
  onIdentityLearnProgress: (cb: (progress: RedditImportProgress) => void) => () => void
  searchReddit: (
    query: string,
    opts?: {
      limit?: number
      include?: Array<'comments' | 'posts' | 'saved' | 'upvoted'>
    },
  ) => Promise<RedditSearchResult[]>
  openExternal: (url: string) => Promise<boolean>
  askGemini: (
    input:
      | string
      | {
          question: string
          timeWindowDays?: number
          styleLine?: string
          cutoffDateIso?: string
          sourceLocks?: {
            includeReddit?: boolean
            includeSms?: boolean
            includeGmail?: boolean
            includeInstagram?: boolean
            includeFacebook?: boolean
            includeDiscord?: boolean
            includeTelegram?: boolean
            includeWhatsApp?: boolean
            includeTwitter?: boolean
            includeTikTok?: boolean
            includeYouTube?: boolean
            includeGoogleVoice?: boolean
            includeChrome?: boolean
            includeDiscover?: boolean
            includeSocialCsv?: boolean
            includeLlmChat?: boolean
          }
        },
  ) => Promise<{ answer: string; sources: RedditSearchResult[] }>
  chatClone: (input: {
    message: string
    lockedDateIso?: string
    history?: Array<{ role: 'user' | 'assistant'; text: string }>
  }) => Promise<{ answer: string; model: string }>
  checkGeminiHealth: () => Promise<{ ok: boolean; message?: string; models?: string[] }>
  writeLikeMeStream: (input: WriteAgentRequest, onChunk: (chunk: string, text: string) => void) => Promise<WriteAgentResult>
  onRedditImportProgress: (cb: (progress: RedditImportProgress) => void) => () => void

  settingsLoad: () => Promise<{
    anthropicApiKeyPresent?: boolean
    ollamaEndpoint?: string
    ollamaModel?: string
    preferredProvider?: 'claude' | 'gemini' | 'granite' // For writing only. Granite preferred for free usage.
  }>
  settingsSave: (input: {
    anthropicApiKey?: string
    ollamaEndpoint?: string
    ollamaModel?: string
    preferredProvider?: 'claude' | 'gemini' | 'granite' // For writing only. Granite preferred for free usage.
  }) => Promise<boolean>
  settingsTestAnthropic: (input: { apiKey: string }) => Promise<{ ok: boolean; message: string }>
  settingsTestOllama: (input: { endpoint: string }) => Promise<{ ok: boolean; message: string; models?: string[] }>

  styleGuidesBuildAll: () => Promise<{ ok: boolean; count: number }>
  styleGuidesList: () => Promise<
    Array<{ contactKey: string; tone: string; formality: string; confidence: number | null; messageCount: number | null }>
  >

  // Relationship Profiles
  profilesBuildAll: () => Promise<{ ok: boolean; count: number }>
  profilesList: () => Promise<Array<{
    contactKey: string
    relationshipType: string
    relationshipStrength: number
    commonTopics: string[]
  }>>
  profilesGet: (contactKey: string) => Promise<unknown>

  // Conversation History
  historyBuildAll: () => Promise<{ ok: boolean; count: number }>
  historySearchTopic: (contactKey: string, topic: string) => Promise<Array<{
    threadId: string
    date: string
    relevance: string
    summary: string
  }>>
  historyGetRecent: (contactKey: string, limit?: number) => Promise<Array<{
    id: string
    date: string
    topics: string[]
    summary: string
    emotionalTone: string
  }>>
  historyGetUnresolved: (contactKey: string) => Promise<Array<{
    topic: string
    promise: string
    date: string
    threadId: string
  }>>

  // Context-Aware Generation
  contextRetrieve: (contactKey: string, topic?: string) => Promise<{
    contactKey: string
    topic?: string
    hasProfile: boolean
    relationshipType?: string
    recentThreadCount: number
    topicAlreadyDiscussed: boolean
    unresolvedCount: number
  }>
  contextGenerate: (input: {
    contactKey: string
    userRequest: string
    topic?: string
  }) => Promise<{ ok: boolean; text?: string; model?: string; contextUsed?: boolean; error?: string }>

  // Recommendations
  recommendationsGenerate: () => Promise<{
    ok: boolean
    categories?: Array<{
      name: string
      description: string
      relevance: string
      searchLinks: Array<{ label: string; url: string }>
      communities: Array<{ name: string; platform: string; url?: string; description: string }>
    }>
    generatedAt?: string
    basedOn?: {
      totalEvents: number
      dateRange: { start: string; end: string }
      topSources: string[]
    }
    error?: string
  }>

  insightsGenerate: () => Promise<{
    ok: boolean
    dashboard?: unknown
    error?: string
  }>

  knowledgeGetStore: () => Promise<{
    ok: boolean
    entityCount?: number
    relationCount?: number
    lastUpdated?: string
    entities?: Array<{
      id: string
      category: string
      name: string
      value?: string
      aliases: string[]
      confidence: number
      mentionCount: number
      lastUpdated: string
      source: {
        type: string
        sourceId: string
        text: string
        timestamp: string | null
      }
    }>
    error?: string
  }>
  knowledgeExtract: () => Promise<{
    ok: boolean
    extracted?: number
    processed?: number
    totalEntities?: number
    totalRelations?: number
    error?: string
  }>
  knowledgeQuery: (query: string) => Promise<{
    ok: boolean
    found?: boolean
    answer?: string
    confidence?: number
    entities?: Array<{
      id: string
      category: string
      name: string
      value?: string
      aliases: string[]
      confidence: number
      mentionCount: number
      lastUpdated: string
    }>
    error?: string
  }>
  knowledgeAddEntity: (entity: { category: string; name: string; value?: string; aliases?: string[] }) => Promise<{
    ok: boolean
    entity?: {
      id: string
      category: string
      name: string
      value?: string
      aliases: string[]
      confidence: number
      mentionCount: number
      lastUpdated: string
    }
    error?: string
  }>
}

const api: DigitalTwinApi = {
  selectRedditExportFolder: () => ipcRenderer.invoke('reddit:selectFolder'),
  selectGmailExportFile: () => ipcRenderer.invoke('data:selectGmailFile'),
  selectSocialCsvFile: () => ipcRenderer.invoke('data:selectSocialCsvFile'),
  selectChromeTakeoutFolder: () => ipcRenderer.invoke('data:selectChromeFolder'),
  selectDiscoverTakeoutFolder: () => ipcRenderer.invoke('data:selectDiscoverFolder'),
  selectGoogleVoiceTakeoutFolder: () => ipcRenderer.invoke('data:selectGoogleVoiceFolder'),
  selectYouTubeTakeoutFolder: () => ipcRenderer.invoke('data:selectYouTubeFolder'),
  selectGoogleTakeoutFolder: () => ipcRenderer.invoke('data:selectGoogleTakeoutFolder'),
  selectInstagramMessagesFolder: () => ipcRenderer.invoke('data:selectInstagramMessagesFolder'),
  selectInstagramCommentsFolder: () => ipcRenderer.invoke('data:selectInstagramCommentsFolder'),
  selectInstagramFolder: () => ipcRenderer.invoke('data:selectInstagramFolder'),
  selectLLMChatFolder: () => ipcRenderer.invoke('data:selectLLMChatFolder'),
  selectDiscordFolder: () => ipcRenderer.invoke('data:selectDiscordFolder'),
  selectTikTokFolder: () => ipcRenderer.invoke('data:selectTikTokFolder'),
  selectTwitterFolder: () => ipcRenderer.invoke('data:selectTwitterFolder'),
  selectTelegramFile: () => ipcRenderer.invoke('data:selectTelegramFile'),
  selectWhatsAppFile: () => ipcRenderer.invoke('data:selectWhatsAppFile'),
  importRedditExportFromFolder: (folderPath) => ipcRenderer.invoke('reddit:importFromFolder', folderPath),
  importGmailExportFromFile: (filePath) => ipcRenderer.invoke('data:importGmailFile', filePath),
  importSocialCsvFromFile: (filePath) => ipcRenderer.invoke('data:importSocialCsvFile', filePath),
  importChromeTakeoutFromFolder: (folderPath) => ipcRenderer.invoke('data:importChromeFolder', folderPath),
  importDiscoverTakeoutFromFolder: (folderPath) => ipcRenderer.invoke('data:importDiscoverFolder', folderPath),
  importGoogleVoiceTakeoutFromFolder: (folderPath) => ipcRenderer.invoke('data:importGoogleVoiceFolder', folderPath),
  importYouTubeTakeoutFromFolder: (folderPath) => ipcRenderer.invoke('data:importYouTubeFolder', folderPath),
  importGoogleTakeoutFromFolder: (folderPath) => ipcRenderer.invoke('data:importGoogleTakeoutFolder', folderPath),
  importInstagramMessagesFromFolder: (folderPath) => ipcRenderer.invoke('data:importInstagramMessagesFolder', folderPath),
  importInstagramCommentsFromFolder: (folderPath) => ipcRenderer.invoke('data:importInstagramCommentsFolder', folderPath),
  importInstagramAllFromFolder: (folderPath) => ipcRenderer.invoke('data:importInstagramAllFolder', folderPath),
  importLLMChatFolder: (folderPath) => ipcRenderer.invoke('data:importLLMChatFolder', folderPath),
  importDiscordFolder: (folderPath) => ipcRenderer.invoke('data:importDiscordFolder', folderPath),
  importTikTokFolder: (folderPath) => ipcRenderer.invoke('data:importTikTokFolder', folderPath),
  importTwitterFolder: (folderPath) => ipcRenderer.invoke('data:importTwitterFolder', folderPath),
  importTelegramFile: (filePath) => ipcRenderer.invoke('data:importTelegramFile', filePath),
  importWhatsAppFile: (filePath) => ipcRenderer.invoke('data:importWhatsAppFile', filePath),
  importWhatsAppJson: (filePath) => ipcRenderer.invoke('data:importWhatsAppJson', filePath),
  selectFacebookFolder: () => ipcRenderer.invoke('data:selectFacebookFolder'),
  importFacebookFolder: (folderPath) => ipcRenderer.invoke('data:importFacebookFolder', folderPath),
  previewSocialCsvFile: (filePath) => ipcRenderer.invoke('data:previewSocialCsvFile', filePath),
  importSocialCsvWithMapping: (filePath, mapping) => ipcRenderer.invoke('data:importSocialCsvFileWithMapping', filePath, mapping),
  loadLatestRedditDataset: () => ipcRenderer.invoke('reddit:loadLatest'),
  clearLatestRedditDataset: () => ipcRenderer.invoke('reddit:clearLatest'),
  loadIdentityTimeline: () => ipcRenderer.invoke('data:loadTimeline'),
  loadIdentitySourceCounts: () => ipcRenderer.invoke('data:sourceCounts'),
  debugMemoryInspector: () => ipcRenderer.invoke('data:debugMemoryInspector'),
  loadVoiceProfile: () => ipcRenderer.invoke('voice:loadProfile'),
  loadIdentityProfile: () => ipcRenderer.invoke('identity:loadProfile'),
  clearVoiceProfile: () => ipcRenderer.invoke('voice:clearProfile'),
  trainVoiceProfile: (resumeFromCheckpoint = false) => ipcRenderer.invoke('voice:trainProfile', resumeFromCheckpoint),
  pauseVoiceTraining: () => ipcRenderer.invoke('voice:pauseTraining'),
  resumeVoiceTraining: () => ipcRenderer.invoke('voice:resumeTraining'),
  abortVoiceTraining: () => ipcRenderer.invoke('voice:abortTraining'),
  hasVoiceTrainingCheckpoint: () => ipcRenderer.invoke('voice:hasCheckpoint'),
  learnIdentityProfile: () => ipcRenderer.invoke('identity:learnProfile'),
  onVoiceTrainProgress: (cb) => {
    const handler = (_event: Electron.IpcRendererEvent, progress: RedditImportProgress) => cb(progress)
    ipcRenderer.on('voice:trainProgress', handler)
    return () => ipcRenderer.removeListener('voice:trainProgress', handler)
  },
  onIdentityLearnProgress: (cb) => {
    const handler = (_event: Electron.IpcRendererEvent, progress: RedditImportProgress) => cb(progress)
    ipcRenderer.on('identity:learnProgress', handler)
    return () => ipcRenderer.removeListener('identity:learnProgress', handler)
  },
  searchReddit: (query, opts) => ipcRenderer.invoke('reddit:search', query, opts),
  openExternal: (url) => ipcRenderer.invoke('shell:openExternal', url),
  askGemini: (input) => ipcRenderer.invoke('twin:askGemini', input),
  chatClone: (input) => ipcRenderer.invoke('twin:chatClone', input),
  checkGeminiHealth: () => ipcRenderer.invoke('writeAgent:health'),
  writeLikeMeStream: async (input, onChunk) => {
    const requestId = `wa-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
    return new Promise<WriteAgentResult>((resolve, reject) => {
      const onChunkEvent = (
        _event: Electron.IpcRendererEvent,
        payload: { requestId: string; chunk: string; text: string },
      ) => {
        if (payload.requestId !== requestId) return
        onChunk(payload.chunk, payload.text)
      }
      const onDoneEvent = (
        _event: Electron.IpcRendererEvent,
        payload: { requestId: string; text: string; model: string },
      ) => {
        if (payload.requestId !== requestId) return
        cleanup()
        resolve({ text: payload.text, model: payload.model })
      }
      const onErrorEvent = (
        _event: Electron.IpcRendererEvent,
        payload: { requestId: string; error: string },
      ) => {
        if (payload.requestId !== requestId) return
        cleanup()
        reject(new Error(payload.error || 'Write Like Me failed'))
      }

      const cleanup = () => {
        ipcRenderer.removeListener('writeAgent:chunk', onChunkEvent)
        ipcRenderer.removeListener('writeAgent:done', onDoneEvent)
        ipcRenderer.removeListener('writeAgent:error', onErrorEvent)
      }

      ipcRenderer.on('writeAgent:chunk', onChunkEvent)
      ipcRenderer.on('writeAgent:done', onDoneEvent)
      ipcRenderer.on('writeAgent:error', onErrorEvent)

      ipcRenderer
        .invoke('writeAgent:generate', { requestId, ...input })
        .catch((e: unknown) => {
          cleanup()
          reject(e instanceof Error ? e : new Error(String(e)))
        })
    })
  },
  onRedditImportProgress: (cb) => {
    const handler = (_event: Electron.IpcRendererEvent, progress: RedditImportProgress) => cb(progress)
    ipcRenderer.on('reddit:importProgress', handler)
    return () => ipcRenderer.removeListener('reddit:importProgress', handler)
  },

  settingsLoad: () => ipcRenderer.invoke('settings:load'),
  settingsSave: (input) => ipcRenderer.invoke('settings:save', input),
  settingsTestAnthropic: (input) => ipcRenderer.invoke('settings:testAnthropic', input),
  settingsTestOllama: (input) => ipcRenderer.invoke('settings:testOllama', input),

  styleGuidesBuildAll: () => ipcRenderer.invoke('styleGuides:buildAll'),
  styleGuidesList: () => ipcRenderer.invoke('styleGuides:list'),

  // Relationship Profiles
  profilesBuildAll: () => ipcRenderer.invoke('profiles:buildAll'),
  profilesList: () => ipcRenderer.invoke('profiles:list'),
  profilesGet: (contactKey) => ipcRenderer.invoke('profiles:get', contactKey),

  // Conversation History
  historyBuildAll: () => ipcRenderer.invoke('history:buildAll'),
  historySearchTopic: (contactKey, topic) => ipcRenderer.invoke('history:searchTopic', contactKey, topic),
  historyGetRecent: (contactKey, limit) => ipcRenderer.invoke('history:getRecent', contactKey, limit),
  historyGetUnresolved: (contactKey) => ipcRenderer.invoke('history:getUnresolved', contactKey),

  // Context-Aware Generation
  contextRetrieve: (contactKey, topic) => ipcRenderer.invoke('context:retrieve', contactKey, topic),
  contextGenerate: (input) => ipcRenderer.invoke('context:generate', input),

  // Recommendations
  recommendationsGenerate: () => ipcRenderer.invoke('recommendations:generate'),

  insightsGenerate: () => ipcRenderer.invoke('insights:generate'),

  knowledgeGetStore: () => ipcRenderer.invoke('knowledge:getStore'),
  knowledgeExtract: () => ipcRenderer.invoke('knowledge:extract'),
  knowledgeQuery: (query) => ipcRenderer.invoke('knowledge:query', query),
  knowledgeAddEntity: (entity) => ipcRenderer.invoke('knowledge:addEntity', entity),
}

contextBridge.exposeInMainWorld('digitalTwin', api)
