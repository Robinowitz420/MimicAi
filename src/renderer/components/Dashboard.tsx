import { useEffect, useState } from 'react'
import type { RedditDataset } from '../../types/reddit.types'
import ImportFlow from './ImportFlow'

export default function Dashboard() {
  const [dataset, setDataset] = useState<RedditDataset | null>(null)

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      const latest = await window.digitalTwin?.loadLatestRedditDataset?.()
      if (!cancelled && latest) setDataset(latest)
    })()
    return () => {
      cancelled = true
    }
  }, [])

  return (
    <div className="space-y-6">
      <ImportFlow onImported={setDataset} />
    </div>
  )
}
