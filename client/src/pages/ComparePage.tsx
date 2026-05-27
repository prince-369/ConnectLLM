import { useState, useRef } from 'react'
import { useQuery } from '@tanstack/react-query'
import { motion, AnimatePresence } from 'framer-motion'
import { Play, X, Plus, Loader2, Copy, Check, Trophy, Clock, Hash } from 'lucide-react'
import { apiFetch } from '@/lib/api'
import { Button } from '@/components/ui/button'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { PageHeader } from '@/components/page-header'

interface FallbackEntry {
  modelDbId: number
  platform: string
  modelId: string
  displayName: string
  enabled: boolean
  keyCount: number
}

interface ColumnResult {
  text: string
  loading: boolean
  error: string | null
  latencyMs: number | null
  routedVia: string | null
  tokens: number
}

interface Column {
  id: string
  modelId: string
  result: ColumnResult
}

function emptyResult(): ColumnResult {
  return { text: '', loading: false, error: null, latencyMs: null, routedVia: null, tokens: 0 }
}

function newColumnId(): string {
  return `col-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`
}

export default function ComparePage() {
  const [prompt, setPrompt] = useState('')
  const [columns, setColumns] = useState<Column[]>([
    { id: newColumnId(), modelId: 'auto', result: emptyResult() },
    { id: newColumnId(), modelId: 'auto', result: emptyResult() },
  ])
  const [copiedId, setCopiedId] = useState<string | null>(null)
  const abortControllersRef = useRef<Map<string, AbortController>>(new Map())

  const { data: keyData } = useQuery<{ apiKey: string }>({
    queryKey: ['unified-key'],
    queryFn: () => apiFetch('/api/settings/api-key'),
  })

  const { data: fallbackEntries = [] } = useQuery<FallbackEntry[]>({
    queryKey: ['fallback'],
    queryFn: () => apiFetch('/api/fallback'),
  })

  const availableModels = fallbackEntries.filter(e => e.keyCount > 0 && e.enabled)

  function addColumn() {
    if (columns.length >= 4) return
    setColumns(c => [...c, { id: newColumnId(), modelId: 'auto', result: emptyResult() }])
  }

  function removeColumn(id: string) {
    if (columns.length <= 1) return
    abortControllersRef.current.get(id)?.abort()
    abortControllersRef.current.delete(id)
    setColumns(c => c.filter(col => col.id !== id))
  }

  function setColumnModel(id: string, modelId: string) {
    setColumns(c => c.map(col => col.id === id ? { ...col, modelId } : col))
  }

  function patchColumn(id: string, patch: Partial<ColumnResult>) {
    setColumns(c => c.map(col => col.id === id ? { ...col, result: { ...col.result, ...patch } } : col))
  }

  async function runColumn(col: Column, userPrompt: string) {
    const controller = new AbortController()
    abortControllersRef.current.set(col.id, controller)
    patchColumn(col.id, { text: '', loading: true, error: null, latencyMs: null, routedVia: null, tokens: 0 })

    const start = Date.now()
    try {
      const body: Record<string, unknown> = {
        messages: [{ role: 'user', content: userPrompt }],
        stream: true,
      }
      if (col.modelId !== 'auto') body.model = col.modelId

      const headers: Record<string, string> = { 'Content-Type': 'application/json' }
      if (keyData?.apiKey) headers['Authorization'] = `Bearer ${keyData.apiKey}`

      const base = import.meta.env.BASE_URL.replace(/\/$/, '')
      const res = await fetch(`${base}/v1/chat/completions`, {
        method: 'POST', headers, body: JSON.stringify(body), signal: controller.signal,
      })

      const routedVia = res.headers.get('X-Routed-Via')
      if (!res.ok) {
        const err = await res.json().catch(() => ({ error: { message: `HTTP ${res.status}` } }))
        patchColumn(col.id, {
          loading: false,
          error: err.error?.message ?? 'Unknown error',
          latencyMs: Date.now() - start,
          routedVia,
        })
        return
      }

      const reader = res.body?.getReader()
      if (!reader) throw new Error('No response body')
      const decoder = new TextDecoder()
      let buffer = ''
      let text = ''
      let tokens = 0

      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        buffer += decoder.decode(value, { stream: true })
        while (true) {
          const idx = buffer.indexOf('\n\n')
          if (idx === -1) break
          const block = buffer.slice(0, idx)
          buffer = buffer.slice(idx + 2)
          for (const line of block.split('\n')) {
            const trimmed = line.trim()
            if (!trimmed.startsWith('data:')) continue
            const payload = trimmed.slice(5).trim()
            if (payload === '[DONE]') continue
            try {
              const chunk = JSON.parse(payload) as { choices?: { delta?: { content?: string } }[]; error?: { message?: string } }
              if (chunk.error?.message) throw new Error(chunk.error.message)
              const delta = chunk.choices?.[0]?.delta?.content
              if (typeof delta === 'string' && delta.length > 0) {
                text += delta
                tokens += Math.ceil(delta.length / 4)
                patchColumn(col.id, { text, tokens })
              }
            } catch { /* skip malformed */ }
          }
        }
      }

      patchColumn(col.id, { loading: false, latencyMs: Date.now() - start, routedVia })
    } catch (err: any) {
      if (err.name === 'AbortError') return
      patchColumn(col.id, {
        loading: false,
        error: err.message ?? 'Unknown error',
        latencyMs: Date.now() - start,
      })
    } finally {
      abortControllersRef.current.delete(col.id)
    }
  }

  function runAll() {
    const text = prompt.trim()
    if (!text) return
    columns.forEach(col => runColumn(col, text))
  }

  function stopAll() {
    abortControllersRef.current.forEach(c => c.abort())
    abortControllersRef.current.clear()
    setColumns(cs => cs.map(c => c.result.loading ? { ...c, result: { ...c.result, loading: false } } : c))
  }

  async function copyText(text: string, colId: string) {
    await navigator.clipboard.writeText(text)
    setCopiedId(colId)
    setTimeout(() => setCopiedId(null), 1500)
  }

  // Winner detection: fastest non-error column wins the speed crown
  const winnerId = (() => {
    const finished = columns.filter(c => !c.result.loading && c.result.text && !c.result.error)
    if (finished.length < 2) return null
    return finished.reduce((best, c) => {
      if (!best) return c
      return (c.result.latencyMs ?? Infinity) < (best.result.latencyMs ?? Infinity) ? c : best
    }, finished[0] as Column | null)?.id ?? null
  })()

  const anyLoading = columns.some(c => c.result.loading)

  return (
    <div className="space-y-6">
      <PageHeader
        title="Compare Models"
        description="Run the same prompt across multiple models side-by-side to compare quality, speed, and style."
      />

      {/* Prompt + controls */}
      <section className="glow-card rounded-2xl p-5 space-y-3">
        <textarea
          value={prompt}
          onChange={e => setPrompt(e.target.value)}
          placeholder="Enter a prompt — e.g. &quot;Write a Python function to detect cycles in a linked list&quot;"
          rows={3}
          className="w-full resize-none rounded-xl border border-white/12 bg-white/4 px-4 py-3 text-sm focus:outline-none focus:border-cyan-400/30 focus:ring-1 focus:ring-cyan-400/20 placeholder:text-slate-600"
        />
        <div className="flex items-center gap-2">
          <Button
            onClick={runAll}
            disabled={!prompt.trim() || anyLoading}
            className="bg-cyan-400 text-slate-950 hover:bg-cyan-300 font-semibold"
          >
            <Play className="size-3.5 mr-1.5" />
            Run on {columns.length} model{columns.length !== 1 ? 's' : ''}
          </Button>
          {anyLoading && (
            <Button
              variant="outline"
              onClick={stopAll}
              className="border-white/12 text-rose-300 hover:border-rose-400/30"
            >
              Stop all
            </Button>
          )}
          {columns.length < 4 && (
            <Button
              variant="ghost"
              onClick={addColumn}
              className="text-slate-400 hover:text-slate-200 ml-auto"
            >
              <Plus size={14} className="mr-1.5" />
              Add column
            </Button>
          )}
        </div>
      </section>

      {/* Comparison columns */}
      <div className={`grid gap-4 ${
        columns.length === 1 ? 'grid-cols-1' :
        columns.length === 2 ? 'grid-cols-1 lg:grid-cols-2' :
        columns.length === 3 ? 'grid-cols-1 lg:grid-cols-3' :
                               'grid-cols-1 md:grid-cols-2 xl:grid-cols-4'
      }`}>
        {columns.map((col) => {
          const isWinner = col.id === winnerId
          return (
            <motion.div
              key={col.id}
              layout
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              className={`glow-card rounded-2xl overflow-hidden flex flex-col ${isWinner ? 'border-amber-400/30' : ''}`}
            >
              {/* Header */}
              <div className="flex items-center gap-2 border-b border-white/7 bg-white/2 px-4 py-2.5">
                <Select value={col.modelId} onValueChange={v => setColumnModel(col.id, v ?? 'auto')}>
                  <SelectTrigger className="h-8 text-xs border-white/10 bg-white/4 flex-1">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="auto">Auto (best available)</SelectItem>
                    {availableModels.map(m => (
                      <SelectItem key={m.modelDbId} value={m.modelId}>
                        <span className="flex items-center gap-2">
                          <span className="truncate">{m.displayName}</span>
                          <span className="text-[10px] text-slate-500 font-mono">{m.platform}</span>
                        </span>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {isWinner && (
                  <span title="Fastest" className="text-amber-400">
                    <Trophy size={13} />
                  </span>
                )}
                {columns.length > 1 && (
                  <button
                    onClick={() => removeColumn(col.id)}
                    className="text-slate-500 hover:text-rose-400 transition-colors p-1 rounded"
                    title="Remove column"
                  >
                    <X size={13} />
                  </button>
                )}
              </div>

              {/* Body */}
              <div className="flex-1 overflow-y-auto p-4 min-h-72 max-h-[28rem]">
                {col.result.loading && !col.result.text ? (
                  <div className="flex items-center gap-2 text-xs text-slate-500">
                    <Loader2 className="size-3.5 animate-spin" />
                    Waiting for response…
                  </div>
                ) : col.result.error ? (
                  <p className="text-xs text-rose-400 whitespace-pre-wrap">{col.result.error}</p>
                ) : col.result.text ? (
                  <pre className="text-sm text-slate-200 whitespace-pre-wrap font-sans leading-relaxed">{col.result.text}</pre>
                ) : (
                  <p className="text-xs text-slate-600">No response yet.</p>
                )}
              </div>

              {/* Footer stats */}
              <div className="flex items-center gap-3 border-t border-white/7 bg-white/2 px-4 py-2 text-[11px] text-slate-500 tabular-nums">
                {col.result.routedVia && (
                  <span className="font-mono truncate" title={col.result.routedVia}>
                    {col.result.routedVia.split('/').slice(-1)[0]?.slice(0, 24)}
                  </span>
                )}
                {col.result.latencyMs != null && (
                  <span className="flex items-center gap-1">
                    <Clock size={10} /> {col.result.latencyMs} ms
                  </span>
                )}
                {col.result.tokens > 0 && (
                  <span className="flex items-center gap-1">
                    <Hash size={10} /> {col.result.tokens} tok
                  </span>
                )}
                {col.result.text && (
                  <button
                    onClick={() => copyText(col.result.text, col.id)}
                    className="ml-auto text-slate-500 hover:text-slate-200 transition-colors flex items-center gap-1"
                  >
                    {copiedId === col.id ? <Check size={11} /> : <Copy size={11} />}
                    {copiedId === col.id ? 'Copied' : 'Copy'}
                  </button>
                )}
              </div>
            </motion.div>
          )
        })}
      </div>

      <AnimatePresence>
        {availableModels.length === 0 && (
          <motion.p
            initial={{ opacity: 0 }} animate={{ opacity: 1 }}
            className="text-xs text-slate-500 text-center"
          >
            No models available. Add API keys on the Keys page first.
          </motion.p>
        )}
      </AnimatePresence>
    </div>
  )
}
