import { useEffect, useMemo, useState } from 'react'
import type { RedditDataset, RedditImportProgress } from '../../types/reddit.types'
import type { IdentitySourceCount, SocialCsvMapping } from '../../types/identity.types'

type Props = {
  onImported: (dataset: RedditDataset) => void
}

function formatPercent(p: number) {
  return `${Math.max(0, Math.min(100, Math.round(p)))}%`
}

export default function ImportFlow({ onImported }: Props) {
  const [hover, setHover] = useState(false)
  const [folderPath, setFolderPath] = useState<string | null>(null)
  const [progress, setProgress] = useState<RedditImportProgress | null>(null)
  const [busy, setBusy] = useState(false)
  const [training, setTraining] = useState(false)
  const [trainingPaused, setTrainingPaused] = useState(false)
  const [hasCheckpoint, setHasCheckpoint] = useState(false)
  const [trainProgress, setTrainProgress] = useState<RedditImportProgress | null>(null)
  const [trainLog, setTrainLog] = useState<string[]>([])
  const [learnBusy, setLearnBusy] = useState(false)
  const [learnProgress, setLearnProgress] = useState<RedditImportProgress | null>(null)
  const [learnLog, setLearnLog] = useState<string[]>([])
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const [_error, setError] = useState<string | null>(null)
  const [hasDataset, setHasDataset] = useState(false)
  const [hasVoiceProfile, setHasVoiceProfile] = useState(false)
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const [_showImportTools, setShowImportTools] = useState(false)
  const [socialCsvFilePath, setSocialCsvFilePath] = useState<string | null>(null)
  const [takeoutFolderPath, setTakeoutFolderPath] = useState<string | null>(null)
  const [igFolderPath, setIgFolderPath] = useState<string | null>(null)
  const [llmChatFolderPath, setLlmChatFolderPath] = useState<string | null>(null)
  const [discordFolderPath, setDiscordFolderPath] = useState<string | null>(null)
  const [tiktokFolderPath, setTiktokFolderPath] = useState<string | null>(null)
  const [twitterFolderPath, setTwitterFolderPath] = useState<string | null>(null)
  const [telegramFilePath, setTelegramFilePath] = useState<string | null>(null)
  const [whatsAppFilePath, setWhatsAppFilePath] = useState<string | null>(null)
  const [whatsAppJsonPath, setWhatsAppJsonPath] = useState<string | null>(null)
  const [facebookFolderPath, setFacebookFolderPath] = useState<string | null>(null)
  const [showAdvancedCsv, setShowAdvancedCsv] = useState(false)
  const [portalBusy, setPortalBusy] = useState<
    | null
    | 'social_csv'
    | 'takeout_all'
    | 'instagram'
    | 'llm_chat'
    | 'discord'
    | 'tiktok'
    | 'twitter'
    | 'telegram'
    | 'whatsapp'
    | 'whatsapp_json'
    | 'facebook'
  >(null)
  const [sourceCounts, setSourceCounts] = useState<Record<string, number>>({})
  const [guide, setGuide] = useState<'reddit' | 'social' | 'takeout' | 'sms'>('takeout')
  const [socialHeaders, setSocialHeaders] = useState<string[]>([])
  const [socialSampleRows, setSocialSampleRows] = useState<Array<Record<string, string>>>([])
  const [socialMapping, setSocialMapping] = useState<SocialCsvMapping>({
    textColumn: '',
  })
  const [hasIdentityProfile, setHasIdentityProfile] = useState(false)
  const [voiceProfileData, setVoiceProfileData] = useState<{ 
    trainedAt?: string
    trainingSources?: { redditComments: number; redditPosts: number; smsMessages: number }
  } | null>(null)

  useEffect(() => {
    const off = window.digitalTwin?.onRedditImportProgress((p) => setProgress(p))
    return () => off?.()
  }, [])

  useEffect(() => {
    const off = window.digitalTwin?.onIdentityLearnProgress?.((p) => {
      setLearnProgress(p)
      const msg = typeof p.message === 'string' ? p.message : null
      if (msg) {
        setLearnLog((lines) => {
          const next = [...lines, msg]
          return next.length > 200 ? next.slice(next.length - 200) : next
        })
      }
    })
    return () => off?.()
  }, [])

  useEffect(() => {
    const off = window.digitalTwin?.onVoiceTrainProgress?.((p) => {
      setTrainProgress(p)
      // Check if training was paused (percent -1 or message contains "paused")
      if (p.percent === -1 || (p.message?.toLowerCase().includes('paused') ?? false)) {
        setTrainingPaused(true)
      } else {
        setTrainingPaused(false)
      }
      const msg = typeof p.message === 'string' ? p.message : null
      if (msg) {
        setTrainLog((lines) => {
          const next = [...lines, msg]
          return next.length > 200 ? next.slice(next.length - 200) : next
        })
      }
    })
    return () => off?.()
  }, [])

  useEffect(() => {
    let cancelled = false
    void (async () => {
      try {
        const [latest, voiceProfile, checkpointExists] = await Promise.all([
          window.digitalTwin.loadLatestRedditDataset(),
          window.digitalTwin.loadVoiceProfile(),
          window.digitalTwin.hasVoiceTrainingCheckpoint?.() ?? Promise.resolve(false),
        ])
        if (cancelled) return
        if (latest) {
          setHasDataset(true)
          onImported(latest)
        }
        setHasVoiceProfile(voiceProfile != null)
        setHasCheckpoint(checkpointExists)
        if (voiceProfile && typeof voiceProfile === 'object') {
          const vp = voiceProfile as { trainedAt?: string; trainingSources?: { redditComments: number; redditPosts: number; smsMessages: number } }
          setVoiceProfileData({
            trainedAt: vp.trainedAt,
            trainingSources: vp.trainingSources,
          })
        }
        const identityProfile = await window.digitalTwin.loadIdentityProfile()
        if (!cancelled) setHasIdentityProfile(identityProfile != null)
        const counts = await window.digitalTwin.loadIdentitySourceCounts()
        if (!cancelled) {
          const map: Record<string, number> = {}
          for (const c of counts) map[c.source] = c.count
          setSourceCounts(map)
        }
      } catch {
        // ignore startup state checks
      }
    })()
    return () => {
      cancelled = true
    }
  }, [onImported])

  async function refreshSourceCounts() {
    try {
      const counts = await window.digitalTwin.loadIdentitySourceCounts()
      const map: Record<string, number> = {}
      for (const c of counts as IdentitySourceCount[]) map[c.source] = c.count
      setSourceCounts(map)
    } catch {
      // ignore
    }
  }

  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const _progressText = useMemo(() => {
    if (!progress) return null
    const msg = progress.message ? ` — ${progress.message}` : ''
    return `${formatPercent(progress.percent)}${msg}`
  }, [progress])

  async function chooseFolder() {
    setError(null)
    const selected = await window.digitalTwin.selectRedditExportFolder()
    setFolderPath(selected)
  }

  async function runTraining(resume = false) {
    setError(null)
    setTraining(true)
    setTrainingPaused(false)
    setTrainProgress({ stage: 'training', percent: resume ? -1 : 0, message: resume ? 'Resuming from checkpoint…' : 'Starting…' })
    setTrainLog([])
    try {
      await window.digitalTwin.trainVoiceProfile(resume)
      setHasVoiceProfile(true)
      setHasCheckpoint(false)
      // Reload voice profile to get training metadata
      const vp = await window.digitalTwin.loadVoiceProfile()
      if (vp && typeof vp === 'object') {
        const vpData = vp as { trainedAt?: string; trainingSources?: { redditComments: number; redditPosts: number; smsMessages: number } }
        setVoiceProfileData({
          trainedAt: vpData.trainedAt,
          trainingSources: vpData.trainingSources,
        })
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Training failed')
      // Check if there's still a checkpoint (meaning it was saved)
      const checkpointExists = await window.digitalTwin.hasVoiceTrainingCheckpoint?.() ?? false
      setHasCheckpoint(checkpointExists)
    } finally {
      setTraining(false)
    }
  }

  async function pauseTraining() {
    try {
      await window.digitalTwin.pauseVoiceTraining?.()
      setTrainingPaused(true)
    } catch {
      // ignore
    }
  }

  async function resumeTraining() {
    try {
      await window.digitalTwin.resumeVoiceTraining?.()
      setTrainingPaused(false)
    } catch {
      // ignore
    }
  }

  async function abortTraining() {
    try {
      await window.digitalTwin.abortVoiceTraining?.()
      setTraining(false)
      setTrainingPaused(false)
    } catch {
      // ignore
    }
  }

  async function runIdentityLearning() {
    setError(null)
    setLearnBusy(true)
    setLearnProgress({ stage: 'analyzing', percent: 0, message: 'Starting…' })
    setLearnLog([])
    try {
      await window.digitalTwin.learnIdentityProfile()
      setHasIdentityProfile(true)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Identity learning failed')
    } finally {
      setLearnBusy(false)
    }
  }

  async function runImport() {
    if (!folderPath) return
    setBusy(true)
    setError(null)
    try {
      const dataset = await window.digitalTwin.importRedditExportFromFolder(folderPath)
      setHasDataset(true)
      onImported(dataset)
      if (!hasVoiceProfile) {
        await runTraining()
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Import failed')
    } finally {
      setBusy(false)
    }
  }

  async function chooseSocialCsvFile() {
    setError(null)
    const selected = await window.digitalTwin.selectSocialCsvFile()
    setSocialCsvFilePath(selected)
    setSocialHeaders([])
    setSocialSampleRows([])
    setSocialMapping({ textColumn: '' })
    if (!selected) return
    try {
      const preview = await window.digitalTwin.previewSocialCsvFile(selected)
      setSocialHeaders(preview.headers)
      setSocialSampleRows(preview.sampleRows)
      const norm = (s: string) => s.toLowerCase().trim().replace(/[^a-z0-9]+/g, '')
      const headers = preview.headers
      const headerNorm = new Map<string, string>()
      for (const h of headers) headerNorm.set(h, norm(h))
      const sampleRows = preview.sampleRows

      const valuesFor = (header: string) => sampleRows.map((r) => (r?.[header] ?? '').toString())
      const nonEmptyValuesFor = (header: string) => valuesFor(header).map((v) => v.trim()).filter(Boolean)

      const parseDateScore = (header: string) => {
        const vals = nonEmptyValuesFor(header)
        if (vals.length === 0) return 0
        let ok = 0
        for (const v of vals) {
          const d = new Date(v)
          if (Number.isFinite(d.getTime())) ok++
        }
        return ok / vals.length
      }

      const avgLenScore = (header: string) => {
        const vals = nonEmptyValuesFor(header)
        if (vals.length === 0) return 0
        const total = vals.reduce((acc, v) => acc + v.length, 0)
        return total / vals.length
      }

      const isMostlyNumeric = (header: string) => {
        const vals = nonEmptyValuesFor(header)
        if (vals.length === 0) return false
        let ok = 0
        for (const v of vals) {
          const t = v.replace(/\s+/g, '')
          if (t && /^[0-9]+$/.test(t)) ok++
        }
        return ok / vals.length >= 0.7
      }

      const hasUrlLike = (header: string) => {
        const vals = nonEmptyValuesFor(header)
        if (vals.length === 0) return false
        return vals.some((v) => /^https?:\/\//i.test(v) || /^www\./i.test(v))
      }

      const bestHeaderBy = (scoreFn: (h: string) => number, allow: (h: string) => boolean = () => true) => {
        let best = ''
        let bestScore = -Infinity
        for (const h of headers) {
          if (!allow(h)) continue
          const score = scoreFn(h)
          if (score > bestScore) {
            bestScore = score
            best = h
          }
        }
        return best
      }

      const pickByHeaderHints = (hints: string[]) => {
        const hintNorms = hints.map(norm)
        const scored = headers
          .map((h) => {
            const hn = headerNorm.get(h) ?? ''
            let score = 0
            for (const k of hintNorms) {
              if (!k) continue
              if (hn === k) score += 6
              if (hn.includes(k)) score += 4
              if (k.includes(hn)) score += 1
            }
            return { h, score }
          })
          .sort((a, b) => b.score - a.score)
        return scored[0]?.score ? scored[0].h : ''
      }

      const textHint = pickByHeaderHints(['text', 'message', 'body', 'content', 'caption', 'post', 'comment', 'title', 'msg'])
      const dateHint = pickByHeaderHints(['created_at', 'createdat', 'timestamp', 'time', 'date', 'sent_at', 'sentat', 'datetime'])
      const authorHint = pickByHeaderHints(['author', 'user', 'from', 'sender', 'username', 'handle', 'name'])
      const recipientHint = pickByHeaderHints(['to', 'recipient', 'target', 'receiver', 'thread', 'contact'])
      const channelHint = pickByHeaderHints(['platform', 'source', 'channel', 'app', 'subreddit', 'service'])
      const idHint = pickByHeaderHints(['id', 'message_id', 'msg_id', 'post_id', 'comment_id', 'uuid', 'guid'])

      const textColumn =
        textHint ||
        bestHeaderBy(
          (h) => {
            const avg = avgLenScore(h)
            const dateScore = parseDateScore(h)
            const bad = (isMostlyNumeric(h) ? 25 : 0) + (dateScore >= 0.7 ? 25 : 0) + (hasUrlLike(h) ? 10 : 0)
            return avg - bad
          },
          (h) => nonEmptyValuesFor(h).length > 0,
        )

      const dateColumn =
        dateHint ||
        bestHeaderBy(
          (h) => {
            const s = parseDateScore(h)
            const hn = headerNorm.get(h) ?? ''
            const headerBonus = /date|time|timestamp|created|sent/.test(hn) ? 0.25 : 0
            return s + headerBonus
          },
          (h) => nonEmptyValuesFor(h).length > 0,
        )

      const idColumn = idHint || bestHeaderBy((h) => (isMostlyNumeric(h) ? 1 : 0) + (/(^|_)(id|uuid|guid)($|_)/.test(headerNorm.get(h) ?? '') ? 0.5 : 0))

      setSocialMapping({
        textColumn: textColumn || '',
        dateColumn: dateColumn && parseDateScore(dateColumn) >= 0.6 ? dateColumn : undefined,
        authorColumn: authorHint || undefined,
        recipientColumn: recipientHint || undefined,
        channelColumn: channelHint || undefined,
        idColumn: idColumn || undefined,
      })
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to parse CSV preview')
    }
  }

  async function runSocialCsvImport() {
    if (!socialCsvFilePath) return
    if (!socialMapping.textColumn) {
      setError('Please map the CSV text/content column before importing.')
      return
    }
    setPortalBusy('social_csv')
    setError(null)
    try {
      await window.digitalTwin.importSocialCsvWithMapping(socialCsvFilePath, socialMapping)
      await refreshSourceCounts()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Social CSV import failed')
    } finally {
      setPortalBusy(null)
    }
  }

  async function chooseTakeoutFolder() {
    setError(null)
    const selected = await window.digitalTwin.selectGoogleTakeoutFolder()
    setTakeoutFolderPath(selected)
  }

  async function runTakeoutImport() {
    if (!takeoutFolderPath) return
    setPortalBusy('takeout_all')
    setError(null)
    try {
      await window.digitalTwin.importGoogleTakeoutFromFolder(takeoutFolderPath)
      await refreshSourceCounts()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Google Takeout import failed')
    } finally {
      setPortalBusy(null)
    }
  }

  async function chooseIgFolder() {
    setError(null)
    const selected = await window.digitalTwin.selectInstagramFolder()
    setIgFolderPath(selected)
  }

  async function runIgImport() {
    if (!igFolderPath) return
    setPortalBusy('instagram')
    setError(null)
    try {
      await window.digitalTwin.importInstagramAllFromFolder(igFolderPath)
      await refreshSourceCounts()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Instagram import failed')
    } finally {
      setPortalBusy(null)
    }
  }

  async function chooseLLMChatFolder() {
    setError(null)
    const selected = await window.digitalTwin.selectLLMChatFolder()
    setLlmChatFolderPath(selected)
  }

  async function runLLMChatImport() {
    if (!llmChatFolderPath) return
    setPortalBusy('llm_chat')
    setError(null)
    try {
      await window.digitalTwin.importLLMChatFolder(llmChatFolderPath)
      await refreshSourceCounts()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'LLM chat import failed')
    } finally {
      setPortalBusy(null)
    }
  }

  async function chooseDiscordFolder() {
    setError(null)
    const selected = await window.digitalTwin.selectDiscordFolder()
    setDiscordFolderPath(selected)
  }

  async function runDiscordImport() {
    if (!discordFolderPath) return
    setPortalBusy('discord')
    setError(null)
    try {
      await window.digitalTwin.importDiscordFolder(discordFolderPath)
      await refreshSourceCounts()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Discord import failed')
    } finally {
      setPortalBusy(null)
    }
  }

  async function chooseTikTokFolder() {
    setError(null)
    const selected = await window.digitalTwin.selectTikTokFolder()
    setTiktokFolderPath(selected)
  }

  async function runTikTokImport() {
    if (!tiktokFolderPath) return
    setPortalBusy('tiktok')
    setError(null)
    try {
      await window.digitalTwin.importTikTokFolder(tiktokFolderPath)
      await refreshSourceCounts()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'TikTok import failed')
    } finally {
      setPortalBusy(null)
    }
  }

  async function chooseTwitterFolder() {
    setError(null)
    const selected = await window.digitalTwin.selectTwitterFolder()
    setTwitterFolderPath(selected)
  }

  async function runTwitterImport() {
    if (!twitterFolderPath) return
    setPortalBusy('twitter')
    setError(null)
    try {
      await window.digitalTwin.importTwitterFolder(twitterFolderPath)
      await refreshSourceCounts()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Twitter/X import failed')
    } finally {
      setPortalBusy(null)
    }
  }

  async function chooseTelegramFile() {
    setError(null)
    const selected = await window.digitalTwin.selectTelegramFile()
    setTelegramFilePath(selected)
  }

  async function runTelegramImport() {
    if (!telegramFilePath) return
    setPortalBusy('telegram')
    setError(null)
    try {
      await window.digitalTwin.importTelegramFile(telegramFilePath)
      await refreshSourceCounts()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Telegram import failed')
    } finally {
      setPortalBusy(null)
    }
  }

  async function chooseWhatsAppFile() {
    setError(null)
    const selected = await window.digitalTwin.selectWhatsAppFile()
    setWhatsAppFilePath(selected)
  }

  async function chooseWhatsAppJson() {
    setError(null)
    const selected = await window.digitalTwin.selectWhatsAppFile()
    setWhatsAppJsonPath(selected)
  }

  async function runWhatsAppImport() {
    if (!whatsAppFilePath) return
    setPortalBusy('whatsapp')
    setError(null)
    try {
      await window.digitalTwin.importWhatsAppFile(whatsAppFilePath)
      await refreshSourceCounts()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'WhatsApp import failed')
    } finally {
      setPortalBusy(null)
    }
  }

  async function runWhatsAppJsonImport() {
    if (!whatsAppJsonPath) return
    setPortalBusy('whatsapp')
    setError(null)
    try {
      await window.digitalTwin.importWhatsAppJson(whatsAppJsonPath)
      await refreshSourceCounts()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'WhatsApp JSON import failed')
    } finally {
      setPortalBusy(null)
    }
  }

  async function chooseFacebookFolder() {
    setError(null)
    const selected = await window.digitalTwin.selectFacebookFolder()
    setFacebookFolderPath(selected)
  }

  async function runFacebookImport() {
    if (!facebookFolderPath) return
    setPortalBusy('facebook')
    setError(null)
    try {
      await window.digitalTwin.importFacebookFolder(facebookFolderPath)
      await refreshSourceCounts()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Facebook import failed')
    } finally {
      setPortalBusy(null)
    }
  }

  return (
    <div
      className={`mt-5 rounded-lg border border-dashed p-5 text-sm transition-colors ${
        hover
          ? 'border-indigo-400/60 bg-indigo-500/10'
          : 'border-white/15 bg-white/0'
      }`}
      onDragEnter={(e) => {
        e.preventDefault()
        setHover(true)
      }}
      onDragOver={(e) => {
        e.preventDefault()
        setHover(true)
      }}
      onDragLeave={(e) => {
        e.preventDefault()
        setHover(false)
      }}
      onDrop={(e) => {
        e.preventDefault()
        setHover(false)
        const maybePath = (e.dataTransfer.files?.[0] as unknown as { path?: string })?.path
        if (maybePath) setFolderPath(maybePath)
      }}
    >
      <div className="rounded-xl border border-white/10 bg-white/5 p-6">
        <h2 className="text-lg font-semibold text-white">Train Your Digital Twin</h2>
        <p className="mt-2 text-sm text-white/70">
          Import data from the portals below, then train your voice and identity profiles.
        </p>

        {/* Data Assimilation Visualization */}
        {(Object.keys(sourceCounts).length > 0 || voiceProfileData) && (
          <div className="mt-4 rounded-lg border border-white/10 bg-black/20 p-3">
            <div className="text-xs font-medium text-white/80 mb-2">Data Assimilation</div>
            
            {/* Imported Data */}
            <div className="mb-3">
              <div className="text-[10px] text-white/50 uppercase tracking-wide mb-1">Imported to Timeline</div>
              <div className="flex flex-wrap gap-1">
                {Object.entries(sourceCounts).map(([source, count]) => (
                  <span 
                    key={source} 
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-white/10 text-[11px] text-white/80"
                  >
                    <span className="text-white/50">{source.replace('_', ' ')}:</span>
                    <span className="text-white font-medium">{count.toLocaleString()}</span>
                  </span>
                ))}
              </div>
            </div>

            {/* Trained into Voice */}
            {voiceProfileData?.trainingSources && (
              <div>
                <div className="text-[10px] text-white/50 uppercase tracking-wide mb-1">Trained into Voice</div>
                <div className="flex flex-wrap gap-1">
                  {voiceProfileData.trainingSources.redditComments > 0 && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-purple-500/20 text-[11px] text-purple-200">
                      <span className="text-purple-300/70">Reddit comments:</span>
                      <span className="font-medium">{voiceProfileData.trainingSources.redditComments.toLocaleString()}</span>
                    </span>
                  )}
                  {voiceProfileData.trainingSources.redditPosts > 0 && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-purple-500/20 text-[11px] text-purple-200">
                      <span className="text-purple-300/70">Reddit posts:</span>
                      <span className="font-medium">{voiceProfileData.trainingSources.redditPosts.toLocaleString()}</span>
                    </span>
                  )}
                  {voiceProfileData.trainingSources.smsMessages > 0 && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-blue-500/20 text-[11px] text-blue-200">
                      <span className="text-blue-300/70">SMS messages:</span>
                      <span className="font-medium">{voiceProfileData.trainingSources.smsMessages.toLocaleString()}</span>
                    </span>
                  )}
                </div>
                {voiceProfileData.trainingSources.smsMessages === 0 && sourceCounts.sms > 0 && (
                  <div className="mt-2 text-[10px] text-amber-300/80">
                    ⚠️ SMS imported but not trained — rebuild voice profile to include
                  </div>
                )}
              </div>
            )}

            {/* Not trained warning */}
            {!voiceProfileData?.trainingSources && Object.keys(sourceCounts).length > 0 && (
              <div className="text-[10px] text-amber-300/80">
                ⚠️ Data imported but voice not trained — click "Build a copy of me" to assimilate
              </div>
            )}
          </div>
        )}

        
        <div className="mt-6 rounded-xl border border-white/10 bg-black/20 p-4">
          <div className="text-sm font-medium text-white">Build a Copy of Me</div>
          <div className="mt-1 text-xs text-white/60">
            This runs a deep LLM training pass over your imported data (Reddit, SMS, Instagram, LLM chats).
          </div>
          <div className="mt-1 text-xs text-white/50">
            Training uses only high-quality content and saves checkpoints every 10 chunks.
          </div>

          {/* Checkpoint status */}
          {hasCheckpoint && !training && (
            <div className="mt-3 rounded-lg border border-amber-400/20 bg-amber-500/10 p-2 text-xs text-amber-100/90">
              <div className="font-medium text-white mb-1">Incomplete Training Found</div>
              <div>A previous training session was interrupted. You can resume from where it left off.</div>
            </div>
          )}

          <div className="mt-3 flex flex-wrap items-center gap-2">
            {/* Start/Resume button */}
            {!training && (
              <>
                {hasCheckpoint ? (
                  <button
                    className="rounded-lg bg-purple-500/90 px-3 py-2 text-sm font-medium text-white hover:bg-purple-500 transition-colors disabled:opacity-50"
                    onClick={() => runTraining(true)}
                    disabled={busy || !hasDataset}
                  >
                    Resume training
                  </button>
                ) : (
                  <button
                    className="rounded-lg bg-purple-500/90 px-3 py-2 text-sm font-medium text-white hover:bg-purple-500 transition-colors disabled:opacity-50"
                    onClick={() => runTraining(false)}
                    disabled={busy || !hasDataset}
                  >
                    {hasVoiceProfile ? 'Rebuild my copy' : 'Build a copy of me'}
                  </button>
                )}
              </>
            )}

            {/* Pause/Resume/Abort buttons during training */}
            {training && (
              <>
                {trainingPaused ? (
                  <button
                    className="rounded-lg bg-emerald-500/90 px-3 py-2 text-sm font-medium text-white hover:bg-emerald-500 transition-colors"
                    onClick={resumeTraining}
                  >
                    Resume
                  </button>
                ) : (
                  <button
                    className="rounded-lg bg-amber-500/90 px-3 py-2 text-sm font-medium text-white hover:bg-amber-500 transition-colors"
                    onClick={pauseTraining}
                  >
                    Pause
                  </button>
                )}
                <button
                  className="rounded-lg bg-red-500/90 px-3 py-2 text-sm font-medium text-white hover:bg-red-500 transition-colors"
                  onClick={abortTraining}
                >
                  Abort
                </button>
              </>
            )}

            {trainProgress?.message && <div className="text-xs text-white/60 truncate max-w-xs">{trainProgress.message}</div>}
          </div>

          <div className="mt-3 text-xs text-white/50">
            Prioritizes high-engagement content and substantive posts for quality.
          </div>

          {trainProgress && (
            <div className="mt-3">
              <div className="flex items-center justify-between text-xs text-white/70">
                <span>
                  Training: {formatPercent(Math.max(0, trainProgress.percent))}
                  {trainProgress.message ? ` — ${trainProgress.message}` : ''}
                </span>
                {trainingPaused && <span className="text-amber-400">(Paused)</span>}
              </div>
              <div className="mt-2 h-2 w-full overflow-hidden rounded bg-white/10">
                <div
                  className={`h-full transition-[width] duration-300 ${trainingPaused ? 'bg-amber-500/80' : 'bg-purple-500/80'}`}
                  style={{ width: `${Math.max(0, Math.min(100, trainProgress?.percent ?? 0))}%` }}
                />
              </div>
            </div>
          )}

          {trainLog.length > 0 && (
            <div className="mt-3 max-h-40 overflow-auto rounded-lg border border-white/10 bg-black/30 p-2 text-[11px] text-white/70">
              {trainLog.map((line, idx) => (
                <div key={idx} className="whitespace-pre-wrap">{line}</div>
              ))}
            </div>
          )}
        </div>

        <div className="mt-6 rounded-xl border border-white/10 bg-black/20 p-4">
          <div className="text-sm font-medium text-white">Learn Who I Am</div>
          <div className="mt-1 text-xs text-white/60">
            Runs a separate deep identity analysis over your upvotes, likes, comments, and connected portal history.
          </div>
          <div className="mt-1 text-xs text-white/50">
            This can take a really long time depending on your data size.
          </div>

          <div className="mt-3 flex items-center gap-2">
            <button
              className="rounded-lg bg-emerald-500/90 px-3 py-2 text-sm font-medium text-white hover:bg-emerald-500 transition-colors disabled:opacity-50"
              onClick={runIdentityLearning}
              disabled={learnBusy || busy || training || (!hasDataset && Object.keys(sourceCounts).length === 0)}
            >
              {learnBusy ? 'Learning…' : hasIdentityProfile ? 'Re-learn who I am' : 'Learn Who I Am'}
            </button>
            {learnProgress?.message && <div className="text-xs text-white/60 truncate">{learnProgress.message}</div>}
          </div>

          {learnProgress && (
            <div className="mt-3">
              <div className="text-xs text-white/70">
                Learning: {formatPercent(learnProgress.percent)}
                {learnProgress.message ? ` — ${learnProgress.message}` : ''}
              </div>
              <div className="mt-2 h-2 w-full overflow-hidden rounded bg-white/10">
                <div
                  className="h-full bg-emerald-500/80 transition-[width] duration-300"
                  style={{ width: `${Math.max(0, Math.min(100, learnProgress?.percent ?? 0))}%` }}
                />
              </div>
            </div>
          )}

          {learnLog.length > 0 && (
            <div className="mt-3 max-h-40 overflow-auto rounded-lg border border-white/10 bg-black/30 p-2 text-[11px] text-white/70">
              {learnLog.map((line, idx) => (
                <div key={idx} className="whitespace-pre-wrap">{line}</div>
              ))}
            </div>
          )}
        </div>

        <div className="mt-6 rounded-xl border border-white/10 bg-black/20 p-4">
          <div className="text-sm font-medium text-white">Import Assistant</div>
          <div className="mt-1 text-xs text-white/60">
            Follow these steps exactly while importing.
          </div>

          <div className="mt-3 flex flex-wrap gap-2">
            <button
              className={`rounded-lg px-2 py-1 text-xs transition-colors ${guide === 'reddit' ? 'bg-indigo-500/90 text-white' : 'bg-white/10 text-white/80 hover:bg-white/15'}`}
              onClick={() => setGuide('reddit')}
            >
              Reddit
            </button>
            <button
              className={`rounded-lg px-2 py-1 text-xs transition-colors ${guide === 'social' ? 'bg-indigo-500/90 text-white' : 'bg-white/10 text-white/80 hover:bg-white/15'}`}
              onClick={() => setGuide('social')}
            >
              Social CSV
            </button>
            <button
              className={`rounded-lg px-2 py-1 text-xs transition-colors ${guide === 'takeout' ? 'bg-indigo-500/90 text-white' : 'bg-white/10 text-white/80 hover:bg-white/15'}`}
              onClick={() => setGuide('takeout')}
            >
              Takeout Portals
            </button>
            <button
              className={`rounded-lg px-2 py-1 text-xs transition-colors ${guide === 'sms' ? 'bg-indigo-500/90 text-white' : 'bg-white/10 text-white/80 hover:bg-white/15'}`}
              onClick={() => setGuide('sms')}
            >
              SMS/iMessage
            </button>
          </div>

          <div className="mt-3 rounded-lg border border-white/10 bg-black/30 p-3 text-xs text-white/75">
            {guide === 'reddit' && (
              <div className="space-y-1">
                <div>1. Export your Reddit data from Reddit account settings.</div>
                <div>2. Unzip it locally.</div>
                <div>3. Click <span className="text-white">Choose folder</span> in the Reddit section.</div>
                <div>4. Select the unzipped export folder.</div>
                <div>5. Click <span className="text-white">Import</span>.</div>
                <div>6. Click <span className="text-white">Build a copy of me</span> after import finishes.</div>
              </div>
            )}
            {guide === 'social' && (
              <div className="space-y-1">
                <div>1. Export your social platform data and unzip if needed.</div>
                <div>2. Find a CSV with a text column like: <span className="text-white">text/message/body/content/caption</span>.</div>
                <div>3. Optional columns: <span className="text-white">created_at, author, id, platform</span>.</div>
                <div>4. In Data Portals, click <span className="text-white">Choose CSV</span>.</div>
                <div>5. Click <span className="text-white">Import Social CSV</span>.</div>
                <div>6. Confirm imported record count increased.</div>
              </div>
            )}
            {guide === 'sms' && (
              <div className="space-y-1">
                <div>SMS/iMessage importer is next.</div>
                <div>For now, export to CSV/JSON from your backup tool, then import via <span className="text-white">Social CSV</span> if possible.</div>
                <div>Recommended fields: message text, timestamp, sender, recipient/thread.</div>
              </div>
            )}
            {guide === 'takeout' && (
              <div className="space-y-1">
                <div>1. Go to <span className="text-white">takeout.google.com</span> and export Chrome, Discover, Google Voice, and YouTube/YouTube Music.</div>
                <div>2. Download and unzip the archive locally (if split into multiple zips, unzip all into one parent folder).</div>
                <div>3. In Data Portals, click <span className="text-white">Choose Takeout folder</span>.</div>
                <div>4. Select the unzipped Takeout root folder.</div>
                <div>5. Click <span className="text-white">Import Takeout (All)</span> once.</div>
              </div>
            )}
          </div>
        </div>

        <div className="mt-6 rounded-xl border border-white/10 bg-black/20 p-4">
          <div className="text-sm font-medium text-white">Data Portals</div>
          <div className="mt-1 text-xs text-white/60">
            Import additional personal data sources into your local timeline.
          </div>

          <div className="mt-4 grid gap-3 md:grid-cols-2">
            {/* Reddit Export */}
            <div className="rounded-lg border border-white/10 bg-black/30 p-3">
              <div className="flex items-center gap-2">
                <img src="./images/redditlogo.jpg" alt="" className="h-6 w-6 rounded object-cover" />
                <div className="text-sm text-white">Reddit Export</div>
                {hasDataset && (
                  <span className="text-emerald-400 text-sm">✓</span>
                )}
              </div>
              <div className="mt-1 text-xs text-white/50">
                Imported records: {sourceCounts.reddit ?? 0}
              </div>
              <div className="mt-1 text-xs text-white/40">
                Comments, posts, saved, upvoted
              </div>
              <div className="mt-3 flex flex-col gap-2">
                <button
                  className="rounded-lg bg-white/10 px-3 py-2 text-sm text-white hover:bg-white/15 transition-colors"
                  onClick={chooseFolder}
                  disabled={busy || portalBusy != null}
                >
                  Choose Reddit folder
                </button>
                <button
                  className="rounded-lg bg-orange-500/90 px-3 py-2 text-sm font-medium text-white hover:bg-orange-500 transition-colors disabled:opacity-50"
                  onClick={runImport}
                  disabled={busy || !folderPath || portalBusy != null}
                >
                  {busy ? 'Importing…' : 'Import Reddit'}
                </button>
              </div>
            </div>

            <div className="rounded-lg border border-white/10 bg-black/30 p-3">
              <div className="flex items-center gap-2">
                <img src="./images/Google.jpg" alt="" className="h-6 w-6 rounded object-cover" />
                <div className="text-sm text-white">Google Takeout (All-in-one)</div>
                {((sourceCounts.gmail ?? 0) + (sourceCounts.chrome ?? 0) + (sourceCounts.discover ?? 0) + (sourceCounts.google_voice ?? 0) + (sourceCounts.youtube ?? 0) + (sourceCounts.sms ?? 0)) > 0 && (
                  <span className="text-emerald-400 text-sm">✓</span>
                )}
              </div>
              <div className="mt-1 text-xs text-white/50">
                Gmail · Chrome · Discover · Voice · YouTube
              </div>
              <div className="mt-1 text-xs text-white/40">
                Select your Google Takeout folder
              </div>
              <div className="mt-3 flex flex-col gap-2">
                <button
                  className="rounded-lg bg-white/10 px-3 py-2 text-sm text-white hover:bg-white/15 transition-colors"
                  onClick={chooseTakeoutFolder}
                  disabled={portalBusy != null}
                >
                  Choose Takeout folder
                </button>
                <button
                  className="rounded-lg bg-blue-500/90 px-3 py-2 text-sm font-medium text-white hover:bg-blue-500 transition-colors disabled:opacity-50"
                  onClick={runTakeoutImport}
                  disabled={!takeoutFolderPath || portalBusy != null}
                >
                  {portalBusy === 'takeout_all' ? 'Importing…' : 'Import Takeout'}
                </button>
              </div>
            </div>

            <div className="rounded-lg border border-white/10 bg-black/30 p-3">
              <div className="flex items-center gap-2">
                <img src="./images/instagram.jpg" alt="" className="h-6 w-6 rounded object-cover" />
                <div className="text-sm text-white">Instagram (Messages + Comments)</div>
                {(sourceCounts.instagram ?? 0) > 0 && (
                  <span className="text-emerald-400 text-sm">✓</span>
                )}
              </div>
              <div className="mt-1 text-xs text-white/50">
                Imported records: {sourceCounts.instagram ?? 0}
              </div>
              <div className="mt-1 text-xs text-white/40">
                Select your_instagram_activity folder
              </div>
              <div className="mt-3 flex flex-col gap-2">
                <button
                  className="rounded-lg bg-white/10 px-3 py-2 text-sm text-white hover:bg-white/15 transition-colors"
                  onClick={chooseIgFolder}
                  disabled={portalBusy != null}
                >
                  Choose Instagram folder
                </button>
                <button
                  className="rounded-lg bg-pink-500/90 px-3 py-2 text-sm font-medium text-white hover:bg-pink-500 transition-colors disabled:opacity-50"
                  onClick={runIgImport}
                  disabled={!igFolderPath || portalBusy != null}
                >
                  {portalBusy === 'instagram' ? 'Importing…' : 'Import Instagram'}
                </button>
              </div>
            </div>

            <div className="rounded-lg border border-white/10 bg-black/30 p-3">
              <div className="flex items-center gap-2">
                <img src="./images/Diskcord.jpg" alt="" className="h-6 w-6 rounded object-cover" />
                <div className="text-sm text-white">Discord (Official Export)</div>
                {(sourceCounts.discord ?? 0) > 0 && (
                  <span className="text-emerald-400 text-sm">✓</span>
                )}
              </div>
              <div className="mt-1 text-xs text-white/50">
                Imported records: {sourceCounts.discord ?? 0}
              </div>
              <div className="mt-1 text-xs text-white/40">
                Unzip Discord "Request all my data" export
              </div>
              <div className="mt-3 flex flex-col gap-2">
                <button
                  className="rounded-lg bg-white/10 px-3 py-2 text-sm text-white hover:bg-white/15 transition-colors"
                  onClick={chooseDiscordFolder}
                  disabled={portalBusy != null}
                >
                  Choose Discord folder
                </button>
                <button
                  className="rounded-lg bg-sky-500/90 px-3 py-2 text-sm font-medium text-white hover:bg-sky-500 transition-colors disabled:opacity-50"
                  onClick={runDiscordImport}
                  disabled={!discordFolderPath || portalBusy != null}
                >
                  {portalBusy === 'discord' ? 'Importing…' : 'Import Discord'}
                </button>
              </div>
            </div>

            <div className="rounded-lg border border-white/10 bg-black/30 p-3">
              <div className="flex items-center gap-2">
                <img src="./images/TikTOk.jpg" alt="" className="h-6 w-6 rounded object-cover" />
                <div className="text-sm text-white">TikTok (Official Export)</div>
                {(sourceCounts.tiktok ?? 0) > 0 && (
                  <span className="text-emerald-400 text-sm">✓</span>
                )}
              </div>
              <div className="mt-1 text-xs text-white/50">Imported records: {sourceCounts.tiktok ?? 0}</div>
              <div className="mt-1 text-xs text-white/40">Unzip TikTok export, then select the folder</div>
              <div className="mt-3 flex flex-col gap-2">
                <button
                  className="rounded-lg bg-white/10 px-3 py-2 text-sm text-white hover:bg-white/15 transition-colors"
                  onClick={chooseTikTokFolder}
                  disabled={portalBusy != null}
                >
                  Choose TikTok folder
                </button>
                <button
                  className="rounded-lg bg-sky-500/90 px-3 py-2 text-sm font-medium text-white hover:bg-sky-500 transition-colors disabled:opacity-50"
                  onClick={runTikTokImport}
                  disabled={!tiktokFolderPath || portalBusy != null}
                >
                  {portalBusy === 'tiktok' ? 'Importing…' : 'Import TikTok'}
                </button>
              </div>
            </div>

            <div className="rounded-lg border border-white/10 bg-black/30 p-3">
              <div className="flex items-center gap-2">
                <img src="./images/Twitter_X.jpg" alt="" className="h-6 w-6 rounded object-cover" />
                <div className="text-sm text-white">Twitter/X (Archive)</div>
                {(sourceCounts.twitter ?? 0) > 0 && (
                  <span className="text-emerald-400 text-sm">✓</span>
                )}
              </div>
              <div className="mt-1 text-xs text-white/50">Imported records: {sourceCounts.twitter ?? 0}</div>
              <div className="mt-1 text-xs text-white/40">Unzip X archive, then select the folder</div>
              <div className="mt-3 flex flex-col gap-2">
                <button
                  className="rounded-lg bg-white/10 px-3 py-2 text-sm text-white hover:bg-white/15 transition-colors"
                  onClick={chooseTwitterFolder}
                  disabled={portalBusy != null}
                >
                  Choose Twitter/X folder
                </button>
                <button
                  className="rounded-lg bg-sky-500/90 px-3 py-2 text-sm font-medium text-white hover:bg-sky-500 transition-colors disabled:opacity-50"
                  onClick={runTwitterImport}
                  disabled={!twitterFolderPath || portalBusy != null}
                >
                  {portalBusy === 'twitter' ? 'Importing…' : 'Import Twitter/X'}
                </button>
              </div>
            </div>

            <div className="rounded-lg border border-white/10 bg-black/30 p-3">
              <div className="flex items-center gap-2">
                <img src="./images/Telegram.jpg" alt="" className="h-6 w-6 rounded object-cover" />
                <div className="text-sm text-white">Telegram (JSON Export)</div>
                {(sourceCounts.telegram ?? 0) > 0 && (
                  <span className="text-emerald-400 text-sm">✓</span>
                )}
              </div>
              <div className="mt-1 text-xs text-white/50">Imported records: {sourceCounts.telegram ?? 0}</div>
              <div className="mt-1 text-xs text-white/40">Select the exported JSON file</div>
              <div className="mt-3 flex flex-col gap-2">
                <button
                  className="rounded-lg bg-white/10 px-3 py-2 text-sm text-white hover:bg-white/15 transition-colors"
                  onClick={chooseTelegramFile}
                  disabled={portalBusy != null}
                >
                  Choose Telegram JSON
                </button>
                <button
                  className="rounded-lg bg-sky-500/90 px-3 py-2 text-sm font-medium text-white hover:bg-sky-500 transition-colors disabled:opacity-50"
                  onClick={runTelegramImport}
                  disabled={!telegramFilePath || portalBusy != null}
                >
                  {portalBusy === 'telegram' ? 'Importing…' : 'Import Telegram'}
                </button>
              </div>
            </div>

            <div className="rounded-lg border border-white/10 bg-black/30 p-3">
              <div className="flex items-center gap-2">
                <img src="./images/WhatsApp.jpg" alt="" className="h-6 w-6 rounded object-cover" />
                <div className="text-sm text-white">WhatsApp (.txt Export)</div>
                {(sourceCounts.whatsapp ?? 0) > 0 && (
                  <span className="text-emerald-400 text-sm">✓</span>
                )}
              </div>
              <div className="mt-1 text-xs text-white/50">Imported records: {sourceCounts.whatsapp ?? 0}</div>
              <div className="mt-1 text-xs text-white/40">Select the exported chat text file</div>
              <div className="mt-3 flex flex-col gap-2">
                <button
                  className="rounded-lg bg-white/10 px-3 py-2 text-sm text-white hover:bg-white/15 transition-colors"
                  onClick={chooseWhatsAppFile}
                  disabled={portalBusy != null}
                >
                  Choose WhatsApp .txt
                </button>
                <button
                  className="rounded-lg bg-sky-500/90 px-3 py-2 text-sm font-medium text-white hover:bg-sky-500 transition-colors disabled:opacity-50"
                  onClick={runWhatsAppImport}
                  disabled={!whatsAppFilePath || portalBusy != null}
                >
                  {portalBusy === 'whatsapp' ? 'Importing…' : 'Import WhatsApp'}
                </button>
              </div>
            </div>

            <div className="rounded-lg border border-white/10 bg-black/30 p-3">
              <div className="flex items-center gap-2">
                <img src="./images/WhatsApp.jpg" alt="" className="h-6 w-6 rounded object-cover" />
                <div className="text-sm text-white">WhatsApp Web (Extension)</div>
                {(sourceCounts.whatsapp ?? 0) > 0 && (
                  <span className="text-emerald-400 text-sm">✓</span>
                )}
              </div>
              <div className="mt-1 text-xs text-white/50">Imported records: {sourceCounts.whatsapp ?? 0}</div>
              <div className="mt-1 text-xs text-white/40">Use Chrome extension for easy export</div>
              <div className="mt-3 flex flex-col gap-2">
                <button
                  className="rounded-lg bg-white/10 px-3 py-2 text-sm text-white hover:bg-white/15 transition-colors"
                  onClick={chooseWhatsAppJson}
                  disabled={portalBusy != null}
                >
                  Choose WhatsApp .json
                </button>
                <button
                  className="rounded-lg bg-green-500/90 px-3 py-2 text-sm font-medium text-white hover:bg-green-500 transition-colors disabled:opacity-50"
                  onClick={runWhatsAppJsonImport}
                  disabled={!whatsAppJsonPath || portalBusy != null}
                >
                  {portalBusy === 'whatsapp' ? 'Importing…' : 'Import WhatsApp Web'}
                </button>
              </div>
            </div>

            {/* Facebook */}
            <div className="rounded-lg border border-white/10 bg-black/30 p-3">
              <div className="flex items-center gap-2">
                <div className="h-6 w-6 rounded bg-blue-600 flex items-center justify-center text-white text-xs font-bold">f</div>
                <div className="text-sm text-white">Facebook</div>
                {(sourceCounts.facebook ?? 0) > 0 && (
                  <span className="text-emerald-400 text-sm">✓</span>
                )}
              </div>
              <div className="mt-1 text-xs text-white/50">Imported records: {sourceCounts.facebook ?? 0}</div>
              <div className="mt-1 text-xs text-white/40">Messages and posts from your Facebook data export</div>
              <div className="mt-3 flex flex-col gap-2">
                <button
                  className="rounded-lg bg-white/10 px-3 py-2 text-sm text-white hover:bg-white/15 transition-colors"
                  onClick={chooseFacebookFolder}
                  disabled={portalBusy != null}
                >
                  Choose Facebook export folder
                </button>
                <button
                  className="rounded-lg bg-blue-500/90 px-3 py-2 text-sm font-medium text-white hover:bg-blue-500 transition-colors disabled:opacity-50"
                  onClick={runFacebookImport}
                  disabled={!facebookFolderPath || portalBusy != null}
                >
                  {portalBusy === 'facebook' ? 'Importing…' : 'Import Facebook'}
                </button>
              </div>
            </div>

            <div className="rounded-lg border border-white/10 bg-black/30 p-3">
              <div className="flex items-center gap-2">
                <img src="./images/LLM.jpg" alt="" className="h-6 w-6 rounded object-cover" />
                <div className="text-sm text-white">LLM Chats (ChatGPT, Claude, etc.)</div>
                {(sourceCounts.llm_chat ?? 0) > 0 && (
                  <span className="text-emerald-400 text-sm">✓</span>
                )}
              </div>
              <div className="mt-1 text-xs text-white/50">
                Imported records: {sourceCounts.llm_chat ?? 0}
              </div>
              <div className="mt-1 text-xs text-white/40">
                Your prompts from ChatGPT, Claude, and other LLM conversations
              </div>
              <div className="mt-3 flex flex-col gap-2">
                <button
                  className="rounded-lg bg-white/10 px-3 py-2 text-sm text-white hover:bg-white/15 transition-colors"
                  onClick={chooseLLMChatFolder}
                  disabled={portalBusy != null}
                >
                  Choose LLM Export folder
                </button>
                <button
                  className="rounded-lg bg-violet-500/90 px-3 py-2 text-sm font-medium text-white hover:bg-violet-500 transition-colors disabled:opacity-50"
                  onClick={runLLMChatImport}
                  disabled={!llmChatFolderPath || portalBusy != null}
                >
                  {portalBusy === 'llm_chat' ? 'Importing…' : 'Import LLM Chats'}
                </button>
              </div>
            </div>

            {/* Custom CSV */}
            <div className="rounded-lg border border-white/10 bg-black/30 p-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <img src="./images/CSV.jpg" alt="" className="h-6 w-6 rounded object-cover" />
                  <div className="text-sm text-white">Custom CSV (Advanced)</div>
                  {(sourceCounts.social_csv ?? 0) > 0 && (
                    <span className="text-emerald-400 text-sm">✓</span>
                  )}
                </div>
                <button
                  className="rounded bg-white/10 px-2 py-1 text-xs text-white/80 hover:bg-white/15 transition-colors"
                  onClick={() => setShowAdvancedCsv((v) => !v)}
                  disabled={portalBusy != null}
                >
                  {showAdvancedCsv ? 'Hide' : 'Show'}
                </button>
              </div>
              <div className="mt-1 text-xs text-white/50">Imported records: {sourceCounts.social_csv ?? 0}</div>
              <div className="mt-1 text-xs text-white/40">
                Use this only if a platform export doesn't match a dedicated importer.
              </div>

              {showAdvancedCsv && (
                <>
                  <div className="mt-3 flex flex-col gap-2">
                    <button
                      className="rounded-lg bg-white/10 px-3 py-2 text-sm text-white hover:bg-white/15 transition-colors"
                      onClick={chooseSocialCsvFile}
                      disabled={portalBusy != null}
                    >
                      Choose CSV
                    </button>
                    <button
                      className="rounded-lg bg-blue-500/90 px-3 py-2 text-sm font-medium text-white hover:bg-blue-500 transition-colors disabled:opacity-50"
                      onClick={runSocialCsvImport}
                      disabled={!socialCsvFilePath || portalBusy != null || !socialMapping.textColumn}
                    >
                      {portalBusy === 'social_csv' ? 'Importing…' : 'Import CSV'}
                    </button>
                  </div>

                  {socialHeaders.length > 0 && (
                    <div className="mt-3 rounded border border-white/10 bg-black/20 p-2">
                      <div className="text-xs text-white/60">CSV Column Mapper</div>
                      <div className="mt-2 grid gap-2">
                        {[
                          ['textColumn', 'Text/Content (Required)'],
                          ['dateColumn', 'Date/Time'],
                          ['authorColumn', 'Author/Sender'],
                          ['recipientColumn', 'Recipient/Target'],
                          ['channelColumn', 'Channel/Platform'],
                          ['idColumn', 'External ID'],
                        ].map(([key, label]) => (
                          <label key={key} className="grid grid-cols-[150px_1fr] items-center gap-2 text-xs text-white/70">
                            <span>{label}</span>
                            <select
                              className="rounded border border-white/10 bg-black/40 px-2 py-1 text-xs text-white"
                              value={(socialMapping as Record<string, string | undefined>)[key] ?? ''}
                              onChange={(e) =>
                                setSocialMapping((prev) => ({
                                  ...prev,
                                  [key]: e.target.value || undefined,
                                  ...(key === 'textColumn' && !e.target.value ? { textColumn: '' } : {}),
                                }))
                              }
                            >
                              <option value="">(none)</option>
                              {socialHeaders.map((h) => (
                                <option key={h} value={h}>
                                  {h}
                                </option>
                              ))}
                            </select>
                          </label>
                        ))}
                      </div>
                      {socialSampleRows.length > 0 && (
                        <div className="mt-3 overflow-auto rounded border border-white/10">
                          <table className="min-w-full text-[11px]">
                            <thead className="bg-white/5 text-white/60">
                              <tr>
                                {socialHeaders.slice(0, 6).map((h) => (
                                  <th key={h} className="px-2 py-1 text-left font-medium">
                                    {h}
                                  </th>
                                ))}
                              </tr>
                            </thead>
                            <tbody>
                              {socialSampleRows.map((row, idx) => (
                                <tr key={idx} className="border-t border-white/10 text-white/70">
                                  {socialHeaders.slice(0, 6).map((h) => (
                                    <td key={h} className="max-w-[180px] truncate px-2 py-1">
                                      {row[h] ?? ''}
                                    </td>
                                  ))}
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
