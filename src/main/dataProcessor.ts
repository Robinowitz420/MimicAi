import * as path from 'node:path'
import { writeFile } from 'node:fs/promises'
import { app } from 'electron'
import { parseRedditExportFolder } from '../utils/redditParser.js'
import type { RedditDataset, RedditImportProgress } from '../types/reddit.types.js'
import type { IdentityEvent } from '../types/identity.types.js'
import { upsertIdentityEvents } from './identityStore.js'

function redditDatasetToIdentityEvents(dataset: RedditDataset): IdentityEvent[] {
  const events: IdentityEvent[] = []

  // Convert comments
  for (const c of dataset.comments) {
    events.push({
      source: 'reddit',
      kind: 'comment',
      text: c.body,
      createdAt: c.createdAt,
      channel: c.subreddit ? `r/${c.subreddit}` : null,
      externalId: c.id,
      metadata: {
        subreddit: c.subreddit,
        permalink: c.permalink,
        score: c.score,
      },
    })
  }

  // Convert posts
  for (const p of dataset.posts) {
    const text = p.body ? `${p.title}\n\n${p.body}` : p.title
    events.push({
      source: 'reddit',
      kind: 'post',
      text,
      createdAt: p.createdAt,
      channel: p.subreddit ? `r/${p.subreddit}` : null,
      externalId: p.id,
      metadata: {
        subreddit: p.subreddit,
        permalink: p.permalink,
        title: p.title,
        score: p.score,
      },
    })
  }

  return events
}

export async function importRedditExportFromFolder(
  folderPath: string,
  onProgress?: (p: RedditImportProgress) => void,
): Promise<RedditDataset> {
  onProgress?.({ stage: 'reading', percent: 5 })

  const dataset = await parseRedditExportFolder(folderPath, (p) => {
    onProgress?.(p)
  })

  onProgress?.({ stage: 'writing', percent: 95 })

  const outPath = path.join(app.getPath('userData'), 'reddit.normalized.json')
  await writeFile(outPath, JSON.stringify(dataset, null, 2), 'utf8')

  onProgress?.({ stage: 'done', percent: 100, outputPath: outPath })

  return dataset
}

export async function importRedditToIdentity(
  folderPath: string,
  onProgress?: (p: RedditImportProgress) => void,
): Promise<{ imported: number; totalAfterImport: number; dataset: RedditDataset }> {
  onProgress?.({ stage: 'reading', percent: 5 })

  const dataset = await parseRedditExportFolder(folderPath, (p) => {
    onProgress?.(p)
  })

  onProgress?.({ stage: 'writing', percent: 80 })

  // Save the normalized dataset for training purposes
  const outPath = path.join(app.getPath('userData'), 'reddit.normalized.json')
  await writeFile(outPath, JSON.stringify(dataset, null, 2), 'utf8')

  // Convert to IdentityEvents and store in timeline
  const events = redditDatasetToIdentityEvents(dataset)
  const merged = await upsertIdentityEvents(events)

  onProgress?.({ stage: 'done', percent: 100, outputPath: outPath })

  return {
    imported: merged.imported,
    totalAfterImport: merged.totalAfterImport,
    dataset,
  }
}
