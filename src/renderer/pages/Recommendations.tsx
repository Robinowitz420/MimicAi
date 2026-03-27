import { useState } from 'react'

type Category = {
  name: string
  description: string
  relevance: string
  searchLinks: Array<{ label: string; url: string }>
  communities: Array<{ name: string; platform: string; url?: string; description: string }>
}

type RecommendationsResult = {
  ok: boolean
  categories?: Category[]
  generatedAt?: string
  basedOn?: {
    totalEvents: number
    dateRange: { start: string; end: string }
    topSources: string[]
  }
  error?: string
}

export default function RecommendationsPage() {
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<RecommendationsResult | null>(null)

  async function generateRecommendations() {
    setLoading(true)
    setError(null)
    try {
      const res = await window.digitalTwin.recommendationsGenerate()
      setResult(res)
      if (!res.ok) {
        setError(res.error ?? 'Failed to generate recommendations')
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unknown error')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-white/10 bg-white/5 p-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-xl font-semibold text-white">Content Recommendations</h1>
            <p className="mt-2 text-sm text-white/70">
              AI-powered suggestions based on your interests and activity.
            </p>
          </div>
          <button
            className="rounded-lg bg-indigo-600/90 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-600 transition-colors disabled:opacity-50"
            onClick={() => void generateRecommendations()}
            disabled={loading}
          >
            {loading ? 'Generating...' : 'Generate Recommendations'}
          </button>
        </div>

        {result?.basedOn && (
          <div className="mt-4 rounded-lg border border-white/10 bg-black/20 p-3 text-xs text-white/60">
            Based on <span className="text-white/80">{result.basedOn.totalEvents}</span> events
            from {result.basedOn.dateRange.start} to {result.basedOn.dateRange.end}
            {' '}· Sources: {result.basedOn.topSources.join(', ')}
          </div>
        )}
      </div>

      {error && (
        <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-200">
          {error}
        </div>
      )}

      {loading && (
        <div className="rounded-xl border border-white/10 bg-white/5 p-6">
          <div className="flex items-center gap-3 text-white/70">
            <div className="h-4 w-4 animate-spin rounded-full border-2 border-white/30 border-t-white/70"></div>
            Analyzing your interests with Granite...
          </div>
        </div>
      )}

      {result?.categories && result.categories.length > 0 && (
        <div className="grid gap-4">
          {result.categories.map((cat, idx) => (
            <div
              key={idx}
              className="rounded-xl border border-white/10 bg-white/5 p-5"
            >
              <div className="flex items-start justify-between">
                <div>
                  <h2 className="text-lg font-semibold text-white">{cat.name}</h2>
                  <p className="mt-1 text-sm text-white/70">{cat.description}</p>
                </div>
                <div className="rounded bg-indigo-500/20 px-2 py-1 text-[11px] text-indigo-100">
                  Relevant
                </div>
              </div>

              <p className="mt-2 text-xs text-white/50 italic">
                {cat.relevance}
              </p>

              {/* Search Links */}
              {cat.searchLinks.length > 0 && (
                <div className="mt-4">
                  <div className="text-xs font-medium text-white/60 mb-2">Explore</div>
                  <div className="flex flex-wrap gap-2">
                    {cat.searchLinks.map((link, i) => (
                      <a
                        key={i}
                        href={link.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="rounded-lg border border-white/10 bg-black/20 px-3 py-1.5 text-xs text-white/80 hover:bg-white/10 hover:text-white transition-colors"
                      >
                        {link.label}
                      </a>
                    ))}
                  </div>
                </div>
              )}

              {/* Communities */}
              {cat.communities.length > 0 && (
                <div className="mt-4">
                  <div className="text-xs font-medium text-white/60 mb-2">Communities</div>
                  <div className="space-y-2">
                    {cat.communities.map((comm, i) => (
                      <div
                        key={i}
                        className="rounded-lg border border-white/10 bg-black/20 p-3"
                      >
                        <div className="flex items-center gap-2">
                          {comm.url ? (
                            <a
                              href={comm.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-sm font-medium text-indigo-300 hover:text-indigo-200"
                            >
                              {comm.name}
                            </a>
                          ) : (
                            <span className="text-sm font-medium text-white">{comm.name}</span>
                          )}
                          <span className="rounded bg-white/10 px-1.5 py-0.5 text-[10px] text-white/50">
                            {comm.platform}
                          </span>
                        </div>
                        <p className="mt-1 text-xs text-white/50">{comm.description}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {result?.categories?.length === 0 && !loading && (
        <div className="rounded-xl border border-white/10 bg-white/5 p-6 text-center">
          <div className="text-white/50">
            No recommendations generated. Import some data first, then try again.
          </div>
        </div>
      )}
    </div>
  )
}
