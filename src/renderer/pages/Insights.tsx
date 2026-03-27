import { useMemo, useState } from 'react'

type InsightEvidence = {
  label: string
  examples: string[]
}

type InsightCard = {
  id: string
  title: string
  finding: string
  evidence: InsightEvidence[]
  context: string
}

type InsightSection = {
  id: string
  title: string
  cards: InsightCard[]
}

type Dashboard = {
  generatedAt: string
  coverage: {
    totalEvents: number
    messageEvents: number
    dateRange: { start: string | null; end: string | null }
  }
  sections: InsightSection[]
}

function Section({ section }: { section: InsightSection }) {
  return (
    <div className="rounded-xl border border-white/10 bg-white/5 p-5">
      <div className="text-base font-semibold text-white">{section.title}</div>
      <div className="mt-4 grid gap-3 md:grid-cols-2">
        {section.cards.map((c) => (
          <div key={c.id} className="rounded-xl border border-white/10 bg-black/20 p-4">
            <div className="text-sm font-semibold text-white">{c.title}</div>
            <div className="mt-2 text-sm text-white/80 whitespace-pre-wrap">{c.finding}</div>

            {c.evidence?.length > 0 && (
              <div className="mt-3 space-y-2">
                {c.evidence.map((ev, i) => (
                  <div key={i} className="rounded-lg border border-white/10 bg-black/30 p-2">
                    <div className="text-[11px] font-medium text-white/70">{ev.label}</div>
                    <div className="mt-1 space-y-1">
                      {(ev.examples ?? []).slice(0, 5).map((ex, j) => (
                        <div key={j} className="text-[11px] text-white/70 whitespace-pre-wrap">
                          {ex}
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}

            <div className="mt-3 text-xs text-white/60 whitespace-pre-wrap">{c.context}</div>
          </div>
        ))}
      </div>
    </div>
  )
}

export default function InsightsPage() {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [data, setData] = useState<Dashboard | null>(null)

  const coverageLabel = useMemo(() => {
    if (!data) return null
    const start = data.coverage.dateRange.start?.slice(0, 10) ?? 'n/a'
    const end = data.coverage.dateRange.end?.slice(0, 10) ?? 'n/a'
    return `${data.coverage.messageEvents.toLocaleString()} messages (range: ${start} → ${end})`
  }, [data])

  async function generate() {
    if (busy) return
    setBusy(true)
    setError(null)
    try {
      const res = await window.digitalTwin.insightsGenerate()
      if (!res.ok) throw new Error(res.error || 'Insights generation failed')
      setData((res.dashboard ?? null) as Dashboard | null)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Insights generation failed')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-cyan-300/15 bg-gradient-to-br from-cyan-900/25 via-indigo-900/20 to-slate-900/30 p-6">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h1 className="text-xl font-semibold text-white">Insights</h1>
            <div className="mt-2 text-sm text-white/75">
              Data-driven breakdown of your communication, relationships, and voice trends.
            </div>
            {coverageLabel && <div className="mt-2 text-xs text-white/60">Coverage: {coverageLabel}</div>}
          </div>
          <button
            className="rounded-lg bg-indigo-600/90 px-3 py-2 text-sm font-medium text-white hover:bg-indigo-600 transition-colors disabled:opacity-50"
            onClick={() => void generate()}
            disabled={busy}
          >
            {busy ? 'Analyzing…' : 'Generate insights'}
          </button>
        </div>
        {error && <div className="mt-3 text-xs text-red-300">{error}</div>}
      </div>

      {data?.sections?.length ? (
        <div className="space-y-4">
          {data.sections.map((s) => (
            <Section key={s.id} section={s} />
          ))}
        </div>
      ) : (
        <div className="rounded-xl border border-white/10 bg-white/5 p-6 text-sm text-white/70">
          Generate insights to see a dashboard here.
        </div>
      )}
    </div>
  )
}
