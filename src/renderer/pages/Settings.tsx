import { useEffect, useMemo, useState } from 'react'

type SettingsState = {
  anthropicApiKey: string
  ollamaEndpoint: string
  ollamaModel: string
  preferredProvider: 'claude' | 'gemini' | 'granite' // For writing only. Granite preferred for free usage.
}

export default function SettingsPage() {
  const [state, setState] = useState<SettingsState>({
    anthropicApiKey: '',
    ollamaEndpoint: 'http://localhost:11434',
    ollamaModel: 'granite3.2:8b',
    preferredProvider: 'granite',
  })

  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [savedMsg, setSavedMsg] = useState<string | null>(null)
  const [anthropicKeyPresent, setAnthropicKeyPresent] = useState(false)

  const [anthropicTest, setAnthropicTest] = useState<{ ok: boolean; message: string } | null>(null)
  const [ollamaTest, setOllamaTest] = useState<{ ok: boolean; message: string; models?: string[] } | null>(null)

  useEffect(() => {
    let cancelled = false
    void (async () => {
      setBusy(true)
      setError(null)
      try {
        const loaded = await window.digitalTwin.settingsLoad()
        if (cancelled) return
        setState({
          anthropicApiKey: '',
          ollamaEndpoint: loaded.ollamaEndpoint ?? 'http://localhost:11434',
          ollamaModel: loaded.ollamaModel ?? 'granite3.2:8b',
          preferredProvider: loaded.preferredProvider ?? 'granite',
        })
        setAnthropicKeyPresent(Boolean(loaded.anthropicApiKeyPresent))
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : 'Failed to load settings')
      } finally {
        if (!cancelled) setBusy(false)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [])

  const canSave = useMemo(() => {
    return state.ollamaEndpoint.trim().length > 0 && state.ollamaModel.trim().length > 0
  }, [state.ollamaEndpoint, state.ollamaModel])

  async function save() {
    if (!canSave || busy) return
    setBusy(true)
    setError(null)
    setSavedMsg(null)
    try {
      await window.digitalTwin.settingsSave({
        anthropicApiKey: state.anthropicApiKey.trim() ? state.anthropicApiKey.trim() : undefined,
        ollamaEndpoint: state.ollamaEndpoint.trim(),
        ollamaModel: state.ollamaModel.trim(),
        preferredProvider: state.preferredProvider,
      })
      setSavedMsg('Saved.')
      setTimeout(() => setSavedMsg(null), 2500)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to save')
    } finally {
      setBusy(false)
    }
  }

  async function testAnthropic() {
    if (busy) return
    setBusy(true)
    setError(null)
    setAnthropicTest(null)
    try {
      const result = await window.digitalTwin.settingsTestAnthropic({ apiKey: state.anthropicApiKey.trim() })
      setAnthropicTest(result)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Anthropic test failed')
    } finally {
      setBusy(false)
    }
  }

  async function testOllama() {
    if (busy) return
    setBusy(true)
    setError(null)
    setOllamaTest(null)
    try {
      const result = await window.digitalTwin.settingsTestOllama({
        endpoint: state.ollamaEndpoint.trim(),
      })
      setOllamaTest(result)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Ollama test failed')
    } finally {
      setBusy(false)
    }
  }

  const inputBase =
    'w-full rounded-lg border border-white/10 bg-black/30 px-3 py-2 text-sm text-white placeholder:text-white/40 outline-none focus:border-indigo-400/60'

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-white/10 bg-white/5 p-6">
        <h1 className="text-xl font-semibold text-white">Settings</h1>
        <p className="mt-2 text-sm text-white/70">Bring your own keys. Everything is stored locally on this machine.</p>

        {error && <div className="mt-3 text-xs text-red-300">{error}</div>}
        {savedMsg && <div className="mt-3 text-xs text-emerald-300">{savedMsg}</div>}

        <div className="mt-6 grid grid-cols-1 gap-4">
          <div className="rounded-xl border border-white/10 bg-black/20 p-4">
            <div className="text-sm font-semibold text-white/90">Claude (Anthropic)</div>
            <div className="mt-2 text-xs text-white/60">Used for high-fidelity writing. Gemini is the fallback.</div>
            {anthropicKeyPresent && (
              <div className="mt-2 text-xs text-emerald-300">A key is saved on this machine.</div>
            )}

            <label className="mt-3 block text-xs text-white/70">Anthropic API Key</label>
            <input
              className={inputBase}
              value={state.anthropicApiKey}
              onChange={(e) => setState((s) => ({ ...s, anthropicApiKey: e.target.value }))}
              placeholder="sk-ant-..."
              type="password"
              autoComplete="off"
              spellCheck={false}
              disabled={busy}
            />

            <div className="mt-3 flex items-center gap-2">
              <button
                className="rounded bg-white/10 px-3 py-2 text-sm text-white hover:bg-white/15 transition-colors disabled:opacity-50"
                onClick={() => void testAnthropic()}
                disabled={busy || state.anthropicApiKey.trim().length < 10}
              >
                Test Claude Key
              </button>
              {anthropicTest && (
                <div className={`text-xs ${anthropicTest.ok ? 'text-emerald-300' : 'text-red-300'}`}>
                  {anthropicTest.message}
                </div>
              )}
            </div>
          </div>

          <div className="rounded-xl border border-white/10 bg-black/20 p-4">
            <div className="text-sm font-semibold text-white/90">Local LLM (Ollama)</div>
            <div className="mt-2 text-xs text-white/60">Used for summarization + style guide extraction. Default: Granite 3.2 8B.</div>

            <label className="mt-3 block text-xs text-white/70">Ollama Endpoint</label>
            <input
              className={inputBase}
              value={state.ollamaEndpoint}
              onChange={(e) => setState((s) => ({ ...s, ollamaEndpoint: e.target.value }))}
              placeholder="http://localhost:11434"
              disabled={busy}
            />

            <label className="mt-3 block text-xs text-white/70">Ollama Model</label>
            <input
              className={inputBase}
              value={state.ollamaModel}
              onChange={(e) => setState((s) => ({ ...s, ollamaModel: e.target.value }))}
              placeholder="granite3.2:8b"
              disabled={busy}
            />

            <div className="mt-3 flex items-center gap-2">
              <button
                className="rounded bg-white/10 px-3 py-2 text-sm text-white hover:bg-white/15 transition-colors disabled:opacity-50"
                onClick={() => void testOllama()}
                disabled={busy || state.ollamaEndpoint.trim().length < 8}
              >
                Test Ollama
              </button>
              {ollamaTest && (
                <div className={`text-xs ${ollamaTest.ok ? 'text-emerald-300' : 'text-red-300'}`}>
                  {ollamaTest.message}
                </div>
              )}
            </div>
          </div>

          <div className="rounded-xl border border-white/10 bg-black/20 p-4">
            <div className="text-sm font-semibold text-white/90">Preferred Provider</div>
            <div className="mt-2 text-xs text-white/60">
              Granite (free, local) is recommended. Claude/Gemini require API keys.
            </div>

            <div className="mt-3 flex items-center gap-2">
              <button
                className={`rounded px-3 py-2 text-sm transition-colors ${
                  state.preferredProvider === 'granite'
                    ? 'bg-indigo-600/90 text-white'
                    : 'bg-white/10 text-white hover:bg-white/15'
                }`}
                onClick={() => setState((s) => ({ ...s, preferredProvider: 'granite' }))}
                disabled={busy}
              >
                Granite (free)
              </button>
              <button
                className={`rounded px-3 py-2 text-sm transition-colors ${
                  state.preferredProvider === 'gemini'
                    ? 'bg-indigo-600/90 text-white'
                    : 'bg-white/10 text-white hover:bg-white/15'
                }`}
                onClick={() => setState((s) => ({ ...s, preferredProvider: 'gemini' }))}
                disabled={busy}
              >
                Gemini (cloud)
              </button>
              <button
                className={`rounded px-3 py-2 text-sm transition-colors ${
                  state.preferredProvider === 'claude'
                    ? 'bg-indigo-600/90 text-white'
                    : 'bg-white/10 text-white hover:bg-white/15'
                }`}
                onClick={() => setState((s) => ({ ...s, preferredProvider: 'claude' }))}
                disabled={busy}
              >
                Claude
              </button>
            </div>
          </div>
        </div>

        <div className="mt-6 flex items-center gap-2">
          <button
            className="rounded-lg bg-indigo-600/90 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-600 transition-colors disabled:opacity-50"
            onClick={() => void save()}
            disabled={!canSave || busy}
          >
            {busy ? 'Working…' : 'Save Settings'}
          </button>
        </div>
      </div>
    </div>
  )
}
